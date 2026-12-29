# E10 — Queue Configuration, Priority Rules & Clinical Approval — Implementation Plan

- **Epic:** E10 | **Home Milestone:** M6 | **Spec:** [spec.md](spec.md)
- **Status:** For manager review — planning only (no code, migrations, Dockerfiles, or CI application workflows are written before manager approval)
- **Modules touched (create directory only when implementing, TDD §18):** `src/modules/queues`, `packages/domain/src/queues`, `packages/contracts/src/http/queues.ts`

## 1. Architecture, module boundaries & integration

Modular monolith in one pnpm monorepo (ADR-001, ADR-017): `apps/api`, `apps/display` (and internal WS/Worker entrypoints in `src/processes/{api,websocket,worker}` exposed by thin apps/scripts per TDD §18) contain composition roots and HTTP/socket adapters only; domain rules live in `packages/domain` and application services in module directories listed above. Cross-module access goes **only** through exported functions on `src/modules/<name>/index.ts` (enforced by ESLint `import/no-restricted-paths` — deep imports into another module's `internal/`, `repositories/`, or Prisma models fail lint). Multi-module writes share a single `TenantTx` transaction handle passed by the orchestrating workflow service (ADR-019).

**Consumed public interfaces / other modules:**
- `withTenantTx`, `TenantTx`, `requirePermission` from `src/modules/identity-access/index.ts` (E02); `recordAudit` from `src/modules/audit/index.ts` (E02-T04).
- `withIdempotency` from `src/modules/idempotency/index.ts` (E03-T04).
- `getSectorChain` from `src/modules/organization/index.ts` (E04-T04) for sector existence, tenant scope and `ACTIVE` chain validation.

## 2. Database migrations, constraints, RLS & seeds

Workflow per ADR-027: update `prisma/schema.prisma` (camelCase fields + `@map`/`@@map`, `Decimal`/UUID/DateTime types matching `database-design.md`) → `pnpm prisma migrate dev --create-only --name <name>` → hand-edit generated `migration.sql` to add composite FKs (`ON DELETE RESTRICT`), `CHECK` constraints, partial unique indexes, GiST `EXCLUDE` constraints, `ENABLE`+`FORCE ROW LEVEL SECURITY` and policies, column/table `GRANT` to `app_runtime` (`NOBYPASSRLS`), `REVOKE UPDATE, DELETE` + `prevent_mutation()` triggers on append-only tables, and `SECURITY DEFINER` functions (`SECURITY DEFINER` functions always `SET search_path = pg_catalog, public` with `EXECUTE` revoked from `PUBLIC` and granted only to `app_runtime`) → run `node scripts/check-migration-safety.mjs` (blocks `ON DELETE CASCADE`, missing `FORCE ROW LEVEL SECURITY` on new tenant tables, `BYPASSRLS` grants, mixing `CONCURRENTLY` inside transaction blocks, and destructive drops without expand-contract marker); `UNIQUE (tenant_id, id)`, composite FK `tenant_id` presence and `app_runtime` privilege rules are enforced at DB level by the metadata-driven integrity test (`E02-T08`).

- Migration `0011_queue_configuration.sql`: creates `queues` then `queue_config_versions` with columns, CHECK constraints, composite FKs `ON DELETE RESTRICT`, partial unique indexes (`uq_queue_config_one_active`, `uq_queue_config_one_pending`), query indexes, forced RLS policies, and grants (`SELECT, INSERT, UPDATE` only) to `app_runtime`; zero `DELETE` grants.
- Migration `0011` passes `scripts/check-migration-safety.mjs` and registers no append-only exception (both tables legitimately UPDATE status/operational fields; content immutability of approved rows is enforced by service rules and tests).

## 3. Public application service interfaces (exported via `index.ts`)

Signatures below define the boundary contract; implementations pass `tx: TenantTx` (or `tx: DbTx` branded for `withUserTx`/`withIdentityTx`) explicitly and never open their own hidden transaction when composing cross-module workflows:

```ts
// src/modules/queues/index.ts
export type QueueType = 'STANDARD' | 'PRIORITY' | 'SPECIALTY';
export type QueueStatus = 'ACTIVE' | 'INACTIVE';
export interface QueuePriorityRule { eligibleClassifications: Array<{ classification: string; allowInternal: boolean; allowExternalVerified: boolean; allowExternalUnverified: boolean }>; classificationRankMap: Record<string, number>; }
export interface QueueRuleAssessmentInput { classification: string; triageOrigin: 'INTERNAL' | 'EXTERNAL'; externalVerificationStatus: 'NOT_APPLICABLE' | 'UNVERIFIED' | 'VERIFIED_BY_CLINICIAN'; }
export interface QueueConfigSnapshot { queueId: string; version: number; eligibleClassifications: QueuePriorityRule['eligibleClassifications']; classificationRankMap: Record<string, number>; allowFromObservation: boolean; autoRequeueOnNoResponse: boolean; maxRecallsBeforeRequeue: number; queueStatus: QueueStatus; queueSectorId: string; autoPlacementEnabled: boolean; }
export interface QueueSummary { queueId: string; tenantId: string; sectorId: string; name: string; code: string; queueType: QueueType; status: QueueStatus; prefix: string; ticketStartOffset: number; allowFromObservation: boolean; autoRequeueOnNoResponse: boolean; maxRecallsBeforeRequeue: number; autoPlacementEnabled: boolean; activeConfigVersion: number | null; pendingConfigVersion: number | null; }
export const DEFAULT_UNLISTED_RANK: number;
export function validateQueuePriorityRule(input: unknown): QueuePriorityRule;
export function isClassificationEligible(rule: Pick<QueuePriorityRule, 'eligibleClassifications'>, assessment: QueueRuleAssessmentInput | null): boolean;
export function computePriorityRank(rule: Pick<QueuePriorityRule, 'classificationRankMap'>, classification: string | null): number;
export function describeRuleChange(activeRule: QueuePriorityRule, candidateRule: QueuePriorityRule): { addedClassifications: string[]; removedClassifications: string[]; changedOriginFlags: Array<{ classification: string; from: unknown; to: unknown }>; rankChanges: Array<{ classification: string; from: number | null; to: number | null }>; };
export async function getQueueById(tx: TenantTx, queueId: string): Promise<QueueSummary | null>;
export async function getActiveQueueConfig(tx: TenantTx, queueId: string): Promise<QueueConfigSnapshot | null>;
export async function listAutoPlacementQueueCandidates(tx: TenantTx, sectorId: string): Promise<QueueConfigSnapshot[]>;
export async function listQueuesForSector(tx: TenantTx, sectorId: string): Promise<QueueSummary[]>;
```

## 4. Events, outbox, queues, workers & WebSocket integration

- E10 emits **no** §10.2 domain catalog events and no `internal.display.refresh` rows: queue configuration changes are audited in `audit_logs` only.
- `QueueEntryCreated`, `PatientCalled`, `PatientRecalled`, `PatientArrived`, `PatientTransferred` and `internal.display.refresh` are emitted by E11 inside its own `withTenantTx` transactions using the active config snapshot returned by E10 interfaces.
- Event schemas are Zod schemas in `packages/contracts/src/events/` with `eventVersion: 1` literal and explicit allowlist mapping `eventType` → Zod schema; `internal.display.refresh` payload schema `{ sectorId: uuid, reasonCode: string matching ^[A-Z0-9_]{1,40}$ }` with `aggregateType: 'SectorDisplay'` (ADR-022 — non-catalog internal message, published to Redis `ws:display`, surfaced by WS to subscribed displays as `display.refresh` `{ sectorId }` only after verifying `sectorId` belongs to the socket's authenticated `tenantId`). Outbox rows always written inside the caller's open `withTenantTx` (`OutboxService.enqueue(tx, ...)`) and committed atomically with domain + audit rows.

## 5. Frontend, routes, state & accessibility (NFR-009)

- `apps/web/src/features/queues-admin/` — `QueuesAdminPage.tsx` (`/admin/queues`), `QueueForm.tsx`, `QueueConfigVersionPanel.tsx`, `RuleDiffTable.tsx`, `ConfigDecisionDialog.tsx`; API hooks in `api.ts`.
- `RuleDiffTable` renders classification codes as monospace text with origin flags shown as labelled checkmarks/crosses with text (`Internal allowed`, `External verified allowed`, `External unverified allowed`) rather than icons alone; rank columns show `from → to` values.
- Query keys `['tenant', tenantId, 'queues', filters]`, `['tenant', tenantId, 'queue', queueId]`, `['tenant', tenantId, 'queue-config-versions', queueId]`; forms validated with shared Zod schemas; all dialogs focus-trapped with `aria-labelledby`/`aria-describedby`; status badges include text.
- Staff SPA (`apps/web`, React + TypeScript per ADR-004) uses TanStack Query + React Hook Form + Zod + minimal Zustand (ADR-018): query keys always start with `["tenant", tenantId, ...]`; switching tenant calls `queryClient.clear()` and resets Zustand stores before navigating; OIDC tokens held in memory (`oidc-client-ts` `InMemoryStore`) via Authorization Code + PKCE S256. HTTP client injects `Authorization`, `X-Tenant-Id`, `X-Request-Id` (UUID per request) and `Idempotency-Key` (stable per user click intent on mutations that support/require it).
- Accessibility (NFR-009, WCAG 2.1 AA): semantic landmarks/labels, keyboard-only completion of every form/action, visible focus, `aria-live="polite"` on call/status toasts (never flashing), minimum contrast 4.5:1 (public displays use high-contrast ≥ 7:1 large typography readable at 5 m distance), Playwright `@axe-core/playwright` scan = 0 critical/serious violations on every new route.

## 6. Test plan (red → green → refactor; real PostgreSQL for RLS)

Coverage gates (`docs/domain/test-strategy.md`): `packages/domain` ≥ 90% line / ≥ 85% branch; application services ≥ 80% line; 100% of new HTTP routes have happy-path + validation + permission-denied + cross-tenant tests; RLS tests use real PostgreSQL 17 Testcontainers bootstrapped with `prisma/bootstrap/00_roles.sql` + `prisma migrate deploy` and connect as `app_runtime` (`NOBYPASSRLS`) — **never mocks**.

| Test file path | Layer | What it proves |
|---|---|---|
| `tests/unit/queues/priority-rule.test.ts` | Unit | `validateQueuePriorityRule` rejects duplicate classification entries, missing rank for referenced classification, rank 0/99/non-integer, duplicate ranks, >50 classifications; accepts empty default rule. `isClassificationEligible` full decision matrix (empty rule: null/INTERNAL/EXTERNAL verified true, EXTERNAL unverified false; non-empty rule: matching entry flags, missing entry false, null assessment false). `computePriorityRank` returns mapped rank 1–98 and 99 for null/unlisted. 100% branch coverage. |
| `tests/unit/queues/rule-diff.test.ts` | Unit | `describeRuleChange` reports added, removed, origin flag changes and rank changes with codes and integers only. |
| `tests/integration/queues/queue-admin-api.test.ts` | Integration (real PG `app_runtime`) | `POST /queues` creates ACTIVE queue + version 1 ACTIVE for empty rule and PENDING_APPROVAL with null active config for non-empty rule; duplicate code → `409 QUEUE_CODE_EXISTS`; cross-tenant sector → `404`; `GET /queues` filtering/order/pagination; `GET /queues/{id}` shape and `404` parity; `PATCH` applies operational fields immediately, rejects clinical fields `400 CLINICAL_FIELDS_REQUIRE_CONFIG_VERSION`, no-op patch writes zero audit; prefix normalization to uppercase and validation `^[A-Z]{1,3}$`. |
| `tests/integration/queues/queue-config-workflow-api.test.ts` | Integration (real PG `app_runtime`) | Submit pending rule → `PENDING_APPROVAL`; second submit → `409 PENDING_CONFIG_VERSION_EXISTS`; TENANT_ADMIN approve → `403 FORBIDDEN`; CLINICAL_GOVERNANCE approve → new version `ACTIVE`, prior `SUPERSEDED`, `queues.active_config_version` updated; reject → `REJECTED` and active unchanged; decision on non-pending version → `409 INVALID_STATE_TRANSITION`; cross-tenant queue/version → `404` parity; audit rows exact for submit/approve/reject. |
| `tests/security/queues/queue-config-rls-privileges.test.ts` | Security (raw SQL + API) | Both tables forced RLS; Tenant B sees zero Tenant A queues/config versions and policy blocks cross-tenant insert; `app_runtime` DELETE on both tables raises `42501`; approval status/decision metadata CHECKs reject invalid combinations (`23514`); canary tenant names absent from logs/audit metadata. |
| `tests/concurrency/queues/queue-config-race.test.ts` | Concurrency | 10 parallel `POST /queues/{id}/config-versions` yield exactly one `201` and 9 `409 PENDING_CONFIG_VERSION_EXISTS`; parallel approvals of same version yield exactly one `200` and one `409 INVALID_STATE_TRANSITION`; parallel queue creates with same code yield one `201` and one `409 QUEUE_CODE_EXISTS`. |
| `tests/component/queues/queue-admin-ui.test.tsx` | Component (Vitest + Testing Library) | Operational form submits only operational fields; clinical rule editor blocks missing ranks client-side; approve/reject controls hidden without `triage.protocol.approve`; pending badge text rendered; `RuleDiffTable` shows labelled origin flags. |
| `tests/e2e/e2e-queue-admin-approval.spec.ts` | E2E Playwright | Admin creates queue with prefix `B`, edits operational settings, submits clinical rule; governance user logs in, sees pending version, approves; admin sees active version updated; non-governance admin sees no Approve button; 0 critical/serious axe violations on `/admin/queues`. |

## 7. Task breakdown (all task IDs of this epic — single source: `backlog/backlog.json`)

Execution order respects `dependsOn` (each `done` task requires all `dependsOn` `done` — enforced by `scripts/update-task.cjs`). Use `node scripts/update-task.cjs E0X-TYY in_progress` before coding and `node scripts/update-task.cjs E0X-TYY done "<concrete test/run evidence>"` only after tests pass.

| Task ID | Title | Type | Est. (d) | Depends on | Requirements | Verification criteria | Status |
|---|---|---|---|---|---|---|---|
| `E10-T01` | Queue configuration schema migration (`queues`, `queue_config_versions`) with partial uniques, composite FKs & forced RLS | database | 3 | `E02-T03`, `E03-T04`, `E04-T04` | `E10-FR-01`, `E10-FR-02` | `prisma migrate deploy` + `scripts/check-migration-safety.mjs` pass; E02 metadata-driven integrity test covers both tables; `tests/unit/queues/priority-rule.test.ts` and `tests/unit/queues/rule-diff.test.ts` pass with 100% branch coverage on rule functions; `tests/security/queues/queue-config-rls-privileges.test.ts` schema assertions pass against real PostgreSQL 17 (forced RLS, `42501` DELETE, CHECK violations `23514`) | todo |
| `E10-T02` | Queue resource endpoints (`GET/POST /queues`, `GET/PATCH /queues/{id}`) with operational field guards | backend | 3 | `E10-T01` | `E10-FR-03` | `tests/integration/queues/queue-admin-api.test.ts` passes all create/list/detail/patch cases including version-1 pending path and no-op patch; `tests/concurrency/queues/queue-config-race.test.ts` queue create race portion passes; OpenAPI schema snapshot matches the E10 spec field list | todo |
| `E10-T03` | Clinical config version workflow (`POST config-versions`, list, approve/reject decision) with governance permission | backend | 3 | `E10-T02` | `E10-FR-04` | `tests/integration/queues/queue-config-workflow-api.test.ts` passes including SoD `403`, approve/reject transitions and audit rows; `tests/concurrency/queues/queue-config-race.test.ts` config submission/approval races pass; Cross-tenant and unknown queue/version paths return identical `404 RESOURCE_NOT_FOUND` | todo |
| `E10-T04` | Exported queue configuration interfaces, synthetic queue seed & module boundary | backend | 2 | `E10-T03` | `E10-FR-05` | Unit and integration tests prove `getActiveQueueConfig` returns `null` when `active_config_version` is null or queue cross-tenant, and candidates list only ACTIVE auto-placement queues in the sector ordered `created_at ASC, id ASC`; Synthetic seed test creates the `GUARDIA` queue only when sector exists and only in synthetic environment; production seed leaves queues empty; Architecture lint test proves no module outside `src/modules/queues` imports queue tables/internal files | todo |
| `E10-T05` | Queue configuration admin UI with rule editor, version history & governance approval panel | frontend | 4 | `E10-T04`, `E10-T02`, `E10-T03` | `E10-FR-06` | `tests/component/queues/queue-admin-ui.test.tsx` passes; `tests/e2e/e2e-queue-admin-approval.spec.ts` passes including governance approval separation of duties; `@axe-core/playwright` reports 0 critical/serious violations on `/admin/queues`; keyboard-only creation and approval complete | todo |
| `E10-T06` | Queue configuration security, RLS, privilege & concurrency suites + M6 configuration exit evidence | test | 2 | `E10-T05`, `E10-T04` | `E10-FR-01`, `E10-FR-02`, `E10-FR-03`, `E10-FR-04`, `E10-FR-05` | `tests/security/queues/queue-config-rls-privileges.test.ts` and `tests/concurrency/queues/queue-config-race.test.ts` pass against real PostgreSQL 17 as `app_runtime`; Audit and log canary tests confirm zero patient data and exact field lists for queue audits; BD-05 and BD-10 defaults documented as `Open (default active)` evidence notes for manager sign-off | todo |

