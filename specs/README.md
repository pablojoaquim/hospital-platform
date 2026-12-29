# Epic Specifications Index (SDD — Spec → Plan → Tasks → Code)

Authority: `CONSTITUTION.md`, `docs/TDD.md` (HMP-TDD-001 v0.2), `docs/business-decisions.md` (BD-01..BD-13), `docs/ADR/` (ADR-001..ADR-030), `docs/domain/*` (§23 seven design artifacts), `backlog/backlog.json`.
**Status of this package:** For manager review. **No application code** is written until the manager explicitly approves starting implementation (gate in `CONSTITUTION.md` §1).

## Shared contracts every epic spec references

- [`_shared/api-conventions.md`](_shared/api-conventions.md): `/api/v1` base path, response envelopes, error codes, HTTP status mapping, cursor pagination, `Idempotency-Key`, `X-Tenant-Id`, `X-Request-Id`, `Cache-Control: no-store`, OpenAPI generation, log redaction / route-template-only access logs.
- [`docs/domain/state-machines.md`](../docs/domain/state-machines.md): single source of truth for `CareEpisode`, `QueueEntry`, `Appointment`, `Consultation`, `DisplayDevice` transitions, guards, timestamps, and side effects.
- [`docs/domain/database-design.md`](../docs/domain/database-design.md): snake_case SQL / camelCase Prisma `@map`, forced RLS, `app_runtime` `NOBYPASSRLS`, composite `UNIQUE (tenant_id, id)` and chain FKs, `ON DELETE RESTRICT` everywhere, `SECURITY DEFINER` allowlist, global identity boundary.
- [`docs/domain/security-design.md`](../docs/domain/security-design.md): exact permission catalog, 5 tenant system roles + `PLATFORM_ADMIN` / `IDENTITY_STEWARD`, separation of duties (`triage.protocol.approve` only on `CLINICAL_GOVERNANCE`), attribute-based guards.
- [`docs/domain/deployment-design.md`](../docs/domain/deployment-design.md) and [`docs/domain/test-strategy.md`](../docs/domain/test-strategy.md): local Docker ports, AWS topology/health/CI/CD, test layers and coverage gates.
- Runbooks (`docs/runbooks/`): pre-written operationally accurate procedures, executed and verified by drill in M10.

## Backlog rules (machine-validated by `scripts/validate-sdd.cjs`)

1. **Only three levels:** Milestones (`M0`–`M10`) → Epics (`E01`–`E17`, each with **one home milestone**) → Tasks (`E0X-TYY`). No stories or User Story files.
2. Every task's `milestone` equals its epic's `milestone`.
3. `dependsOn` lists task IDs in the **same or an earlier milestone** only; the dependency graph is acyclic. Tasks inside an epic are ordered sequentially by default in their `dependsOn` chain (with explicit cross-epic dependencies only pointing to earlier/same milestone tasks).
4. Each epic `spec.md` defines `### FR-01 — ...` headings (`FR-xx` local per epic). Tasks reference them via `requirements: ["E0X-FR-01"]` (fully qualified `E0X-FR-xx`). Validator checks **both directions**: every task requirement exists as `FR-xx` in its own epic's `spec.md`, and every `FR-xx` in `spec.md` is referenced by ≥1 task of that epic.
5. Every task ID of an epic appears in that epic's `plan.md` task table.
6. A task is marked `done` only via `node scripts/update-task.cjs <TASK_ID> done "<concrete evidence>"`, which enforces all `dependsOn` are `done`, records `evidence` and `completedAt`, and regenerates `docs/backlog.md`, `docs/backlog.csv`, `docs/roadmap.md`, `docs/traceability.md`. Only `E01-T01` (the SDD documentation/baseline package itself) is `done` at handover; **all code/migration/test/infra tasks are `todo`**.
7. Business/clinical/legal uncertainties are never decided silently by the developer: epics cite `BD-xx` IDs and implement the recommended default behind feature flags/tenant config and synthetic data until the manager closes the BD item.

## Milestone → Epic → Spec / Plan map

