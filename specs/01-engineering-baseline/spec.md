# E01 — Engineering baseline, SDD governance & local platform — Functional & Technical Specification

- **Epic ID:** E01  
- **Home Milestone:** M0 — Build Readiness & SDD Approval (TDD Pre-Phase 1 (build readiness gate))  
- **Milestone exit criteria (TDD §19):** Manager approves SDD package; monorepo/tooling/CI/local Docker skeleton boots cleanly  
- **Status:** For manager review (SDD gate — no application code until explicit manager approval)  
- **TDD references:** §2.2, §3, §4.4–4.5, §17, §18, §19 Phase 1 prerequisites, §20, §23  
- **ADRs:** [ADR-001](../../docs/ADR/ADR-001.md) (Modular Monolith for initial product), [ADR-002](../../docs/ADR/ADR-002.md) (Node.js + TypeScript backend), [ADR-003](../../docs/ADR/ADR-003.md) (Fastify framework), [ADR-004](../../docs/ADR/ADR-004.md) (React + TypeScript frontend), [ADR-005](../../docs/ADR/ADR-005.md) (PostgreSQL primary database), [ADR-006](../../docs/ADR/ADR-006.md) (Shared database and schema for initial SaaS), [ADR-017](../../docs/ADR/ADR-017.md) (Monorepo (pnpm workspaces) + module boundary lint rules), [ADR-026](../../docs/ADR/ADR-026.md) (IaC with Terraform + GitHub Actions OIDC + expand-contract ECS rollout), [ADR-027](../../docs/ADR/ADR-027.md) (Prisma Migrate + custom SQL migrations, RLS/GRANT gates, bootstrap roles)  
- **Business decisions (manager-owned):** [BD-11](../../docs/business-decisions.md) (Workload scale targets, availability SLO, RPO and RTO), [BD-12](../../docs/business-decisions.md) (AWS region, data residency, and Law 25,326 cross-border review)
- **Backlog plan:** [plan.md](plan.md) | **Shared API rules:** [../_shared/api-conventions.md](../_shared/api-conventions.md) | **Backlog JSON:** [../../backlog/backlog.json](../../backlog/backlog.json)

## 1. Purpose & summary

Establishes the pnpm monorepo, TypeScript strict tooling, modular-monolith process skeletons (`api`, `websocket`, `worker`, `web`, `display`), shared contracts/domain packages, local Docker Compose environment (PostgreSQL 17, Redis 7, Keycloak 26, MinIO), migration runner and safety checks, and the 11-step CI pipeline skeleton. This is TDD §19 pre-coding build readiness: it turns the approved SDD package into an executable, lint-guarded engineering skeleton without implementing clinical business modules.

## 2. Scope

