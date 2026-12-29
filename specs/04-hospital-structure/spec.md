# E04 — Hospital, site, sector, room & tenant configuration — Functional & Technical Specification

- **Epic ID:** E04  
- **Home Milestone:** M2 — Organization — Hospitals, Users & Professionals (TDD Phase 2 — Organization)  
- **Milestone exit criteria (TDD §19):** Tenant can configure its operational structure  
- **Status:** For manager review (SDD gate — no application code until explicit manager approval)  
- **TDD references:** §6.5–6.6, §7.1, §8.3, §12.1 admin workspace, §13.2, §17.3 E2E-02, §22 AC-02  
- **ADRs:** [ADR-007](../../docs/ADR/ADR-007.md) (Tenant isolation: app controls + composite FKs + RLS), [ADR-017](../../docs/ADR/ADR-017.md) (Monorepo (pnpm workspaces) + module boundary lint rules), [ADR-018](../../docs/ADR/ADR-018.md) (Frontend state management (TanStack Query + RHF + Zustand minimal)), [ADR-019](../../docs/ADR/ADR-019.md) (Prisma/RLS transaction integration + global identity DB role boundary), [ADR-027](../../docs/ADR/ADR-027.md) (Prisma Migrate + custom SQL migrations, RLS/GRANT gates, bootstrap roles)  
- **Business decisions (manager-owned):** [BD-05](../../docs/business-decisions.md) (Queue prioritization and reassessment rules), [BD-07](../../docs/business-decisions.md) (Appointment confirmation and cancellation policies), [BD-10](../../docs/business-decisions.md) (Public display ticket format and privacy review)
- **Backlog plan:** [plan.md](plan.md) | **Shared API rules:** [../_shared/api-conventions.md](../_shared/api-conventions.md) | **Backlog JSON:** [../../backlog/backlog.json](../../backlog/backlog.json)

## 1. Purpose & summary

Implements TDD §6.5–6.6 and §8.3 organizational structure: `tenants` current/configuration endpoints and versioned/validated tenant operational settings, and `hospitals` → `sites` → `sectors` → `rooms` hierarchy with full tenant+hospital+site chain composite foreign keys, forced RLS, and `ON DELETE RESTRICT` (no hard-delete endpoints — deactivation via status transitions). Delivers the tenant administrator configuration workspace for M2 exit criteria ('Tenant can configure its operational structure').

## 2. Scope

### In scope
- Tables `hospitals`, `sites`, `sectors`, `rooms` with exact chain columns and composite FKs from `database-design.md` lines 83–86.
- Typed tenant configuration model stored in `tenants.settings` jsonb validated by strict Zod `tenantConfigurationSchema` (version field `configVersion` integer incremented on each PATCH; optimistic concurrency optional `expectedVersion` in PATCH body — canonical: `expectedVersion` optional integer in body, mismatch returns `409 CONFLICT` `VERSION_MISMATCH`, always merged server-side without allowing unknown keys).
- TDD §8.3 all 11 endpoints (`GET /tenants/current`, `GET/PATCH /tenants/current/configuration`, `GET/POST /hospitals`, `GET/POST /sites`, `GET/POST /sectors`, `GET/POST /rooms`) plus supporting `PATCH` endpoints for rename/status changes and `GET /organization/tree` for admin tree UI.
- No cross-request caching for tenant configuration: configuration is always read inside `withTenantTx` so committed changes take effect immediately on the next transaction (NFR-005 consistency).
- Web admin UI: tenant settings form, hospital/site/sector/room hierarchy tree with create/edit drawers and active/inactive status badges.

