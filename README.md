# Hospital Management & Patient Flow Platform

Spec-Driven Development (SDD) baseline for the MVP described in `docs/TDD.md` (HMP-TDD-001 v0.2).

> **Status at handover:** SDD package complete and machine-validated. **No application code, migrations, Dockerfiles or CI application workflows exist yet** — the coding gate is closed until the manager explicitly approves starting implementation (see `CONSTITUTION.md` §1 and `AGENTS.md`). Only `E01-T01` (the SDD baseline itself) is `done`; the other 131 tasks are `todo`.

## 5-minute manager review guide

1. Read `CONSTITUTION.md` (roles, non-negotiable invariants, SDD gate).
2. Skim `docs/roadmap.md` (generated from `backlog/backlog.json`) for the M0–M10 milestones, exit criteria and 17 epics.
3. Review `docs/business-decisions.md`: **13 manager-owned decisions (BD-01..BD-13)**. Each currently applies the recommended default behind a flag or synthetic data, with a `Needed by` milestone. You only need to decide each item before its real-data/exit gate; nothing blocks early coding with synthetic data.
4. Check technical decisions in `docs/ADR/README.md` (**ADR-001..ADR-030**); technical choices are developer-owned, business/clinical/legal choices are manager-owned.
5. Deep-dive priority specs in `specs/<slug>/spec.md` and implementation plans in `specs/<slug>/plan.md`:
   - `specs/02-tenant-security-rbac/` and `specs/03-platform-reliability-core/` (foundation),
   - `specs/06-global-patient-identity/` and `specs/07-local-patients-registration/` (identity, BD-01/BD-02),
   - `specs/09-triage/` (BD-04/BD-08), `specs/11-queue-execution/` (ADR-028 concurrency), `specs/13-displays-realtime/` (BD-10 privacy),
   - `specs/14-scheduling-appointments/` (BD-06/BD-07),
   - `specs/15-reporting/`, `specs/16-observability-notifications-retention/`, `specs/17-cloud-security-release/` (M10 release, BD-11/BD-12/BD-13).