### In scope
- SDD documentation baseline (`CONSTITUTION.md`, `AGENTS.md`, ADR-001..030, domain designs, runbooks, 17 `spec.md` + 17 `plan.md`, `backlog/backlog.json`, validator/build scripts) and its machine validation.
- pnpm workspace layout per TDD §18: `apps/web`, `apps/display`, `apps/api` (thin entrypoint to `src/processes/api`), plus `src/processes/{api,websocket,worker}` bootstraps, `packages/{domain,contracts,ui,config}` and empty-by-design `src/modules/` (directories created only when implementing an epic).
- TypeScript `strict` (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` where compatible, `noImplicitOverride`), ESLint module-boundary rules (ADR-017), Prettier, Vitest, Playwright config.
- Local Docker Compose services (`postgres:17` with `00_roles.sql` init, `redis:7` with AUTH, `keycloak:26` realm import `infra/keycloak/realm-dev.json`, `minio` private buckets `hmp-exports-local`) and documented ports.
- Prisma CLI wiring (`prisma/schema.prisma` datasource `db` / generator `client` only — models added per owning epic), migration deploy script, `scripts/check-migration-safety.mjs` static SQL guard (ADR-027), and `.env.example` with non-secret placeholders.
- GitHub Actions CI workflow implementing TDD §14.3 11 steps (lint/module boundaries, typecheck, unit, build, secret/dependency scan, integration/RLS with services, contract/OpenAPI check, Docker image build & scan, staging deploy placeholder gated on environment approval, post-deploy smoke placeholder, manual production approval gate).

### Out of scope (explicitly excluded in MVP)
- Any clinical, identity, queue, consultation, scheduling, or display business logic or domain tables (belongs to E02–E16).
- AWS Terraform cloud resources and real cloud deploys (E17, M10; CI cloud jobs remain non-deploying until AWS credentials/environments exist and BD-12 is signed).
- Writing real code before the manager explicitly approves this SDD package (CONSTITUTION §1 gate).
- MVP §2.2 exclusions that apply platform-wide and are never smuggled in via this epic: full EHR/EMR, e-prescribing, laboratory/imaging orders & results, billing/claims, pharmacy, inpatient bed management, AI triage/diagnosis, native mobile apps, advanced clinical decision support; clinical notes/diagnoses/orders/attachments OFF by default (BD-08); patient self-service portal OFF by default (BD-06); client direct-to-S3 uploads and clinical document storage (ADR-021 S3 is non-clinical CSV report exports only).

## 3. Role-based workflows & use cases

### UC-01.01 — Developer boots local platform after approval
- **Actor(s):** Developer
- **Preconditions / trigger:** Manager approves SDD baseline and developer starts M0 coding
- **Flow:**
  1. Run `corepack enable && pnpm install --frozen-lockfile`.
  2. Copy `.env.example` to `.env` and start Docker Desktop.
  3. Run `pnpm infra:up` (docker compose up -d postgres redis keycloak minio) and `pnpm infra:wait` health checks.
  4. Run `pnpm db:bootstrap` (00_roles.sql) and `pnpm db:migrate` (prisma migrate deploy).
  5. Run `pnpm dev` to start `api` (3001), `websocket` (3002), `worker` (3003), `web` (5173), `display` (5174).
- **Outcome / audit / events:** All five processes start; `/health/live` and `/health/ready` respond on API; ESLint boundary check and `node scripts/validate-sdd.cjs` pass.

### UC-01.02 — Pull request passes CI gates and SDD validation
- **Actor(s):** CI pipeline (GitHub Actions)
- **Preconditions / trigger:** Pull request opened or updated
- **Flow:**
  1. Checkout with pinned actions; setup Node 24 + pnpm with cache.
  2. Run `node scripts/validate-sdd.cjs` and `node scripts/build-backlog.cjs --check`.
  3. Execute TDD §14.3 steps 1–11: lint/boundaries → typecheck → unit tests → build packages → dependency/secret scanning (pnpm audit, Gitleaks, Trivy fs) → integration/RLS tests against service containers (`app_runtime` NOBYPASSRLS) → OpenAPI/event snapshot diff → container build + Trivy image scan → deploy staging (disabled until cloud env exists) → smoke tests → protected production environment gate.
- **Outcome / audit / events:** Any boundary violation, stale backlog doc, SQL safety violation, secret leak, or failing test blocks merge.

## 4. Functional requirements

Each requirement below is referenced by at least one task in `backlog/backlog.json` via fully qualified ID `E..-FR-..`, and every task requirement resolves to exactly one `FR-xx` in this file (enforced bi-directionally by `scripts/validate-sdd.cjs`).

### FR-01 — Monorepo layout and module boundaries
- Repository uses pnpm workspaces (`pnpm-workspace.yaml`) with `apps/web`, `apps/display`, `apps/api`, `packages/domain`, `packages/contracts`, `packages/ui`, `packages/config` and root `src/processes/{api,websocket,worker}` exactly per TDD §18; no `src/modules/<name>` directory is pre-created empty.
- ESLint (`eslint-plugin-boundaries` or `import/no-restricted-paths`) rejects imports into `src/modules/*/internal/**`, `src/modules/*/repositories/**`, or another module's Prisma tables, allowing only `src/modules/<name>/index.ts`; a fixture file in `tests/lint/boundary-violation.fixture.ts` is verified to fail lint in a negative CI test.
- Package boundaries enforce `packages/domain` and `packages/contracts` have zero dependency on Fastify, Prisma, or React (pure TypeScript + Zod only).
- **Covered by tasks:** `E01-T01`, `E01-T02`

### FR-02 — Process composition roots and configuration
- `src/processes/api/main.ts` builds a Fastify 5 instance with `fastify-type-provider-zod`, `/health/live` and `/health/ready` registered at root (non-`/api/v1`), helmet, CORS allowlist, and graceful shutdown on `SIGTERM`/`SIGINT`.
- `src/processes/websocket/main.ts` and `src/processes/worker/main.ts` expose minimal health HTTP listeners on ports 3002/3003 and structured startup/shutdown logs without connecting business jobs yet.
- Environment configuration is parsed once via a strict Zod `envSchema` (`packages/config/src/env.ts`) — missing/invalid env fails fast at boot with non-secret error messages listing only variable names.
- **Covered by tasks:** `E01-T03`, `E01-T07`

### FR-03 — Database bootstrap and migration safety tooling
- `prisma/bootstrap/00_roles.sql` (idempotent `DO $$ ... IF NOT EXISTS pg_roles` blocks) creates `migration_owner` (table owner, runs migrations), `app_runtime` (`LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`, `idle_in_transaction_session_timeout = '15s'`, `statement_timeout = '5s'`), and `app_identity_login` (`NOBYPASSRLS`, used to `SET ROLE app_identity` — role created for E06 with `NOLOGIN` + membership grant pattern documented in ADR-019); `app_runtime` is never owner of any table.
- `scripts/check-migration-safety.mjs` scans new `prisma/migrations/*/migration.sql` files and fails on `ON DELETE CASCADE`, `TRUNCATE`, `DROP TABLE` without expand-contract marker comment `-- expand-contract: approved-drop <task-id>`, missing `FORCE ROW LEVEL SECURITY` on any `CREATE TABLE` with `tenant_id` (outside reference allowlist), `BYPASSRLS` grants to `app_runtime`, or `CREATE INDEX CONCURRENTLY` inside a transactional migration file without `-- non-transactional` header marker.
- Local migration script runs `00_roles.sql` via superuser/migration owner and `prisma migrate deploy` via `migration_owner`, then asserts `app_runtime` cannot `SELECT` a forced-RLS table without `app.tenant_id` (returns 0 rows).
- **Covered by tasks:** `E01-T04`

### FR-04 — Local Docker Compose development environment
- `docker-compose.yml` (plus `docker-compose.override.yml.example`) defines `postgres:17` (host 5432, healthcheck `pg_isready`), `redis:7` (host 6379, `--requirepass` from env, healthcheck `redis-cli ping`), `quay.io/keycloak/keycloak:26.0` (host 8180 HTTP / 8181 management health, `start-dev --import-realm` mounting `infra/keycloak/realm-dev.json`), and `minio/minio` (S3 9000, console 9003, init job creating private bucket `hmp-exports-local` with public access blocked).
- `infra/keycloak/realm-dev.json` configures realm `hmp-local`, public SPA client `hmp-web` with standard flow + PKCE S256 (`code_challenge_method: S256` enforced via client attribute), audiences `hmp-api`, test users for the 5 tenant system roles + `PLATFORM_ADMIN` + `IDENTITY_STEWARD` (synthetic passwords documented in `.env.example` for local use only), and 15-minute access token lifespan.
- Container images in Compose use pinned version tags (never `latest`) and named volumes; README documents how to start Docker Desktop on Windows (`Start-Process "$Env:ProgramFiles\Docker\Docker\Docker Desktop.exe"`) and wait for engine readiness.
- **Covered by tasks:** `E01-T05`

### FR-05 — Shared packages and API contract pipeline
- `packages/contracts` contains base Zod primitives (`uuidSchema`, `isoDateTimeSchema`, `dateSchema`, `cursorSchema`, pagination meta/error envelopes matching `specs/_shared/api-conventions.md`), event envelope schema (`eventVersion` integer ≥1), and an explicit event registry interface (`registerEvent(type, version, schema, routing)`).
- `packages/config` exports shared ESLint/TS/Vitest configs and `envSchema`; `packages/domain` exports branded ID/tenant types and `Result`/error base types with zero runtime I/O; `packages/ui` exports shared accessible primitives stub (`Button`/`Badge` tokens) using design tokens.
- OpenAPI generation script `scripts/generate-openapi.mjs` runs `tsx` over `packages/contracts` route registry (`@asteasolutions/zod-to-openapi`) to emit `docs/openapi/openapi.json` deterministically (sorted keys, stable formatting) and supports `--check` mode for CI diff gating from E02 onward.
- **Covered by tasks:** `E01-T02`, `E01-T04`

### FR-06 — Test harness and synthetic fixtures baseline
- Vitest projects configured for `unit` (no Docker), `integration` and `security` and `concurrency` (Node environment, Testcontainers `postgres:17` + `redis:7` with global setup applying `00_roles.sql` + `prisma migrate deploy` and exposing `app_runtime` and `migration_owner` connection strings).
- Test setup enforces `assertRuntimeRole(client)` helper executing `SELECT current_user, session_user, rls_bypass` via `pg_has_role`/`rolbypassrls` so any test accidentally connected as superuser fails immediately.
- Playwright configured (`playwright.config.ts`) for `chromium` with base URL `http://localhost:5173`, trace on first retry, `@axe-core/playwright` dependency, and a smoke test verifying the web shell renders; synthetic fixture helper uses reserved DNI range `90000000–90999999`.
- **Covered by tasks:** `E01-T06`

### FR-07 — CI/CD pipeline and repository hygiene
- `.github/workflows/ci.yml` defines all 11 TDD §14.3 stages with explicit `permissions: { contents: read }` default, OIDC `id-token: write` scoped only to deploy jobs, concurrency cancellation on PR branch, and service containers `postgres:17` + `redis:7` for steps 6–7.
- CI runs `node scripts/validate-sdd.cjs` and `node scripts/build-backlog.cjs --check` in step 1 so backlog JSON, `plan.md` task tables, `FR-xx` links, and generated docs can never merge stale.
- Secret scanning (Gitleaks), dependency audit (`pnpm audit --prod --audit-level high`), static analysis, Trivy filesystem + container scans run in CI; Dockerfiles (`apps/api/Dockerfile` multi-stage non-root `USER node`, `readOnlyRootFilesystem` compatible) build API, WS, and Worker images from the shared monorepo.
- `.gitignore` excludes `.env*` (except `.env.example`), `node_modules`, build outputs, Terraform state/`.tfvars`; `.nvmrc` / `engines.node >=24` and `packageManager` field pin pnpm version.
- **Covered by tasks:** `E01-T01`, `E01-T05`, `E01-T07`, `E01-T08`

## 5. API contract & event surface

All HTTP paths below are absolute paths under `/api/v1` (TDD §8.1 envelopes, error codes, pagination, `X-Tenant-Id`, `Idempotency-Key`, `Cache-Control: no-store` follow `specs/_shared/api-conventions.md`). Rows marked `(supporting)` extend TDD §8 to complete lifecycle/operational workflows; no TDD endpoint is renamed or omitted.

_No new HTTP endpoints introduced in this epic (infrastructure/library/operational epic; HTTP routes belong to consuming epics)._

**Domain & realtime events (ADR-011, ADR-022):**
- This epic emits no §10.2 domain catalog events (writes infrastructure/library or emits only audit rows and `internal.display.refresh` where specified in FRs).

## 6. Data model, constraints & RLS summary

Conventions (`docs/domain/database-design.md`): `id uuid` PK, `snake_case` SQL mapped via Prisma `@map`/`@@map` to `camelCase` fields, UTC `timestamptz`, fixed statuses `text` + `CHECK`, `UNIQUE (tenant_id, id)` on every tenant-scoped table, composite chain FKs, `ON DELETE RESTRICT` everywhere (zero `CASCADE`), `ENABLE` + `FORCE ROW LEVEL SECURITY` on all tenant tables using transaction-local `app.tenant_id` (`set_config(..., true)`), runtime role `app_runtime` is `NOBYPASSRLS`/`NOSUPERUSER`, raw SQL via `--create-only` hand-edited migrations (ADR-027), `ON DELETE` never cascades, `updated_at` set on every update.

- No business tables created in E01. Only Prisma's `_prisma_migrations` bookkeeping table is created by `prisma migrate deploy`, owned by `migration_owner`.
- Role bootstrap `00_roles.sql` is outside Prisma migration history so it runs before migrations in every environment (local init script, Testcontainers global setup, CI service setup, and ECS migration task pre-step).

## 7. Security, privacy & audit requirements

- Local `.env` never committed; `.env.example` contains non-secret local-only placeholders clearly marked `LOCAL DEV ONLY — SYNTHETIC`.
- Compose ports bind to `127.0.0.1` by default for Postgres/Redis/MinIO/Keycloak so local databases are not exposed on LAN interfaces.
- Container images run as non-root `node` user (uid 1000), multi-stage builds copy only production dependencies + compiled `dist`, and `HEALTHCHECK` uses Node HTTP call (no curl dependency in slim images).
- Cross-tenant access returns the exact same externally observable result as nonexistent (`404 RESOURCE_NOT_FOUND`, identical body keys and message template — TDD §8.1, AC-05).
- Access tokens verified with asymmetric algorithm allowlist only (`RS256`/`ES256`); tokens never stored in `localStorage`/`sessionStorage` (ADR-016); all API responses carry `Cache-Control: no-store` and `X-Request-Id`.
- Zero PHI in URLs/query strings for sensitive identifiers where avoidable (body POST used for `/patient-identities/match`), zero PHI in logs/metrics labels/audit metadata (`requestId` + non-PHI codes only); canary PHI log scan required on new endpoints.

## 8. Business decisions & feature-flag defaults

- **BD-11 (Workload scale targets, availability SLO, RPO and RTO):** implement recommended default from `docs/business-decisions.md` behind configuration/feature flag and synthetic data; status `Open (default active)` until manager closes it with concrete decision evidence.
- **BD-12 (AWS region, data residency, and Law 25,326 cross-border review):** implement recommended default from `docs/business-decisions.md` behind configuration/feature flag and synthetic data; status `Open (default active)` until manager closes it with concrete decision evidence.
- Non-production environments run with synthetic fixtures only (CONSTITUTION §2.9); `SYNTHETIC_DATA_ENVIRONMENT=true` required for local/CI seeds.

## 9. Traceability & verification summary

- **Acceptance criteria (TDD §22):** `AC-02` (A tenant administrator can configure hospitals, sites, sectors, rooms, professionals, users, and queues.); `AC-13` (Critical events are recoverable through the outbox mechanism.)
- **E2E scenarios (TDD §17.3):** Covered transitively through dependent workflows and cross-cutting suites in E17.
- **Non-functional requirements (TDD §15):** `NFR-001` (API responsiveness — target p95 below 500 ms for normal operations, excluding external dependencies); `NFR-004` (Tenant isolation — no unauthorized cross-tenant access); `NFR-007` (Observability — structured logs, metrics, correlation IDs); `NFR-008` (Maintainability — automated tests, modular boundaries, documented migrations); `NFR-009` (Accessibility — staff UI and displays designed for accessible use); `NFR-010` (Data protection — encryption, least privilege, audit, retention controls)
- **Tasks:** 8 tasks (`E01-T01`, `E01-T02`, `E01-T03`, `E01-T04`, `E01-T05`, `E01-T06`, `E01-T07`, `E01-T08`) — detailed verification strings and dependencies in [plan.md](plan.md) §7 and `docs/backlog.md`.
- RLS and tenant-isolation verification always runs against real PostgreSQL 17 via Testcontainers using `app_runtime` (`NOBYPASSRLS`) — never repository mocks (TDD §17.4, `docs/domain/test-strategy.md`).