| Milestone | TDD §19 Phase | Exit criteria (TDD §19) | Epic | Folder | Title |
|---|---|---|---|---|---|
| M0 | Build Readiness (pre-Phase 1 gate) | SDD package approved by manager; monorepo/tooling/CI/local Docker skeleton boots | E01 | `01-engineering-baseline` | Engineering baseline, SDD governance & local platform |
| M1 | Phase 1 — Foundation | Authenticated tenant-scoped request and tested RLS | E02 | `02-tenant-security-rbac` | Tenancy, authentication, RBAC, audit & security controls |
| M1 | Phase 1 — Foundation | Authenticated tenant-scoped request and tested RLS | E03 | `03-platform-reliability-core` | Reliability core: outbox, idempotency, crypto, rate limits & health |
| M2 | Phase 2 — Organization | Tenant can configure its operational structure | E04 | `04-hospital-structure` | Hospital, site, sector, room & tenant configuration |
| M2 | Phase 2 — Organization | Tenant can configure its operational structure | E05 | `05-users-and-professionals` | Users, invitations, professionals, specialties & assignments |
| M3 | Phase 3 — Patient identity | New, matched, and ambiguous identity flows verified | E06 | `06-global-patient-identity` | Global patient identity, matching, reconciliation & merge |
| M3 | Phase 3 — Patient identity | New, matched, and ambiguous identity flows verified | E07 | `07-local-patients-registration` | Local patient records, search & registration UI |
| M4 | Phase 4 — Emergency registration | Patient arrival creates one valid local episode | E08 | `08-emergency-care-episodes` | Emergency arrival, care episodes & disposition lifecycle |
| M5 | Phase 5 — Triage | Authorized triage workflow with immutable history | E09 | `09-triage` | Triage protocols, assessment, amendment & reassessment |
| M6 | Phase 6 — Queue | Concurrency-safe queue workflow | E10 | `10-queue-configuration-priority` | Queue configuration, priority rules & entry placement |
| M6 | Phase 6 — Queue | Concurrency-safe queue workflow | E11 | `11-queue-execution` | Queue execution: call-next, recall, arrival, transfer & board |
| M7 | Phase 7 — Consultation | End-to-end emergency episode can be completed | E12 | `12-consultations-rooms` | Consultations, room assignments & episode disposition |
| M8 | Phase 8 — Displays | Displays update and recover after disconnection | E13 | `13-displays-realtime` | Public displays, device lifecycle & realtime recovery |
| M9 | Phase 9 — Scheduling | Conflict-safe appointment workflow | E14 | `14-scheduling-appointments` | Schedules, availability, appointments & ADR-015 separation |
| M10 | Phase 10 — Production readiness | Security, load, backup, and operational acceptance | E15 | `15-reporting` | Operational reports, metrics & controlled CSV exports |
| M10 | Phase 10 — Production readiness | Security, load, backup, and operational acceptance | E16 | `16-observability-notifications-retention` | Observability, notifications & retention/legal hold enforcement |
| M10 | Phase 10 — Production readiness | Security, load, backup, and operational acceptance | E17 | `17-cloud-security-release` | AWS Terraform, security hardening, resilience & release drills |

Each folder contains `spec.md` (scope, workflows, numbered `FR-xx` requirements with testable criteria, API contract table, data invariants, business decision dependencies) and `plan.md` (module architecture, migration steps, public interfaces, UI components, test strategy with test file paths, task breakdown table with exact task IDs).

## TDD §23 seven design artifacts — delivery mapping

| TDD §23 # | Artifact | Where delivered in this package | Code-time artifact (built in tasks, never hand-drifted) |
|---|---|---|---|
| 1 | Database Design Specification | `docs/domain/database-design.md` + each epic `spec.md` "Data model & constraints" section + `plan.md` migration list | `prisma/schema.prisma`, `prisma/bootstrap/00_roles.sql`, `prisma/migrations/*` (E02–E17 per table ownership), metadata-driven FK/RLS integrity test |
| 2 | Domain State Machines | `docs/domain/state-machines.md` (all 5 aggregates) | `packages/domain/src/state-machines/` pure transition guard tables + exhaustive unit tests (E04/E08/E11/E12/E14/E13 — see `database-design.md` ownership) |
| 3 | API Contract (OpenAPI) | `specs/_shared/api-conventions.md` + per-epic `spec.md` API contract tables (exact TDD §8 paths + documented supporting endpoints, permissions, idempotency, error codes) | Zod schemas in `packages/contracts/src/http/` → `docs/openapi/openapi.json` generated in `E02-T06` (CI staleness check from then on) |
| 4 | Functional Specification (use cases & role workflows) | Per-epic `spec.md` sections "Role-based workflows" and "Functional requirements (`FR-xx`)" with acceptance criteria (no separate User Story files, per manager direction) | E2E Playwright scenarios `E2E-01`–`E2E-18` (`tests/e2e/`) mapped in `docs/traceability.md` |
| 5 | Security Design | `docs/domain/security-design.md` (threat model, classification, identity matching policy, RBAC matrix, RLS/definer model, edge controls) + ADR-016/019/024/029/030 | Security/RLS test suites (`tests/security/`), canary PHI tests, JWT/RLS integration suites |
| 6 | Deployment Design | `docs/domain/deployment-design.md` (VPC, subnets, SG, ECS sizing & pool math, RDS/Redis, health, CI/CD 11 steps, backup/PITR) + `docs/runbooks/*` | `infra/terraform/*`, `.github/workflows/*`, Compose files (E01 local, E17 AWS) |
| 7 | Test Strategy | `docs/domain/test-strategy.md` + per-epic `plan.md` test tables + `backlog/backlog.json` traceability maps (`acceptanceCriteria`, `e2eScenarios`, `nfrCoverage`, `eventCatalog`, `apiCoverage`) rendered to `docs/traceability.md` | Vitest/Playwright/k6 suites wired into §14.3 CI gate (E01 CI skeleton, E17 full suite + load/drill execution) |