6. Review generated traceability in `docs/traceability.md` (15 acceptance criteria, 18 E2E scenarios, 10 NFRs, 14-event catalog, 150 API rows = 77 TDD + 73 documented supporting).
7. Reply with the coding-gate approval (and any BD decisions you want to close); see [Approving the coding gate](#approving-the-coding-gate).

## Repository map

| Path | Purpose |
|---|---|
| `CONSTITUTION.md`, `AGENTS.md` | Governance, roles, non-negotiable invariants and per-task execution loop. |
| `docs/TDD.md` | Authoritative technical design document v0.2 (scope, domain, API, data, security, deployment, testing). |
| `docs/business-decisions.md` | Manager-owned decisions BD-01..BD-13 with recommended defaults and `Needed by` gates. |
| `docs/ADR/` | 30 architecture decision records with Context / Alternatives / Decision / Consequences. |
| `docs/domain/` | Database, security, deployment, state-machine and test-strategy design artifacts. |
| `docs/runbooks/` | Nine operational files: seven runbooks + restore drill template + index; verified by drills in E17. |
| `docs/archive/` | Archived legacy backlog artifacts; not the active plan. |
| `specs/` | 17 epic folders, each with `spec.md` and `plan.md`; shared API conventions in `specs/_shared/api-conventions.md`. |
| `backlog/backlog.json` | Single source of truth: milestones, epics, tasks and trace maps. |
| `scripts/` | Zero-dependency Node scripts for build, validation and task status updates. |
| `docs/backlog.md`, `docs/backlog.csv`, `docs/roadmap.md`, `docs/traceability.md` | Generated views — never edit by hand. |

Not yet present by design (created only after approval): `src/`, `apps/`, `packages/`, `prisma/`, `tests/`, `infra/`, `.github/workflows/`, Dockerfiles. See `docs/TDD.md` §18 and `docs/domain/deployment-design.md` for the target layout.

## Milestones

| Milestone | Theme | Exit criteria |
|---|---|---|
| M0 | Build Readiness & SDD Approval | Manager approves SDD package; monorepo/tooling/CI/local Docker skeleton boots cleanly. |
| M1 | Foundation — Tenancy, Security & Reliability Core | Authenticated tenant-scoped request and tested RLS. |
| M2 | Organization — Hospitals, Users & Professionals | Tenant can configure its operational structure. |
| M3 | Patient Identity — Global Identity & Local Patients | New, matched and ambiguous identity flows verified. |
| M4 | Emergency Registration — Care Episodes | Patient arrival creates one valid local episode. |
| M5 | Triage — Protocols, Assessment & Reassessment | Authorized triage workflow with immutable history. |
| M6 | Queue — Configuration, Priority & Execution | Concurrency-safe queue workflow. |
| M7 | Consultation — Rooms & Episode Completion | End-to-end emergency episode can be completed. |
| M8 | Displays — Realtime Public Calling & Recovery | Displays update and recover after disconnection. |
| M9 | Scheduling — Appointments & Availability | Conflict-safe appointment workflow. |
| M10 | Production Readiness — Reports, Observability, Cloud & Release | Security, load, backup and operational acceptance. |

Epic-to-milestone mapping, demos and task counts are in `docs/roadmap.md`. There are **17 epics (E01–E17)** and **132 tasks**. Only `E01-T01` is `done`; `E01-T02` is the next ready task once the coding gate opens.

## Manager decisions vs developer decisions

- **Manager-owned (13, in `docs/business-decisions.md`):** BD-01 identity matching and visibility; BD-02 legal basis/consent; BD-03 merge/unmerge governance; BD-04 triage standard, protocol ownership and external triage; BD-05 queue prioritization and reassessment; BD-06 patient self-service booking (default **No**, off); BD-07 appointment confirmation/cancellation; BD-08 clinical notes (default **No**, off); BD-09 notification channels (default **internal only**; external `EXTERNAL_NOTIFICATIONS_ENABLED=false`); BD-10 public display ticket format/privacy; BD-11 scale, availability, RPO/RTO targets; BD-12 AWS region/residency (default `sa-east-1`, Law 25,326 review); BD-13 retention schedule, disposal approvals and data-subject rights (default `RETENTION_DISPOSAL_ENABLED=false`).
- **Developer-owned (30, in `docs/ADR/`):** architecture, stack, database/RLS, outbox, deployment, crypto, idempotency, event governance, search, observability and other technical choices recorded with alternatives and consequences.

Priority decisions to confirm before their gates: **BD-06** portal stays out; **BD-04** external triage semantics; **BD-08** notes stay off; **BD-02** legal basis must be recorded before any real patient data (M3 real-data gate); **BD-12** `sa-east-1`/Law 25,326 review before any real AWS apply (M10); **BD-11** scale/RPO/RTO targets for M10 load/restore; **BD-13** retention disposal stays disabled until approved. Any newly discovered ambiguity is added to `docs/business-decisions.md` rather than guessed.

## SDD commands (Node.js >= 24, zero npm dependencies)

All commands run from the repository root in PowerShell or any shell:

```powershell
npm run sdd:validate                      # node scripts/validate-sdd.cjs
npm run sdd:build                         # node scripts/build-backlog.cjs
node scripts/build-backlog.cjs --check    # verify generated docs are fresh (CI gate)
npm run sdd:status                        # node scripts/update-task.cjs (summary + next ready task)
node scripts/update-task.cjs E01-T02      # inspect one task as JSON
node scripts/update-task.cjs E01-T02 in_progress
node scripts/update-task.cjs E01-T02 done "concrete evidence: test file, run summary, migration ID"
```

`update-task.cjs` refuses `done` without evidence or with unfinished `dependsOn`, sets `completedAt`, removes evidence/timestamps when reopening, regenerates the four docs, and fails if validation fails. `validate-sdd.cjs` enforces backlog shape, dependencies and cycles, FR bi-directional links, plan task listing, API/event/AC/E2E/NFR trace maps, permission tokens against `docs/domain/security-design.md`, ADR/BD presence, generated-doc freshness, JSON formatting and absence of deliberation prose in specs.

## Approving the coding gate

Reply to the developer with explicit approval to start implementation (for example: "SDD package approved; start E01-T02"). No file under `src/`, `apps/`, `packages/`, `prisma/`, `tests/`, `infra/` or `.github/workflows/` will be created before that approval. Production rollout later has a separate gate: GitHub Environment `production` required reviewers plus the manager's recorded authorization (E17-T09).

## Local environment (after approval)

Local development uses Docker Desktop + Docker Compose as decided in M0 (`docs/domain/deployment-design.md` §1). Docker Desktop is not required to review or validate this SDD package; start it when implementation begins:

```powershell
Start-Process "$Env:ProgramFiles\Docker\Docker\Docker Desktop.exe"
```

Planned host ports (avoiding collisions): PostgreSQL `5432`, Redis `6379`, Keycloak HTTP `8180` (management `8181`), MinIO S3 API `9000` (console `9003`), API `3001`, WebSocket `3002`, Worker metrics `3003`, Web `5173`, Display `5174`. CI/integration tests require real PostgreSQL 17 with `app_runtime` for RLS (never mocks), managed by the task harness once E01-T04/T06 exist.