### Out of scope (explicitly excluded in MVP)
- Room availability checking for consultations `GET /rooms/{id}/availability` — owned by E12 (M7) per placement decision (avoids earlier milestone depending on E12).
- Queue creation and queue-specific rules (E10 — `queues` references `sector_id` from E04).
- Professional sector assignments (E05) and schedules (E14).
- Hard `DELETE` HTTP endpoints on organization entities (threat #9: `app_runtime` has no `DELETE` grant on org tables; removal is status deactivation: setting `status='INACTIVE'` is always allowed for structure maintenance, and **new** operational transactions (placing queue entry, starting consultation, booking appointment) reject `INACTIVE` rooms/sectors with `422 BUSINESS_RULE_VIOLATION` `SECTOR_INACTIVE`/`ROOM_INACTIVE`; existing historical rows remain readable).
- MVP §2.2 exclusions that apply platform-wide and are never smuggled in via this epic: full EHR/EMR, e-prescribing, laboratory/imaging orders & results, billing/claims, pharmacy, inpatient bed management, AI triage/diagnosis, native mobile apps, advanced clinical decision support; clinical notes/diagnoses/orders/attachments OFF by default (BD-08); patient self-service portal OFF by default (BD-06); client direct-to-S3 uploads and clinical document storage (ADR-021 S3 is non-clinical CSV report exports only).

## 3. Role-based workflows & use cases

### UC-04.01 — Tenant admin configures hospital hierarchy and tenant settings
- **Actor(s):** TENANT_ADMIN
- **Preconditions / trigger:** Tenant onboarded and configuring operational structure (E2E-02, AC-02)
- **Flow:**
  1. Open `/admin/organization`: UI calls `GET /organization/tree` (supporting, `organization.read`) returning nested `{ hospitals: [{ id, code, name, status, sites: [{ id, code, name, status, sectors: [{ id, code, name, sectorType, status, triageRequired, rooms: [{ id, code, label, roomType, status }] }] }] }] }`.
  2. Create hospital (`POST /hospitals` `{ code, name, timezone? }` → 201), site (`POST /sites` `{ hospitalId, code, name }` → 201), sector (`POST /sectors` `{ hospitalId, siteId, code, name, sectorType, triageRequired }` → 201), room (`POST /rooms` `{ hospitalId, siteId, sectorId, code, label, roomType }` → 201).
  3. Open tenant settings drawer (`GET /tenants/current/configuration` → form pre-populated with current values and `configVersion`), edit settings (e.g., `triageRequired` default true, `allowConcurrentOpenEpisodes` false, `allowDirectCallToConsult` false, `roomRequired` true, `maxActiveCallsShown` 20, `cancellationCutoffMinutes` 0) and submit `PATCH /tenants/current/configuration` with `expectedVersion`.
  4. Deactivate a room no longer in service via `PATCH /rooms/{id}` `{ status: 'INACTIVE' }` — subsequent `POST /queues` room binding (E10) or consultation room assignment (E12) rejects inactive room with `422 BUSINESS_RULE_VIOLATION` while historical audit rows remain intact.
- **Outcome / audit / events:** All hierarchy rows committed with `tenant_id` and chain IDs consistent by composite FK; changes audited (`organization.create`/`update` with `changedFields` only) in same transaction; staff read endpoints see new structure immediately.

### UC-04.02 — Non-admin or cross-tenant actor attempts structural change
- **Actor(s):** RECEPTIONIST or Tenant B admin
- **Preconditions / trigger:** Unauthorized create/update attempt
- **Flow:**
  1. `RECEPTIONIST` (has `organization.read`, lacks `organization.manage` and `tenant.configuration.update`) calls `POST /hospitals` or `PATCH /tenants/current/configuration` → Fastify `requirePermission` returns `403 FORBIDDEN` before any DB write.
  2. Tenant B admin calls `PATCH /hospitals/{tenantAHospitalId}` or `POST /sectors` referencing Tenant A `siteId` → repository pre-check under `withTenantTx` (forced RLS + explicit `tenant_id`) finds no site → `404 RESOURCE_NOT_FOUND` identical to nonexistent UUID.
  3. Tenant A admin sends `POST /sectors` with valid Tenant A `hospitalId` H1 and `siteId` belonging to Tenant A hospital H2 → chain pre-check detects `site.hospitalId !== hospitalId` → `422 BUSINESS_RULE_VIOLATION` (`details.reason: 'HOSPITAL_SITE_MISMATCH'`); direct SQL insert bypassing service fails composite FK `(tenant_id, hospital_id, site_id)` with `23503`.
- **Outcome / audit / events:** Zero unauthorized structural writes; identical 404 response shape for cross-tenant and nonexistent IDs; composite FK guarantees structural integrity at DB layer.

## 4. Functional requirements

Each requirement below is referenced by at least one task in `backlog/backlog.json` via fully qualified ID `E..-FR-..`, and every task requirement resolves to exactly one `FR-xx` in this file (enforced bi-directionally by `scripts/validate-sdd.cjs`).

### FR-01 — Tenant configuration model and endpoints
- `tenantConfigurationSchema` in `packages/contracts/src/http/tenant-config.ts` (`.strict()`, all fields with defaults): `configVersion` (int ≥1, default 1), `triageRequired` (bool, default true), `allowConcurrentOpenEpisodes` (bool, default false), `allowDirectCallToConsult` (bool, default false), `roomRequired` (bool, default true), `allowFromObservation` (bool, default false), `maxActiveCallsShown` (int 1–50, default 20), `recentCallsCount` (`z.literal(0)` default 0 — MVP canonical), `cancellationCutoffMinutes` (int 0–10080, default 0), `lateCheckInAllowed` (bool, default true), `noResponsePolicy` (`z.enum(['MANUAL_RETURN','AUTO_RETURN'])` default `'MANUAL_RETURN'`), `defaultMaxRecallsBeforeRequeue` (int 1–10, default 2), `timezoneDisplayFormat` (`z.literal('24h')` default `'24h'`).
- `GET /tenants/current` (`organization.read`) returns `{ id, name, slug, status, timezone, createdAt }` from `tenants` row for `ctx.tenantId`; `GET /tenants/current/configuration` (`organization.read`) returns validated settings object with defaults applied (missing keys in legacy `settings` filled by Zod `.default()`); `PATCH /tenants/current/configuration` (`tenant.configuration.update`) validates `.strict()` body, checks `expectedVersion` if provided (mismatch → `409 CONFLICT` `details.reason: 'VERSION_MISMATCH'`), deep-merges only provided fields with current config, increments `configVersion` by 1, updates `tenants.settings` exclusively via the reviewed `SECURITY DEFINER` function `update_tenant_settings(p_settings jsonb, p_expected_version int)` (since `app_runtime` has no direct UPDATE grant on `tenants`) that verifies `app.tenant_id` context non-null, updates `tenants.settings` only for `id = app.tenant_id` and `status = 'ACTIVE'`, bumps `configVersion`, and returns new settings — granted `EXECUTE` to `app_runtime` only. Audit row `tenant.configuration.update` with `metadata: { changedFields: [...topLevelKeysOnly], configVersion }` (keys only, never values) inside same `withTenantTx`.
- `PATCH` rejects unknown settings keys (`400 VALIDATION_ERROR`), invalid ranges (e.g. `maxActiveCallsShown: 0` or `recentCallsCount: 5` → `400`), and cross-tenant `tenants` modification is impossible (`404`/RLS).
- **Covered by tasks:** `E04-T01`, `E04-T02`

### FR-02 — Organization schema with full parent-chain composite foreign keys
- `hospitals`: `id uuid PK`, `tenant_id uuid NOT NULL`, `code text NOT NULL` (`^[A-Z0-9_-]{1,32}$` uppercase normalized), `name text NOT NULL` (1–120 chars, trimmed), `timezone text NULL` (defaults to tenant timezone when null at read), `status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE'))`, timestamps, `UNIQUE (tenant_id, code)`, `UNIQUE (tenant_id, id)`. Forced RLS.
- `sites`: `hospital_id uuid NOT NULL`, FK `(tenant_id, hospital_id)` → `hospitals(tenant_id, id)` `ON DELETE RESTRICT`, `UNIQUE (tenant_id, hospital_id, code)`, `UNIQUE (tenant_id, hospital_id, id)`, `UNIQUE (tenant_id, id)` — plus `UNIQUE (tenant_id, id)` used for child lookups. `code`/`name`/`status` same rules as hospitals.
- `sectors`: `site_id uuid NOT NULL`, `hospital_id uuid NOT NULL` (denormalized chain parent), FK `(tenant_id, hospital_id, site_id)` → `sites(tenant_id, hospital_id, id)` `ON DELETE RESTRICT`, `sector_type text NOT NULL DEFAULT 'EMERGENCY' CHECK (sector_type IN ('EMERGENCY','OUTPATIENT','DIAGNOSTIC','OBSERVATION','SUPPORT'))`, `triage_required boolean NOT NULL DEFAULT true`, `UNIQUE (tenant_id, site_id, code)`, `UNIQUE (tenant_id, id)`, `UNIQUE (tenant_id, hospital_id, site_id, id)` and `UNIQUE (tenant_id, site_id, id)` exactly per `database-design.md` line 85.
- `rooms`: `hospital_id uuid NOT NULL`, `site_id uuid NOT NULL`, `sector_id uuid NOT NULL`, composite FK `(tenant_id, hospital_id, site_id, sector_id)` → `sectors(tenant_id, hospital_id, site_id, id)` `ON DELETE RESTRICT` (note `sectors` needs `UNIQUE (tenant_id, hospital_id, site_id, id)` — listed above and declared non-partial table constraint so FK target valid), `code text NOT NULL`, `label text NOT NULL` (public display label e.g. `'Room 4'` — non-PHI, max 40 chars, never patient name), `room_type text NOT NULL DEFAULT 'CONSULTATION' CHECK (room_type IN ('CONSULTATION','TRIAGE','PROCEDURE','OBSERVATION','OTHER'))`, `status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE','MAINTENANCE'))`, `UNIQUE (tenant_id, sector_id, code)`, `UNIQUE (tenant_id, id)`.
- **Covered by tasks:** `E04-T01`, `E04-T03`

### FR-03 — TDD §8.3 hospital, site, sector and room endpoints
- All 11 §8.3 endpoints with exact paths (`GET /tenants/current`, `GET /tenants/current/configuration`, `PATCH /tenants/current/configuration`, `GET/POST /hospitals`, `GET/POST /sites`, `GET/POST /sectors`, `GET/POST /rooms`). Create endpoints return `201` with `{ data: resource, meta: { requestId } }`; list endpoints return `200` `{ data: [...], meta: { requestId, nextCursor, hasMore, limit } }` ordered `code ASC, id ASC` with `limit` default 20 max 200 and optional `status` filter and parent filters (`hospitalId` on `/sites`; `siteId` or `hospitalId` on `/sectors`; `sectorId`, `siteId`, or `hospitalId` on `/rooms`).
- Supporting endpoints: `PATCH /hospitals/{id}`, `PATCH /sites/{id}`, `PATCH /sectors/{id}`, `PATCH /rooms/{id}` (`organization.manage`, `.strict()` body allowing `name`/`label`/`roomType`/`sectorType`/`triageRequired`/`status` per entity — never `tenantId` or changing parent `hospitalId`/`siteId` chain via PATCH; moving a sector to another site is not supported in MVP to preserve history chain integrity — return `400 VALIDATION_ERROR` on parent ID keys), and `GET /organization/tree` (`organization.read`, returns full nested active+inactive hierarchy in one consistent tenant tx, max payload guard via Zod).
- All create/PATCH endpoints write `audit_logs` in same `withTenantTx` (`organization.hospital.create`, `organization.sector.update`, etc., `metadata: { changedFields: [...] }` or `{ code }` non-PHI org code only); validation and RLS: `GET` with cross-tenant `{id}` on PATCH returns `404 RESOURCE_NOT_FOUND`; `POST` referencing another tenant's `hospitalId`/`siteId`/`sectorId` pre-checks parent under RLS first → `404 RESOURCE_NOT_FOUND` (never leaks 422 vs FK error for cross-tenant IDs).
- **Covered by tasks:** `E04-T03`, `E04-T06`

### FR-04 — Chain consistency, uniqueness and concurrency behavior
- Application service validates parent chain inside same `withTenantTx`: `sites` verifies `hospital` is visible and `ACTIVE` (creating a child under an `INACTIVE` parent returns `422 BUSINESS_RULE_VIOLATION` `PARENT_INACTIVE`); `sectors` verifies `site.hospitalId === body.hospitalId` (else `422 HOSPITAL_SITE_MISMATCH`); `rooms` verifies `sector.siteId === body.siteId` AND `sector.hospitalId === body.hospitalId` (else `422` `SECTOR_PARENT_MISMATCH`). Direct SQL tests additionally prove composite FKs reject mismatched chains with SQLSTATE `23503`.
- Duplicate `(tenant_id, code)` on hospitals or `(tenant_id, ..., code)` on sites/sectors/rooms → PostgreSQL `23505` mapped by constraint-name allowlist to `409 CONFLICT` with `details.reason: 'ORG_CODE_EXISTS'` (never raw constraint message).
- Concurrent creates of same code: exactly one commits (`201`), all others receive `409 CONFLICT` — verified with 10 parallel requests in `tests/concurrency/org/org-code-race.test.ts`.
- **Covered by tasks:** `E04-T03`, `E04-T06`

### FR-05 — Administrative status lifecycle and downstream guard helpers
- Status transitions on structure: `ACTIVE ↔ INACTIVE` (`hospitals`, `sites`, `sectors`); rooms `ACTIVE ↔ INACTIVE` and `ACTIVE ↔ MAINTENANCE` (`MAINTENANCE` treated as not available for new consultation assignments just like `INACTIVE`). Terminal `CLOSED`/`DELETED` status does not exist — rows are never deleted via API (`app_runtime` has no `DELETE` grant on any E04 table — verified by privilege test).
- Export `OrganizationService` public helpers consumed by later epics (all taking `tx: TenantTx` and never opening their own transaction): `getSectorChain(tx, sectorId)` returning `{ sectorId, siteId, hospitalId, sectorStatus, siteStatus, hospitalStatus, triageRequired, sectorType }` or `null` (for E08 registration chain validation), `getRoomInSector(tx, roomId, sectorId)` returning room + status or `null` (for E11 recall room validation, E12 assignment, E10 queue room binding), `isStructureActiveForNewActivity(...)` pure helper.
- Consumers calling `getSectorChain` for cross-tenant `sectorId` receive `null` and must map to `404 RESOURCE_NOT_FOUND` — never leak existence.
- **Covered by tasks:** `E04-T03`, `E04-T04`

### FR-06 — Organization admin UI and accessibility (NFR-009)
- Routes: `/admin/organization` (`organization.read` for view; action buttons gated by `organization.manage` and `tenant.configuration.update` via `PermissionGate`) with left hierarchy tree (Hospital → Site → Sector → Room, expand/collapse keyboard-operable via `aria-expanded` and arrow keys, search filter by code/label client-side over loaded tree) and right detail panel.
- Create/edit drawers use React Hook Form + Zod resolvers sharing `@hmp/contracts` schemas (`code` auto-uppercased on blur, `label` with helper text 'Shown on public displays — never include patient names'), inline field error messages linked via `aria-describedby`, status badge (`ACTIVE` green, `INACTIVE` neutral, `MAINTENANCE` amber with text label — never color alone).
- Tenant settings form at `/admin/organization/settings` (`tenant.configuration.update` to edit; `organization.read` sees read-only values) showing `configVersion` conflict toast with 'Reload latest settings' button when `409 VERSION_MISMATCH` occurs; after save invalidates `['tenant', tenantId, 'organization']` and `['tenant', tenantId, 'tenant-config']` TanStack Query keys only (never other tenants' caches).
- **Covered by tasks:** `E04-T05`, `E04-T06`

## 5. API contract & event surface

All HTTP paths below are absolute paths under `/api/v1` (TDD §8.1 envelopes, error codes, pagination, `X-Tenant-Id`, `Idempotency-Key`, `Cache-Control: no-store` follow `specs/_shared/api-conventions.md`). Rows marked `(supporting)` extend TDD §8 to complete lifecycle/operational workflows; no TDD endpoint is renamed or omitted.

| Method | Full path | Origin | Permission / auth | Idempotency-Key | Purpose & contract notes |
|---|---|---|---|---|---|
| GET | `/api/v1/tenants/current` | TDD §8.3 | `organization.read` | — | Current tenant summary from verified `X-Tenant-Id` membership |
| GET | `/api/v1/tenants/current/configuration` | TDD §8.3 | `organization.read` | — | Validated operational configuration with defaults and `configVersion` |
| PATCH | `/api/v1/tenants/current/configuration` | TDD §8.3 | `tenant.configuration.update` | — | Strict partial update via `update_tenant_settings` `SECURITY DEFINER`; optional `expectedVersion` → `409 VERSION_MISMATCH`; audit `changedFields` only |
| GET | `/api/v1/hospitals` | TDD §8.3 | `organization.read` | — | Cursor-paginated hospitals (`code ASC, id ASC`), optional `status` filter |
| POST | `/api/v1/hospitals` | TDD §8.3 | `organization.manage` | Optional (supported) | Create hospital (201); `UNIQUE(tenant_id, code)` duplicate → `409 CONFLICT` `ORG_CODE_EXISTS` |
| GET | `/api/v1/sites` | TDD §8.3 | `organization.read` | — | List sites; optional `hospitalId` filter (cross-tenant filter yields empty `data` array) |
| POST | `/api/v1/sites` | TDD §8.3 | `organization.manage` | Optional (supported) | Create site under `ACTIVE` hospital (201); cross-tenant `hospitalId` → `404` |
| GET | `/api/v1/sectors` | TDD §8.3 | `organization.read` | — | List sectors with `siteId`/`hospitalId` filters, `sectorType`, `triageRequired`, `status` |
| POST | `/api/v1/sectors` | TDD §8.3 | `organization.manage` | Optional (supported) | Create sector with chain `(tenant_id, hospital_id, site_id)` FK (201); parent mismatch → `422` |
| GET | `/api/v1/rooms` | TDD §8.3 | `room.read` (all 5 default roles hold `room.read`) | — | List rooms with `sectorId`/`siteId`/`hospitalId`/`status` filters; returns `label` public room label |
| POST | `/api/v1/rooms` | TDD §8.3 | `organization.manage` | Optional (supported) | Create room with full 4-column chain FK (201); `label` non-PHI validation |
| PATCH | `/api/v1/hospitals/{id}` | (supporting) | `organization.manage` (supporting) | — | Rename or change `status` (`ACTIVE`/`INACTIVE`); parent/tenant immutable |
| PATCH | `/api/v1/sites/{id}` | (supporting) | `organization.manage` (supporting) | — | Rename or change `status`; cross-tenant → `404` |
| PATCH | `/api/v1/sectors/{id}` | (supporting) | `organization.manage` (supporting) | — | Update `name`, `sectorType`, `triageRequired`, `status`; `siteId`/`hospitalId` immutable |
| PATCH | `/api/v1/rooms/{id}` | (supporting) | `organization.manage` (supporting) | — | Update `label`, `roomType`, `status` (`ACTIVE`/`INACTIVE`/`MAINTENANCE`); chain immutable |
| GET | `/api/v1/organization/tree` | (supporting) | `organization.read` (supporting) | — | Single-query-transaction nested hospital→site→sector→room tree for admin UI |

**Domain & realtime events (ADR-011, ADR-022):**
- This epic emits no §10.2 domain catalog events (writes infrastructure/library or emits only audit rows and `internal.display.refresh` where specified in FRs).

## 6. Data model, constraints & RLS summary

Conventions (`docs/domain/database-design.md`): `id uuid` PK, `snake_case` SQL mapped via Prisma `@map`/`@@map` to `camelCase` fields, UTC `timestamptz`, fixed statuses `text` + `CHECK`, `UNIQUE (tenant_id, id)` on every tenant-scoped table, composite chain FKs, `ON DELETE RESTRICT` everywhere (zero `CASCADE`), `ENABLE` + `FORCE ROW LEVEL SECURITY` on all tenant tables using transaction-local `app.tenant_id` (`set_config(..., true)`), runtime role `app_runtime` is `NOBYPASSRLS`/`NOSUPERUSER`, raw SQL via `--create-only` hand-edited migrations (ADR-027), `ON DELETE` never cascades, `updated_at` set on every update.

- `hospitals` (`UNIQUE(tenant_id, code)`, `UNIQUE(tenant_id, id)`, forced RLS, `app_runtime` `SELECT, INSERT, UPDATE` no `DELETE`, indexes `(tenant_id, status, code)`).
- `sites` (`FOREIGN KEY (tenant_id, hospital_id) REFERENCES hospitals(tenant_id, id) ON DELETE RESTRICT`, `UNIQUE(tenant_id, hospital_id, code)`, `UNIQUE(tenant_id, hospital_id, id)`, `UNIQUE(tenant_id, id)`).
- `sectors` (`FOREIGN KEY (tenant_id, hospital_id, site_id) REFERENCES sites(tenant_id, hospital_id, id) ON DELETE RESTRICT`, `UNIQUE(tenant_id, site_id, code)`, `UNIQUE(tenant_id, id)`, table `UNIQUE (tenant_id, hospital_id, site_id, id)`, `UNIQUE (tenant_id, site_id, id)`).
- `rooms` (`FOREIGN KEY (tenant_id, hospital_id, site_id, sector_id) REFERENCES sectors(tenant_id, hospital_id, site_id, id) ON DELETE RESTRICT`, `UNIQUE(tenant_id, sector_id, code)`, `UNIQUE(tenant_id, id)`, plus non-partial `UNIQUE (tenant_id, sector_id, id)` so child tables (E12 `room_assignments`, E14 `appointments`) can declare composite FKs `(tenant_id, sector_id, room_id)` binding a room to its sector within the tenant).
- `tenants.settings` updated only via new `SECURITY DEFINER update_tenant_settings(p_settings jsonb, p_expected_version int)` (`SET search_path = pg_catalog, public`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO app_runtime`, internally checks `nullif(current_setting('app.tenant_id', true), '')::uuid IS NOT NULL` and updates only that tenant row where `status = 'ACTIVE'`, returns updated settings JSONB or raises `40001`/`P0001` custom SQLSTATE mapped to `409` version mismatch / `403 TENANT_SUSPENDED`). Added to `security-definer-audit.test.ts` allowlist.

## 7. Security, privacy & audit requirements

- Organization codes (`code`), `label`, `name` of rooms/sectors are non-PHI facility labels; API schemas still constrain max lengths and forbid control characters (`Zod` regex disallowing `\p{C}`).
- `organization.read` vs `room.read`: `GET /rooms` uses `room.read` (held by all 5 default roles per `security-design.md`), `GET /rooms/{id}/availability` in E12 also uses `room.read`; all `POST`/`PATCH` structural mutations require `organization.manage` (`TENANT_ADMIN` only by default).
- Cross-tenant parent filter query params on list endpoints return empty arrays (`200` `data: []`) — never return another tenant's rows or error details about parent existence.
- Cross-tenant access returns the exact same externally observable result as nonexistent (`404 RESOURCE_NOT_FOUND`, identical body keys and message template — TDD §8.1, AC-05).
- Access tokens verified with asymmetric algorithm allowlist only (`RS256`/`ES256`); tokens never stored in `localStorage`/`sessionStorage` (ADR-016); all API responses carry `Cache-Control: no-store` and `X-Request-Id`.
- Zero PHI in URLs/query strings for sensitive identifiers where avoidable (body POST used for `/patient-identities/match`), zero PHI in logs/metrics labels/audit metadata (`requestId` + non-PHI codes only); canary PHI log scan required on new endpoints.

## 8. Business decisions & feature-flag defaults

- **BD-05 (Queue prioritization and reassessment rules):** implement recommended default from `docs/business-decisions.md` behind configuration/feature flag and synthetic data; status `Open (default active)` until manager closes it with concrete decision evidence.
- **BD-07 (Appointment confirmation and cancellation policies):** implement recommended default from `docs/business-decisions.md` behind configuration/feature flag and synthetic data; status `Open (default active)` until manager closes it with concrete decision evidence.
- **BD-10 (Public display ticket format and privacy review):** implement recommended default from `docs/business-decisions.md` behind configuration/feature flag and synthetic data; status `Open (default active)` until manager closes it with concrete decision evidence.
- BD-07 staff cancellation cutoff (`cancellationCutoffMinutes`, default 0) and BD-05 queue defaults stored in tenant configuration schema now, consumed by E10/E14.
- `DISPLAY_SHOW_ROOM_ONLY` kiosk privacy-hardening flag (BD-10 default false) is a display-app runtime setting (`window.__DISPLAY_CONFIG__` in E13), not a snapshot field — documented here so tenant admins know where it is configured.

## 9. Traceability & verification summary

- **Acceptance criteria (TDD §22):** `AC-02` (A tenant administrator can configure hospitals, sites, sectors, rooms, professionals, users, and queues.); `AC-05` (A tenant cannot retrieve another tenant's patient or clinical records.)
- **E2E scenarios (TDD §17.3):** `E2E-02` (Hospital and sector configuration.); `E2E-17` (Tenant B attempting to access Tenant A resources.)
- **Non-functional requirements (TDD §15):** `NFR-001` (API responsiveness — target p95 below 500 ms for normal operations, excluding external dependencies); `NFR-004` (Tenant isolation — no unauthorized cross-tenant access); `NFR-005` (Reliability — critical operations transactional and idempotent); `NFR-008` (Maintainability — automated tests, modular boundaries, documented migrations); `NFR-009` (Accessibility — staff UI and displays designed for accessible use); `NFR-010` (Data protection — encryption, least privilege, audit, retention controls)
- **Tasks:** 6 tasks (`E04-T01`, `E04-T02`, `E04-T03`, `E04-T04`, `E04-T05`, `E04-T06`) — detailed verification strings and dependencies in [plan.md](plan.md) §7 and `docs/backlog.md`.
- RLS and tenant-isolation verification always runs against real PostgreSQL 17 via Testcontainers using `app_runtime` (`NOBYPASSRLS`) — never repository mocks (TDD §17.4, `docs/domain/test-strategy.md`).

