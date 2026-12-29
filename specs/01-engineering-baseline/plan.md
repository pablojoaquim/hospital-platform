# E01 — Engineering baseline, SDD governance & local platform — Implementation Plan

- **Epic:** E01 | **Home Milestone:** M0 | **Spec:** [spec.md](spec.md)
- **Status:** For manager review — planning only (no code, migrations, Dockerfiles, or CI application workflows are written before manager approval)
- **Modules touched (create directory only when implementing, TDD §18):** `packages/config`, `packages/domain (base types only)`, `packages/contracts (base envelopes/registry)`, `packages/ui (tokens/primitives)`, `src/processes/api`, `src/processes/websocket`, `src/processes/worker`, `apps/api`, `apps/web`, `apps/display`, `infra/keycloak`, `infra/docker`, `scripts`

## 1. Architecture, module boundaries & integration

Modular monolith in one pnpm monorepo (ADR-001, ADR-017): `apps/api`, `apps/display` (and internal WS/Worker entrypoints in `src/processes/{api,websocket,worker}` exposed by thin apps/scripts per TDD §18) contain composition roots and HTTP/socket adapters only; domain rules live in `packages/domain` and application services in module directories listed above. Cross-module access goes **only** through exported functions on `src/modules/<name>/index.ts` (enforced by ESLint `import/no-restricted-paths` — deep imports into another module's `internal/`, `repositories/`, or Prisma models fail lint). Multi-module writes share a single `TenantTx` transaction handle passed by the orchestrating workflow service (ADR-019).

**Consumed public interfaces / other modules:**
- None (foundation epic — every later epic depends on `E01` tooling and packages).

## 2. Database migrations, constraints, RLS & seeds

Workflow per ADR-027: update `prisma/schema.prisma` (camelCase fields + `@map`/`@@map`, `Decimal`/UUID/DateTime types matching `database-design.md`) → `pnpm prisma migrate dev --create-only --name <name>` → hand-edit generated `migration.sql` to add composite FKs (`ON DELETE RESTRICT`), `CHECK` constraints, partial unique indexes, GiST `EXCLUDE` constraints, `ENABLE`+`FORCE ROW LEVEL SECURITY` and policies, column/table `GRANT` to `app_runtime` (`NOBYPASSRLS`), `REVOKE UPDATE, DELETE` + `prevent_mutation()` triggers on append-only tables, and `SECURITY DEFINER` functions (`SECURITY DEFINER` functions always `SET search_path = pg_catalog, public` with `EXECUTE` revoked from `PUBLIC` and granted only to `app_runtime`) → run `node scripts/check-migration-safety.mjs` (blocks `ON DELETE CASCADE`, missing `FORCE ROW LEVEL SECURITY` on new tenant tables, `BYPASSRLS` grants, mixing `CONCURRENTLY` inside transaction blocks, and destructive drops without expand-contract marker); `UNIQUE (tenant_id, id)`, composite FK `tenant_id` presence and `app_runtime` privilege rules are enforced at DB level by the metadata-driven integrity test (`E02-T08`).

- No Prisma domain migration in E01; verify Prisma schema compiles (`prisma validate`) and `prisma migrate deploy` succeeds as no-op against empty database.
- `prisma/bootstrap/00_roles.sql` created and applied before migrations; verified roles: `migration_owner` (BYPASSRLS false — table owner via FORCE RLS exemption? No: table owner bypasses non-forced RLS, hence `FORCE ROW LEVEL SECURITY` mandatory; `migration_owner` used only for migrations and test fixture setup, never runtime API connections), `app_runtime` (`NOBYPASSRLS`), `app_identity_login` (`NOBYPASSRLS`).

## 3. Public application service interfaces (exported via `index.ts`)

Signatures below define the boundary contract; implementations pass `tx: TenantTx` (or `tx: DbTx` branded for `withUserTx`/`withIdentityTx`) explicitly and never open their own hidden transaction when composing cross-module workflows:

```ts
// packages/config/src/index.ts
export function loadEnv<T extends z.ZodTypeAny>(schema: T, source?: NodeJS.ProcessEnv): z.infer<T>;
export const baseEnvSchema: z.ZodObject<{ NODE_ENV: z.ZodEnum<["development","test","production"]>; DATABASE_URL: z.ZodString; DATABASE_RUNTIME_URL: z.ZodString; REDIS_URL: z.ZodString; LOG_LEVEL: z.ZodString; }>;
// packages/contracts/src/index.ts
export const uuidSchema: z.ZodString; export const isoDateTimeSchema: z.ZodString;
export interface EventRegistration<S extends z.ZodTypeAny> { eventType: string; eventVersion: number; schema: S; routes: ReadonlyArray<"internal" | "ws:display">; }
export function defineEvent<S extends z.ZodTypeAny>(reg: EventRegistration<S>): EventRegistration<S>;
```

## 4. Events, outbox, queues, workers & WebSocket integration

- Define `EventRegistration` and registry helper in `packages/contracts` (ADR-022) plus initial envelope JSON schema snapshot mechanism (`packages/contracts/schemas/events/` created by E02+ as events are registered — E01 ships empty catalog test proving unregistered event types fail `assertKnownEvent`).
- Redis pub/sub channel naming constants in `packages/contracts/src/events/channels.ts`: `ws:display` (strict allowlist: `PatientCalled`, `PatientRecalled`, `internal.display.refresh`) and internal consumer stream/pubsub abstraction (MVP internal consumers run inside Worker process subscribed to an in-process dispatch after outbox claim — documented in E03 so multi-worker correctness uses `processed_event_ids`).
- Event schemas are Zod schemas in `packages/contracts/src/events/` with `eventVersion: 1` literal and explicit allowlist mapping `eventType` → Zod schema; `internal.display.refresh` payload schema `{ sectorId: uuid, reasonCode: string matching ^[A-Z0-9_]{1,40}$ }` with `aggregateType: 'SectorDisplay'` (ADR-022 — non-catalog internal message, published to Redis `ws:display`, surfaced by WS to subscribed displays as `display.refresh` `{ sectorId }` only after verifying `sectorId` belongs to the socket's authenticated `tenantId`). Outbox rows always written inside the caller's open `withTenantTx` (`OutboxService.enqueue(tx, ...)`) and committed atomically with domain + audit rows.

## 5. Frontend, routes, state & accessibility (NFR-009)

- `apps/web` and `apps/display` Vite + React 19 + TypeScript shells with route placeholder pages (`/` health/about page in `apps/web`; `/` kiosk bootstrap status page in `apps/display` — no business screens yet), CSS reset + design tokens from `packages/ui`.
- Vite dev proxy `/api` → `http://localhost:3001` for local web development (production SPA calls configured API origin via runtime `config.js` / `VITE_API_BASE_URL` — no secrets in Vite env).
- Staff SPA (`apps/web`, React + TypeScript per ADR-004) uses TanStack Query + React Hook Form + Zod + minimal Zustand (ADR-018): query keys always start with `["tenant", tenantId, ...]`; switching tenant calls `queryClient.clear()` and resets Zustand stores before navigating; OIDC tokens held in memory (`oidc-client-ts` `InMemoryStore`) via Authorization Code + PKCE S256. HTTP client injects `Authorization`, `X-Tenant-Id`, `X-Request-Id` (UUID per request) and `Idempotency-Key` (stable per user click intent on mutations that support/require it).
- Accessibility (NFR-009, WCAG 2.1 AA): semantic landmarks/labels, keyboard-only completion of every form/action, visible focus, `aria-live="polite"` on call/status toasts (never flashing), minimum contrast 4.5:1 (public displays use high-contrast ≥ 7:1 large typography readable at 5 m distance), Playwright `@axe-core/playwright` scan = 0 critical/serious violations on every new route.

## 6. Test plan (red → green → refactor; real PostgreSQL for RLS)

Coverage gates (`docs/domain/test-strategy.md`): `packages/domain` ≥ 90% line / ≥ 85% branch; application services ≥ 80% line; 100% of new HTTP routes have happy-path + validation + permission-denied + cross-tenant tests; RLS tests use real PostgreSQL 17 Testcontainers bootstrapped with `prisma/bootstrap/00_roles.sql` + `prisma migrate deploy` and connect as `app_runtime` (`NOBYPASSRLS`) — **never mocks**.

| Test file path | Layer | What it proves |
|---|---|---|
| `tests/unit/config/env.test.ts` | Unit | Strict env schema rejects missing DATABASE_RUNTIME_URL, unknown NODE_ENV, and non-URL REDIS_URL; error output never includes secret values. |
| `tests/unit/contracts/event-registry.test.ts` | Unit | Event registry rejects duplicate `(eventType, eventVersion)` and unregistered eventType; `eventVersion` must be positive integer. |
| `tests/integration/bootstrap/roles-and-migrations.test.ts` | Integration (Testcontainers PG 17) | `00_roles.sql` is idempotent (applied twice); `app_runtime` has `rolbypassrls=false`, `rolsuper=false`, is not owner of `public` tables, and `idle_in_transaction_session_timeout` is 15000. |
| `tests/unit/scripts/migration-safety.test.ts` | Unit (script fixture) | `check-migration-safety.mjs` rejects SQL with `ON DELETE CASCADE`, `tenant_id` table without `FORCE ROW LEVEL SECURITY`, `GRANT BYPASSRLS`/`ALTER ROLE app_runtime BYPASSRLS`, and flags allowed pure-expand SQL as pass. |
| `tests/lint/module-boundaries.test.ts` | Lint negative harness | Deep import fixture from `src/modules/a/repositories/x` into `src/modules/b` fails ESLint with boundary rule ID; importing `src/modules/a/index.ts` passes. |
| `tests/e2e/smoke-shell.spec.ts` | E2E (Playwright) | `apps/web` and `apps/display` shells render with zero `@axe-core` critical/serious violations. |

## 7. Task breakdown (all task IDs of this epic — single source: `backlog/backlog.json`)

Execution order respects `dependsOn` (each `done` task requires all `dependsOn` `done` — enforced by `scripts/update-task.cjs`). Use `node scripts/update-task.cjs E0X-TYY in_progress` before coding and `node scripts/update-task.cjs E0X-TYY done "<concrete test/run evidence>"` only after tests pass.

| Task ID | Title | Type | Est. (d) | Depends on | Requirements | Verification criteria | Status |
|---|---|---|---|---|---|---|---|
| `E01-T01` | SDD baseline, ADRs, domain designs, runbooks, epic specs & validated backlog | docs | 4 | — | `E01-FR-01`, `E01-FR-07` | All 30 ADR files exist with required sections and are indexed in docs/ADR/README.md; All 17 spec.md and 17 plan.md exist with bi-directional FR/task links; node scripts/validate-sdd.cjs and node scripts/build-backlog.cjs --check exit 0 | done |
| `E01-T02` | Initialize pnpm monorepo, strict TypeScript, shared packages & boundary ESLint | feature | 2 | `E01-T01` | `E01-FR-01`, `E01-FR-05` | `pnpm install --frozen-lockfile`, `pnpm -r typecheck`, and `pnpm lint` pass on clean checkout; Negative fixture importing another module's internal path fails ESLint in automated test; packages/domain and packages/contracts package.json have zero dependencies on fastify, @prisma/client, react | todo |
| `E01-T03` | Process skeletons (API, WebSocket, Worker), env validation & graceful shutdown | backend | 2 | `E01-T02` | `E01-FR-02` | `vitest run tests/integration/processes/health-skeleton.test.ts` passes (API `/health/live` 200 envelope; SIGTERM closes server cleanly within 5 s); Boot with missing required env var exits non-zero before listening and logs variable name only (no value); WebSocket (3002) and Worker (3003) expose minimal `/health/live` HTTP 200 | todo |
| `E01-T04` | Role bootstrap SQL, Prisma wiring, migration safety checker & OpenAPI generator script | database | 2 | `E01-T03` | `E01-FR-03`, `E01-FR-05` | `00_roles.sql` applied twice against postgres:17 succeeds and `app_runtime` has `rolbypassrls=false`, `rolsuper=false`; `node scripts/check-migration-safety.mjs` passes repo migrations and fails unsafe fixture SQL in tests/unit/scripts/migration-safety.test.ts; `node scripts/generate-openapi.mjs --check` passes on freshly generated docs/openapi/openapi.json | todo |
| `E01-T05` | Local Docker Compose stack (Postgres 17, Redis 7, Keycloak 26 realm, MinIO) & README runbook | devops | 2 | `E01-T04` | `E01-FR-04`, `E01-FR-07` | `docker compose up -d postgres redis keycloak minio` followed by health checks reports all 4 services healthy within 90 s (Docker Desktop running); OIDC discovery `http://localhost:8180/realms/hmp-local/.well-known/openid-configuration` returns 200 with `code_challenge_methods_supported` containing `S256`; MinIO bucket `hmp-exports-local` exists and anonymous GET returns 403; all Compose DB/cache ports bound to 127.0.0.1 | todo |
| `E01-T06` | Test harness: Vitest projects, Testcontainers PG/Redis, runtime-role guard, Playwright & axe | test | 3 | `E01-T05`, `E01-T04` | `E01-FR-06` | `pnpm test:unit` and `pnpm test:integration` pass locally with Docker running; Testcontainers global setup asserts `assertRuntimeRole` rejects `migration_owner`/superuser connections and accepts `app_runtime` (`current_user = app_runtime`); `pnpm test:e2e -- smoke-shell` passes in Chromium with 0 axe critical/serious violations | todo |
| `E01-T07` | Web & display Vite shells and process Dockerfiles (non-root multi-stage) | frontend | 2 | `E01-T06`, `E01-T02` | `E01-FR-02`, `E01-FR-07` | `pnpm -r build` builds all apps and packages cleanly with zero TypeScript errors under strict mode; Built container images run with `id -u` = 1000 (non-root node user) and API image `GET /health/live` returns 200 inside container healthcheck; Both shells pass axe smoke scan | todo |
| `E01-T08` | GitHub Actions 11-step CI pipeline with SDD, migration, secret & container gates | devops | 2 | `E01-T07`, `E01-T05`, `E01-T06` | `E01-FR-07` | CI workflow YAML validated (`actionlint` passes with zero errors) and all 11 named TDD §14.3 jobs/steps present in order; CI run on pull request executes steps 1–8 and 10 green; staging/production deploy steps skip safely when environment variables/secrets are absent (never fake-success a failed smoke test); Failing a unit test or SDD validation fails the PR check (`merge_group`/`pull_request` blocked) | todo |

