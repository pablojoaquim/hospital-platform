# Hospital Management & Patient Flow Platform — Implementation Plan

**Source:** `Hospital_Platform_TDD_v0.2.md` (HMP-TDD-001, v0.2)  
**Related artifacts:** `product-backlog-epics-and-tasks.md` (epics/tasks), `user-stories.md` (stories/AC), `product-backlog.csv` (importable backlog)  
**Plan type:** Baseline delivery and execution plan. Dates and durations are **indicative planning estimates**, not contractual commitments; the TDD defines scope and target architecture but leaves scale, staffing, and SLAs open (§15, §21).

---

## 1. Delivery strategy and guiding principles

1. **Security and tenancy before clinical features.** No tenant-scoped clinical table ships without composite FKs, RLS (`FORCE`), `app.tenant_id` transaction context, server-side permission checks, and real-DB isolation tests.
2. **Vertical slices over horizontal big-bang.** Follow TDD §23: validate the domain model and tenant security foundation first, then build the slice **tenant setup → patient identity → local patient → emergency episode → triage → queue → call → display**.
3. **Modular monolith discipline.** One codebase, three process types (`api`, `websocket`, `worker`). Modules interact via exported application services, never by writing each other's tables. Keep ADR-001/ADR-013 boundaries clean so independent scaling works from day one.
4. **Human clinical authority.** The platform executes hospital-approved, versioned protocols and queue rules. It never autonomously diagnoses or generates triage (§2.2, §9.3).
5. **Authoritative database, recoverable events.** Critical writes are transactional and idempotent; domain state + outbox event commit together; WebSockets/Socket.IO and Redis carry notifications, not truth (§1.3, §9.5, §10).
6. **Appointments ≠ emergency queues.** Model and evolve them as separate domains sharing patient/episode foundations (§1.3, ADR-015).
7. **Privacy by construction.** No PHI in logs/metrics/traces/URLs/outbox payloads; public displays show only non-identifying ticket + room; global identity endpoints return minimum necessary data and are heavily audited.
8. **Contract-first delivery.** OpenAPI (generated/versioned), Zod schemas, explicit state machines, and event schema versions agreed before frontend/backend integration begins on each slice.

---

## 2. Planning assumptions

These assumptions must be validated with stakeholders before committing dates (US-007, E0):

| Dimension | Planning assumption |
|---|---|
| **Scope baseline** | MVP scope per TDD §2.1 (incl. appointment foundation, §19 Phase 9) and all 15 acceptance criteria in §22. Out-of-scope items in §2.2 remain excluded. |
| **Team composition (core integrated team)** | 1 Product Owner (0.5 dedicated + stakeholder support), 1 Tech Lead/Architect, 4 Backend Engineers, 3 Frontend Engineers, 2 QA/Automation Engineers, 1 DevOps/Platform Engineer (0.5–1 dedicated), 0.5 Security Engineer, part-time Clinical Domain Lead & Legal/Privacy Counsel. |
| **Cadence** | 2-week sprints; continuous integration to `main`; trunk-based development with short-lived branches; staging deployments each merge; production deployments on milestone gates. |
| **Environments** | `local` (Docker Compose), `ci/test` (ephemeral per pipeline or shared test env), `dev` (AWS), `staging` (AWS, production-like topology), `production` (AWS, restricted access). |
| **Calendar estimate (single integrated team)** | **~16 sprints (~32 weeks)** end-to-end including hardening and production readiness. With higher parallelism (separate Scheduling squad in Sprints 9–13), MVP feature completion compresses by ~3–4 weeks. |
| **Working assumptions on scale** | Initial sizing targets agreed at M0 (e.g., 5–10 pilot tenants, tens of concurrent staff per tenant, 2–20 displays per hospital); load tests validate assumed peaks rather than arbitrary numbers. |
| **Decision lead times** | Legal basis for global identity matching (Law 25,326 review) and triage/queue rule approval can take longer than engineering spikes — they are placed on the critical path starting in Sprint 0. |

---

## 3. Phased schedule and milestones (aligned to TDD §19)

### Overview

| Plan Phase | TDD §19 Phase | Sprints (2 wks) | Duration | Milestone / Exit Gate | Primary Epics & User Stories |
|---|---|---|---|---|---|
| **P0 — Mobilization & Decisions** | Pre-Phase 1 (design artifacts §23) | Sprints 0–1 | 4 weeks | **M0 — Architecture & Policy Baseline Ready** | E0 (US-001 – US-010), start E1, E16 spike |
| **P1 — Secure Platform Foundation** | 1. Foundation | Sprints 2–3 | 4 weeks | **M1 — Authenticated Tenant-Scoped Request + Tested RLS** | E1, E2, E3 (core), E16 (CI/CD, dev env) — US-011 – US-030 |
| **P2 — Organization & Tenant Admin** | 2. Organization | Sprint 4 | 2 weeks | **M2 — Tenant Configures Org Structure & Users** | E4, E3 (UI/RBAC), E14 (audit base), E15 (admin shell) — US-031 – US-034 |
| **P3 — Patient Identity & Local Records** | 3. Patient identity | Sprints 5–6 | 4 weeks | **M3 — New, Matched, Ambiguous Identity Flows Verified** | E5, E6, E15 (reception registration) — US-035 – US-046 |
| **P4 — Emergency Registration & Episodes** | 4. Emergency registration | Sprint 7 | 2 weeks | **M4 — Arrival Creates One Valid Local Episode** | E8, E15 (emergency arrival) — US-054 – US-058 |
| **P5 — Clinical Triage** | 5. Triage | Sprint 8 | 2 weeks | **M5 — Authorized Triage with Immutable History** | E9, E15 (triage workspace) — US-059 – US-064 |
| **P6 — Queue Management** | 6. Queue | Sprints 9–10 | 4 weeks | **M6 — Concurrency-Safe Priority Queue Workflow** | E10, E15 (queue ops UI) — US-065 – US-072, US-103 |
| **P7 — Consultations & Rooms** | 7. Consultation | Sprint 11 | 2 weeks | **M7 — End-to-End Emergency Episode Completed** | E11, E15 (consultation UI) — US-073 – US-075 |
| **P8 — Real-Time Displays & Resilience** | 8. Displays | Sprints 12–13 | 4 weeks | **M8 — Displays Update and Recover After Disconnection** | E12, E13 (worker base), E15 (display app) — US-076 – US-082 |
| **P9 — Appointment Scheduling** | 9. Scheduling | Sprints 13–14 (parallel track possible) | 3–4 weeks | **M9 — Conflict-Safe Appointment Workflow** | E7, E15 (scheduling UI) — US-047 – US-053 |
| **P10 — Production Readiness & Pilot Launch** | 10. Production readiness | Sprints 14–16 | 4–6 weeks | **M10 — Production Accepted & Pilot Live** | E14 (reports), E16 (AWS prod, backup, legal), E17 (security/load/restore/E2E) — US-083 – US-089, US-094 – US-107 |

> **Total elapsed time:** ~32–34 weeks if P9 runs strictly serially; **~30–32 weeks** if P9 starts in parallel with P7/P8 using dedicated frontend/backend capacity. Internal outbox, audit, and worker plumbing are built incrementally inside earlier slices (not deferred to P8/P10); P8 finishes display device auth/kiosk UI/Redis fan-out/reconnect polish, and P10 completes reports/alerts/hardening.

### Timeline diagram

```mermaid
gantt
    title Implementation Roadmap (2-week sprints, indicative)
    dateFormat  X
    axisFormat  S%s

    section Foundation
    P0 Decisions & Design Specs        :p0, 0, 2
    P1 Secure Foundation & RLS         :p1, after p0, 2
    P2 Organization & Tenant Admin     :p2, after p1, 1

    section Clinical Vertical Slice
    P3 Global Identity & Local Patient :p3, after p2, 2
    P4 Emergency & Care Episodes       :p4, after p3, 1
    P5 Triage Assessments              :p5, after p4, 1
    P6 Queues & Atomic Call-Next       :p6, after p5, 2
    P7 Consultations & Rooms           :p7, after p6, 1
    P8 Displays & Realtime Resilience  :p8, after p7, 2

    section Parallelizable / Readiness
    P9 Scheduling & Appointments       :p9, after p6, 2
    P10 Reports, Security, Load, Pilot :crit, p10, after p8, 3
```

*(Gantt axis uses sprint indices starting at S0 = week 0.)*

### Milestone exit criteria and verification gates

| Gate | Must be true to exit (exit criteria tied to TDD §19 and §22) | Evidence required |
|---|---|---|
| **M0** | Blocking product/legal/technical decisions (US-001 – US-007) resolved or explicitly time-boxed with safe default/feature flag. DB Design Spec, State Machine Spec, OpenAPI skeleton, Security Design approved. | Signed ADRs/policy docs; reviewed DB/RLS spec; threat model v1; approved scale assumptions. |
| **M1** | TDD Phase 1 exit: authenticated tenant-scoped request with tested RLS. CI/CD deploys API/WS/worker to `dev`. | RLS tests under app DB role; cross-tenant API test returning 404; OIDC login; transaction-local `set_config` proof across pooled connections. |
| **M2** | TDD Phase 2 exit: tenant configures hospitals, sites, sectors, rooms, professionals. Users invited/assigned roles. Second tenant provisioned. | Admin UI demo; composite FK tests; role permission tests; audit entries for config changes. |
| **M3** | TDD Phase 3 exit + AC-03/04/05: new, matched, and ambiguous identity flows verified; local `TenantPatient` records isolated. | E2E patient registration; audit entries with no plaintext national ID; cross-tenant patient search returns nothing. |
| **M4** | TDD Phase 4 exit + AC-06: patient arrival creates one valid local episode, idempotently, with transaction/outbox/audit. | Idempotency retry test (parallel + post-timeout); episode state machine unit/integration tests. |
| **M5** | TDD Phase 5 exit + AC-07: authorized triage workflow with immutable, versioned history and reassessment/amendments. | Triage permissions tests (`triage.assess` vs `triage.amend`); append-only DB/API tests; reassessment → queue rule hook verified. |
| **M6** | TDD Phase 6 exit + AC-08/09/10: concurrency-safe `call-next`, recall, no-response, arrival, transfer with auditable history. | 50-way parallel `call-next` load test with zero duplicate reservations; priority ordering verification; `queue_calls` history test. |
| **M7** | TDD Phase 7 exit + AC-11: professional starts/completes consultation; room assignment/release time-bounded; full emergency episode closes. | End-to-end slice demo (reception → triage → queue → call → arrival → consult → close); state/room conflict tests. |
| **M8** | TDD Phase 8 exit + AC-12/13: display enrolls/authenticates, loads snapshot, receives calls/recalls, reconnects and reconciles; outbox retries recover; display shows no PHI. | Network-partition/fault-injection test; Redis-down recovery test; display payload PHI contract test; device revoke test. |
| **M9** | TDD Phase 9 exit: conflict-safe appointment availability, booking, cancel, reschedule, check-in with idempotency and DST/timezone handling. | Concurrent slot booking test; `Idempotency-Key` test; DST/exception test; check-in domain separation verification (ADR-015). |
| **M10** | TDD Phase 10 exit + all AC-01 – AC-15: reports, monitoring, security assessment, load targets, backup/restore drill, legal/privacy sign-off complete. | Signed release checklist; pen-test high/critical findings closed; PITR restore evidence; cross-tenant test matrix green across all layers. |

---

## 4. Sprint-by-sprint work breakdown

### Phase 0 — Mobilization & Decisions (Sprints 0–1 / weeks 1–4)
**Objective:** Lock scope/policy and build repo/CI skeleton so Sprint 2 starts clean.

- **Product / Legal / Clinical (parallel from Day 1):**
  - Run legal/privacy workshop on global identity matching (Law 25,326, cross-border, minimum necessary fields) → US-001.
  - Run clinical governance workshops on triage protocol, queue priority, reassessment, recall/no-response → US-003.
  - Decide MVP scope of patient portal, clinical notes, notification channels, ticket format → US-004, US-005.
- **Architecture / Backend:**
  - Produce Database Design Specification (US-008), Domain State Machines (US-009), OpenAPI skeleton + error/idempotency conventions (US-010).
  - Prototype Prisma interactive transactions + `SET LOCAL app.tenant_id` / `set_config(..., true)` with chosen pooler mode (US-006). Deliverable: working code sample + ADR proving connection-pool isolation.
- **DevOps / Full-stack:**
  - Bootstrap monorepo, TypeScript strict, lint, Vitest, Fastify hello-world with OpenAPI + Zod, Prisma initial migration, Docker Compose (Postgres, Redis) (E1).
  - Stand up AWS `dev` and `staging` skeleton via IaC: VPC, ECS Fargate cluster, RDS PostgreSQL (private, KMS), ElastiCache, ECR, ALB, Secrets Manager (start E16-T1/T2).
  - CI pipeline v1: lint → typecheck → unit tests → build → migration apply check (E1-T9).

**Sprint review deliverable:** deployable empty skeleton + reviewed DB/state machine specs + signed or scheduled policy approvals.

### Phase 1 — Secure Platform Foundation (Sprints 2–3 / weeks 5–8)
**Objective:** Authenticated users with tenant context, RLS active everywhere, CI/CD deploying all 3 processes.

- **Sprint 2:**
  - Integrate OIDC (provider from US-006): login/callback/logout/session, `users` table, `identity_provider_subject` mapping (US-025, E3-T1/T2).
  - Implement `tenants` and `user_tenant_memberships` (E4-T1 partial, E3-T3) and tenant resolution middleware (US-019).
  - Implement Prisma tenant-context transaction wrapper + runtime non-owner DB role + RLS helper/migration template (US-017, E2-T1 – E2-T5).
  - Create DB bootstrap for separate roles: `migration_owner` (runs DDL, owns tables) vs `app_runtime` (RLS-enforced, no BYPASSRLS) — crucial detail for local Docker and RDS alike.
- **Sprint 3:**
  - Implement roles/permissions/role_permissions/user_roles + permission guard + catalog (US-026 – US-028).
  - Tenant-scoped cache key utility, S3 key-prefix policy, WebSocket room naming + auth skeleton (US-020).
  - Platform vs tenant role separation; explicit platform admin guard (US-021).
  - Structured logging + correlation IDs + PHI redaction filter (US-013); error envelope + requestId (US-012).
  - CI/CD deploys `api`, `websocket`, `worker` images to ECS Fargate in `dev` and `staging` with rolling health checks (US-011, US-016).
  - **Security gate:** automated cross-tenant RLS test suite runs on every PR against real Postgres with `app_runtime` role (US-102 started).

**Gate M1 check:** demonstrate Tenant A user requesting Tenant B resource gets 404 via API and 0 rows via direct SQL under `app_runtime`.

### Phase 2 — Organization & Tenant Administration (Sprint 4 / weeks 9–10)
**Objective:** A provisioned tenant can configure its org and users.

- Platform-admin tenant lifecycle (create/suspend/activate) + tenant onboarding seed script (US-031, US-024).
- Full org CRUD APIs + composite FKs + RLS for `hospitals`, `sites`, `sectors`, `rooms` (US-033).
- Professionals, specialties, and professional_assignments APIs (`E4-T11`: `/professionals`, `/professionals/{id}`, `/specialties`, `/professional-assignments` per §6.7 and §8.6) with `valid_from`/`valid_to` validity windows and sector relationships.
- User invite/role assignment APIs and UI, org management UI, app shell with persistent tenant/hospital/sector indicator (US-034, US-090 partial).
- Audit service v1 (`audit_logs` insert helper + actor/tenant/outcome/correlation metadata) (US-085 started).

**Gate M2 check:** onboard two separate demo tenants with disjoint structures and users via UI; run cross-tenant read tests.

### Phase 3 — Global Identity & Local Patient Records (Sprints 5–6 / weeks 11–14)
**Objective:** Reception can safely find/create global identity and register a local patient.

- **Sprint 5 (Global identity service):**
  - `global_patients`, `patient_identifiers` with KMS/envelope encryption + HMAC lookup token + `patient_identity_audit` (US-035, US-037, US-038).
  - Match API returning minimal policy-approved fields + rate limiting + ambiguous outcome + reconciliation case creation (US-035, US-036, US-039).
  - Security tests: enumeration rate-limit tests, cross-tenant disclosure contract tests, unauthorized `patient.identity.match` checks.
- **Sprint 6 (Local patient records + UI):**
  - `tenant_patients` + `patient_contacts` with uniqueness and composite FKs; local MRN generator (US-041, US-044).
  - `POST /patients` orchestration + `Idempotency-Key` + recovery/resume path when global exists but local failed (US-041, US-042).
  - Local patient search/detail/episodes/appointments endpoints (`/patients` family) (US-043).
  - Reception registration UI: local search → global match → confirm new/existing → ambiguous handoff → local registration success (US-045).
  - Feature flag: `global_identity_matching` can be disabled per environment/tenant if legal sign-off is pending (fallback: local-only registration mode explicitly approved by legal, never silently cross-matching). *Document policy behavior in US-001.*

**Gate M3 check:** TDD §17.3 scenarios 4–7 and 18 automated in E2E.

### Phase 4 — Emergency Registration & Care Episodes (Sprint 7 / weeks 15–16)
**Objective:** Emergency arrival reliably opens and tracks a local care episode.

- `care_episodes` schema + `episode_number` generator + RLS + composite FKs (US-054, US-058).
- Episode domain state machine (`REGISTERED` … `DISCHARGED`, `CANCELLED`) with transition table, guards, audit, and domain events via outbox (US-055).
- `POST /emergency/registrations` idempotent transactional endpoint creating local patient/episode/audit/outbox; optional open-episode duplicate guard (US-057).
- `/care-episodes` search/detail + `/close`, `/refer`, `/observation` actions (US-055, US-056).
- Reception emergency arrival UI (integrated with local patient lookup to reuse existing `TenantPatient`) and episode board basics.

**Gate M4 check:** TDD §17.3 scenario 8 + duplicate/idempotency tests.

### Phase 5 — Clinical Triage (Sprint 8 / weeks 17–18)
**Objective:** Authorized clinicians perform versioned, append-only triage and reassessments.

- `triage_protocols` (versioned, effective window, status) and controlled config admin (US-003 dependent, E9-T1).
- `triage_assessments` append-only table + `supersedes_assessment_id` + `triage.amend` amendment flow (US-060 – US-062).
- `/triage/pending`, create/list assessments, `/triage-assessments/{id}/amendments`, `/triage-protocols` (US-059 – US-063).
- Queue eligibility evaluation hook (rule interface + versioned rules table/config; concrete queue writes enabled in P6) (US-064).
- Triage workspace UI: pending list, assessment form, history timeline, reassessment and amendment modal.
- Privacy check: triage `notes` access restricted by role and excluded from outbox payload (US-063).

**Gate M5 check:** TDD §17.3 scenario 9 + immutability/permission tests.

### Phase 6 — Queue Management (Sprints 9–10 / weeks 19–22)
**Objective:** Priority-based queues with provably safe `call-next` and full operational actions.

- **Sprint 9:**
  - `queues`, `queue_entries`, `queue_calls` tables + composite FKs + partial unique index for active episode participation per queue + active queue indexes (§7.1) (US-065, US-066).
  - Priority snapshot & rule versioning; ticket number generator (non-identifying, collision-safe) (US-066).
  - Queue CRUD/config APIs + queue admin UI + state machine for `QueueEntry` (`WAITING`, `CALLED`, `RECALLED`, `ARRIVED`, `IN_SERVICE`, `COMPLETED`, `NO_RESPONSE`, `TRANSFERRED`, `CANCELLED` — finalized in US-009).
- **Sprint 10:**
  - Atomic `call-next` transaction with deterministic ordering + row locking (`FOR UPDATE SKIP LOCKED` pattern validated against ordering rules) and `queue_calls` insert + `PatientCalled` outbox insert (US-067).
  - Recall (new `queue_calls` row, `call_number` increment, no overwrite), arrived, no-response (policy-driven state), transfer (source `TRANSFERRED` + target new entry in same transaction), complete (US-068 – US-072).
  - Professional queue UI (queue list, call-next, recall, arrived, no-response, transfer, complete).
  - Concurrency harness: 50 parallel `call-next` clients, mixed recall/transfer races, priority invariant assertions (US-103). Emit domain events to outbox (real WS fan-out completed in P8; integrate once WS ready).
  - API event contract tests for `PatientCalled` display payload minimization (US-081).

**Gate M6 check:** TDD §17.3 scenarios 10, 11, 13 (partial) + concurrency test suite in CI/nightly load pipeline.

### Phase 7 — Consultations & Room Assignments (Sprint 11 / weeks 23–24)
**Objective:** Complete end-to-end emergency care episode through consultation and discharge/closure.

- `consultations` and `room_assignments` tables + RLS + composite FKs (US-073 – US-075).
- Consultation APIs (`POST /consultations`, `/start`, `/complete`, `/room-assignments`, `/room-assignments/{assignmentId}/release`) with permission and room availability checks (§8.11, §8.6 `/rooms/{id}/availability`).
- Professional workspace integration: arrival → consultation create/start → room assign/release → complete → episode close/discharge path (US-073, US-074, US-091).
- `ConsultationStarted`, `ConsultationCompleted`, `RoomStatusChanged` events in outbox.
- End-to-end slice demo & UAT script covering full emergency lifecycle (AC-06 → AC-11) and queue re-entry/transfer (§17.3 scenario 13).

**Gate M7 check:** TDD §17.3 scenarios 12, 13, 14 pass.

### Phase 8 — Real-Time Displays & Resilience (Sprints 12–13 / weeks 25–28)
**Objective:** Reliable transactional outbox delivery over Redis/Socket.IO to private, reconnect-safe sector displays.

- **Note:** outbox table and in-transaction outbox writes already exist from P4 onward. In P8 we harden multi-worker polling/claiming, retries/backoff, failed-event inspection tooling (US-076, US-077), and complete Redis pub/sub + Socket.IO adapter fan-out across multiple WS replicas (US-078).
- Socket.IO handshake auth for users and devices, per-tenant/sector room subscription authz, cross-tenant subscription abuse tests (US-078, E17-T7).
- `display_devices` table, enrollment/registration flow, credential hashing/rotation/revoke, heartbeat, immediate socket disconnect on revoke (US-079, US-030).
- Authoritative display snapshot endpoint (`/display-devices/{id}/snapshot`) and heartbeat (`/heartbeat`), revoke (`/revoke`) (§8.12).
- Dedicated kiosk app (`apps/display` or isolated entrypoint): enrollment pairing screen, snapshot fetch → subscribe → apply updates, reconnect backoff + mandatory fresh snapshot before applying events, high-contrast typography, connection status indicator (US-080, US-081, US-093).
- Chaos/recovery tests:
  - Kill worker after DB commit before Redis publish → event published on restart.
  - Stop Redis 60s → DB calls still commit → restore Redis → outbox drains.
  - Disconnect display → make calls/recalls/transfers → reconnect → display equals snapshot (AC-12).
  - Compromise device credential → revoke → HTTP & WS immediately denied (runbook verified).

**Gate M8 check:** TDD §17.3 scenario 16 + AC-12 and AC-13 evidence.

### Phase 9 — Appointment Scheduling (parallel track Sprints 9–12, or Sprints 13–14 / weeks 23–28)
**Objective:** Conflict-safe appointment scheduling foundation (§2.1, TDD Phase 9).

- `schedules`, `schedule_exceptions` and availability service with timezone/DST logic (US-047, US-048).
- `appointments` model/state machine and conflict enforcement using PostgreSQL exclusion constraint (`tstzrange` + GiST on professional/room per exclusivity policy, or serializable transaction / row locks — selected in US-004) (US-049).
- Appointment endpoints (`/appointments/availability`, `POST /appointments`, `GET /appointments`, `GET /appointments/{id}`, `/cancel`, `/reschedule`, `/check-in`) with `Idempotency-Key` (§8.7) (US-049 – US-052).
- Staff scheduling UI in reception workspace (calendar/agenda view, availability search, booking/cancel/reschedule/check-in).
- Appointment check-in linkage policy: creates/links appropriate care workflow (e.g., `SCHEDULED` care episode or sector arrival queue entry per config) while preserving appointment-vs-emergency domain separation (ADR-015).
- Outbox events `AppointmentBooked` and `AppointmentCancelled` + concurrency/DST tests (E7-T10, US-104).
- Patient self-service portal **not** built (Post-MVP, US-053) unless explicitly approved via change control.

**Gate M9 check:** TDD §17.3 scenario 15 + concurrency/DST/idempotency tests.

### Phase 10 — Reporting, Hardening & Production Readiness (Sprints 14–16 / weeks 29–34)
**Objective:** Complete reporting/notifications foundation, production AWS baseline, security/load/backup verification, pilot launch.

- **Reports & notifications:**
  - `/reports/queue-performance`, `/reports/waiting-times`, `/reports/appointments`, `/reports/emergency-activity`, `/reports/triage-activity` with tenant/role enforcement and indexes/aggregation queries validated against production-like volume (US-086, US-087).
  - `notifications` table & idempotent worker dispatch foundation (internal/email per US-005 decision) (US-083, US-084).
- **Security & compliance:**
  - Full threat model review against §13.5; execute cross-tenant security acceptance matrix (US-102) covering API, DB, cache, S3, reports, WebSockets.
  - External/third-party penetration test or intensive internal security assessment; remediate and retest critical/high findings (US-107).
  - Finalize Argentina legal/privacy assessment & retention/legal-hold schedules (US-099, E16-T10); document retention jobs with legal-hold protection and no blanket cascades (§7.3).
- **AWS production & resilience:**
  - Production Terraform: multi-AZ RDS PostgreSQL, Multi-AZ ElastiCache (if Redis enabled/required), ECS Fargate service autoscaling per process type (CPU/memory + custom backlog metric for worker, connection count for WS), ALB stickiness/offloading considerations for Socket.IO (preferred: socket.io Redis adapter + no sticky-session dependence where possible, or sticky sessions explicitly configured — ADR decision), WAF rules/rate limiting, S3 Block Public Access, KMS key policies.
  - Enable RDS automated backups + PITR and KMS encryption; execute full restore into isolated VPC and verify application health + RPO/RTO (US-097).
  - Observability: CloudWatch dashboards, SNS/alerts (PagerDuty/Opsgenie integration per ops choice), runbooks for all §16 scenarios; verify zero PHI in logs/metrics (US-088, US-089).
- **Load & E2E:**
  - Production-like dataset (synthetic, scaled by factor of expected pilot volume) and k6/Artillery load tests for NFR-001 (p95 < 500 ms normal ops), `call-next` contention, display broadcast fan-out, outbox throughput, and NFR-002 (display delivery within 2s normal target).
  - Full Playwright E2E suite passing (all 18 TDD §17.3 scenarios) in staging; all 15 MVP acceptance criteria (§22) scripted and witnessed.
- **Pilot rollout & hypercare (see §7).**

**Gate M10 check:** Go/No-Go review signed by Product, Tech Lead, Security/Compliance, Clinical Governance, and Operations.

---

## 5. Technical implementation architecture and guardrails

### 5.1 Repository and module architecture

- **Monorepo layout** (per TDD §18, refined):
  - `apps/web` — staff & admin React/Vite app; `apps/display` — kiosk display app; `apps/api` — thin composition root delegating to `src/processes/*`.
  - `src/modules/<module>` — each module exposes `index.ts` (public application service interface, DTOs, domain events) and keeps `domain/`, `application/`, `infrastructure/` (Prisma repositories, SQL queries) internal.
  - `src/infrastructure/database` — Prisma client factory, `withTenantTransaction(tenantContext, fn)` wrapper, RLS-aware SQL helpers, transaction manager.
  - `src/infrastructure/messaging` — outbox writer, outbox relay, Redis publisher/subscriber, event schema registry (Zod schemas per `event_type` + `event_version`).
  - `src/processes/{api,websocket,worker}` — independent composition roots sharing modules.
- **CI module boundary check:** use dependency-cruiser / eslint boundaries (or custom script) preventing imports from `src/modules/*/infrastructure` or another module's private folders.

### 5.2 PostgreSQL RLS + Prisma integration (critical implementation pattern)

1. **Roles:**
   - `migration_role` owns schema/tables and runs migrations (never used by app runtime).
   - `app_runtime` has `NOINHERIT`, no `BYPASSRLS`, not owner of tables; has `SELECT/INSERT/UPDATE/DELETE` grants only as needed.
   - Separate restricted `platform_admin` DB path only if unavoidable for cross-tenant maintenance, heavily audited and off the request hot path.
2. **Transaction wrapper:**
   ```sql
   -- executed inside Prisma $transaction(async (tx) => { ... })
   SELECT set_config('app.tenant_id', $1::text, true);  -- is_local = true
   ```
   - Every tenant-scoped repository method receives `tx` (transaction client) and `TenantContext`; repositories must not call the global `prisma` client when `tx` is provided (prevent accidental queries outside RLS context or outside atomicity).
   - Use `current_setting('app.tenant_id', true)` in policies; handle null/empty setting safely (policy evaluates false or blocks cross-tenant rather than erroring inconsistently; test missing-context behavior explicitly).
3. **Platform-wide/global tables (`global_patients`, `patient_identifiers`, `tenants`, `users`):**
   - Not governed by ordinary tenant RLS alone; accessed only through dedicated services with explicit privilege checks and narrow projections, plus audit on global identity access (§5.5). `patient_identity_audit` writes restricted to service path.
4. **CI enforcement:**
   - Migration linter/check script queries `pg_tables` joined with `pg_policies` to fail PRs that add tenant-scoped tables without `ENABLE`/`FORCE` RLS and both `USING` and `WITH CHECK` policies.

### 5.3 Concurrency, transactions, and idempotency

- **Queue `call-next`:** within `withTenantTransaction`, lock candidate rows in deterministic priority order using `FOR UPDATE SKIP LOCKED LIMIT 1` (and verify priority ordering holds under contention with tests); re-check status in `WHERE` or after lock; insert `queue_calls` with `call_number` computed safely (e.g., `COALESCE(MAX(call_number),0)+1` under the locked entry or unique constraint retry); insert outbox in same transaction. Add `SELECT ... FOR UPDATE` on the queue/entry appropriately to avoid lock-order inversions between `call-next`, `recall`, and `transfer`. Keep transactions short — no network calls (Redis/WS/external) inside DB transactions.
- **Idempotency:** `idempotency_keys` table (`tenant_id`, `actor_id` optional, `command_type`, `key`, `request_hash`, `response_status`, `response_body` sanitized or resource ref, `created_at`, `expires_at`, unique `(tenant_id, command_type, key)`). Stored outcome or resource reference returned on replay with identical `request_hash`; mismatched hash → `409 IDEMPOTENCY_CONFLICT`.
- **Appointments:** prefer PostgreSQL range exclusion constraint for time-overlap on exclusive resource (`professional_id` and/or `room_id` using `btree_gist`) where policy dictates exclusive booking; otherwise transactional reservation with row/advisory locks. Verify Prisma migration escape to raw SQL for extension + `tstzrange` constraints.

### 5.4 Event and realtime architecture

- **Outbox writer:** domain services emit typed domain events to `OutboxPublisher` inside the active transaction; payload built from explicit allowlisted fields per event schema (never `JSON.stringify(entity)`).
- **Outbox relay (worker):** poll with `FOR UPDATE SKIP LOCKED` batch claiming (short claim transaction marking lease/`next_attempt_at`, then publish outside DB transaction, then mark `published_at` in separate short update — handle crash-after-publish-before-mark via consumer idempotency). Document at-least-once explicitly.
- **Socket.IO scaling:** multiple WS tasks behind ALB use `@socket.io/redis-adapter` (or Redis pub/sub bridge to local rooms) so events reach sockets connected to any WS task. Display subscriptions always re-authorize against device/tenant/sector on connect and periodically re-validate revoked devices via pubsub control message.

### 5.5 Frontend engineering plan

- **Stack:** React + TypeScript + Vite, React Hook Form + Zod (as TDD proposal), TanStack Query (recommended default, confirm in E0-T12) for REST cache, Socket.IO client wrapped in a typed realtime store/hook with event-version handling.
- **API client generation:** generate typed client/hooks from OpenAPI (e.g., Orval/openapi-typescript) so backend contract drift fails frontend typecheck in CI.
- **Apps:** `apps/web` (staff + admin) and `apps/display` (kiosk). Platform admin lives behind separate route bundle/feature flag and explicit platform role guard.
- **Accessibility:** component primitives with focus management, keyboard shortcuts for call-next/recall (with confirmation rules), WCAG AA contrast baseline, non-color status badges.

---

## 6. DevOps, environments, and release management plan

### 6.1 Environment topology and purpose

| Environment | Purpose | Data policy | Infra sizing approach | Deploy trigger |
|---|---|---|---|---|
| **Local** | Developer inner loop + Docker Compose | Synthetic seed only | Docker Postgres (with custom DB roles) + Redis | Manual |
| **CI / Test** | Unit/integration/RLS/E2E on every PR | Ephemeral synthetic fixtures | Ephemeral Postgres/Redis containers or per-run schemas/DBs | Every push/PR |
| **Dev (AWS)** | Integration, early demos | Synthetic only | Single-AZ dev sizing, low-cost instances | Merge to `main` |
| **Staging (AWS)** | Pre-prod verification, load tests, UAT, restore drills | Synthetic or formally de-identified only | Production-like topology (smaller instance sizes acceptable, Multi-AZ tested) | Release candidate tag |
| **Production (AWS)** | Live tenants | Real patient data, encrypted, strict RBAC + audit | Multi-AZ RDS, HA ElastiCache (if required), autoscaling ECS services across ≥2 AZs, WAF, backups | Approved release after M-gate & change ticket |

### 6.2 Database migration policy

1. **Expand / Contract:** additive changes (new tables, nullable columns, new indexes via `CONCURRENTLY` outside blocking transactions where required) deploy *before* new code rollout; destructive column drops/renames split into 2-step releases.
2. **Prisma + SQL migrations:** use Prisma Migrate for standard DDL and raw SQL migrations for RLS policies, composite FKs not expressible natively in Prisma, partial unique indexes, `btree_gist` exclusion constraints, and triggers (e.g., append-only guard triggers on `triage_assessments` and `audit_logs` to reject `UPDATE`/`DELETE` at DB level for `app_runtime`).
   - *Strong recommendation:* enforce append-only on `triage_assessments` and `audit_logs` by **revoking UPDATE/DELETE grants from `app_runtime`** (and adding deny-by-default RLS write checks) rather than relying only on application discipline.
3. **Backfill strategy:** batched backfills run as worker jobs or controlled scripts with throttling, never in blocking DDL migrations on large tables.

### 6.3 Feature flags and tenant configuration

- Flags evaluated server-side and exposed to frontend via authenticated bootstrap/config endpoint (never client-trusted for security).
- Suggested rollout flags:
  - `scheduling.enabled` (per tenant)
  - `patient_portal.enabled` (default off; Post-MVP)
  - `global_identity_matching.enabled` (per environment/tenant, gated on legal/policy approval)
  - `notifications.email.enabled` / `notifications.sms.enabled` (per tenant/channel)
  - `displays.realtime.enabled` (emergency fallback to polling snapshot if WS outage persists)
- Flags decouple deployment from activation and support safe rollback without redeploying.

---

## 7. Release, rollout, and pilot plan

1. **Internal Alpha (end of M6 / ~week 22):**
   - Internal staff demo on `dev`/`staging` with synthetic data covering reception → triage → queue → call → consultation.
   - Purpose: validate UX with receptionists, triage nurses, and clinicians early (do not wait until M10 to get clinical feedback — run usability walkthroughs at M3, M5, and M6).
2. **Closed Pilot / Design Partner Validation (end of M8 and M9):**
   - Onboard 1 design-partner hospital/tenant (non-production sandbox or isolated staging environment first) to validate queue rules, ticket format, and display hardware placement/network behavior.
   - Hardware/ops check for real kiosk screens: network reachability, TLS certificates, browser kiosk mode auto-start, power/reboot recovery, screen orientation, audio if enabled.
3. **Production Rollout Waves (after M10 Go/No-Go):**
   - **Wave 1:** Pilot tenant 1 (limited sectors first, e.g., one Emergency department + specific rooms), live hypercare support, daily operational review.
   - **Wave 2:** Additional sectors of pilot tenant / second hospital under same tenant; verify multi-hospital/site config and reporting.
   - **Wave 3:** Second independent tenant onboarded on shared production (formally demonstrates AC-14 in production).
4. **Rollback strategy:**
   - Application rollback: redeploy previous immutable container image tag (CI keeps N-1 image); guaranteed safe by expand/contract migration policy.
   - Feature rollback: disable tenant/module feature flag (e.g., turn off new queue automation back to supervised manual queue mode without data loss).
   - Database rollback: forward-fix migrations preferred; PITR reserved for catastrophic data corruption (with documented business impact for cross-tenant point-in-time recovery in shared DB — consider per-tenant export/snapshot recovery considerations in runbooks).
   - Realtime degradation: if WS/Redis degrades, UI automatically falls back to polling snapshot endpoints at bounded intervals (e.g., 5–10s for staff UI) while public displays show reconnect status and refresh snapshots when reachable.

---

## 8. Risk management and mitigation plan

Mapped to TDD §21.3 plus delivery risks:

| Risk | Likelihood / Impact | Early indicator | Mitigation & owner |
|---|---|---|---|
| **Global identity legal basis or matching rules delayed** | High / High (blocks E5 & AC-03) | US-001 not signed by end of Sprint 1 | Start legal review in Sprint 0 (US-001); decouple via `patient-identity` interface and feature flag; implement local patient flow so work continues without enabling unapproved cross-tenant matching. *Owner: Product Owner + Legal/Compliance.* |
| **Cross-tenant data leakage (RLS or ORM bypass)** | Medium / Critical | Any query executed outside tenant transaction wrapper; new table missing policy | Separate `migration_role`/`app_runtime`; mandatory CI RLS linter; transaction-only repository API; cross-tenant tests per resource family before every milestone (US-017, US-102). *Owner: Tech Lead + Security Engineer.* |
| **Prisma connection pool leaks tenant context between requests** | Medium / Critical | RLS tests pass single-threaded but fail under concurrency | Transaction-local `set_config(..., true)` only inside explicit transactions; test with PgBouncer transaction pooling mode (or direct pool config) under high concurrency in Sprint 2 (US-006). *Owner: Backend Lead.* |
| **`call-next` race condition or priority inversion** | Medium / High (patient safety & AC-09) | Flaky concurrent tests; `SKIP LOCKED` skipping higher-priority locked rows causing lower priority served first without clear semantics | Deterministic ordering spec + concurrency load tests in Sprint 10 gate (US-067, US-103); document semantics of locked rows vs priority; use queue-head short lock or ordering key strategy if strict head-of-line guarantee is required. *Owner: Backend Lead + QA Lead.* |
| **Triage/queue clinical misconfiguration** | Medium / Critical | Clinical rules edited by non-clinical admins | Separate `clinical_config.manage` permission from general tenant admin; versioned configs with effective dates; immutable snapshots on `queue_entries`; audit trail; approval workflow for protocol updates (US-003, US-065). *Owner: Clinical Governance Lead + Product Owner.* |
| **Identity collision or wrong merge** | Medium / High (wrong-person risk) | Multiple matches auto-resolved without verification | Conservative match thresholds; ambiguous → manual review (US-036); never key on name+DOB; HMAC/encryption on identifiers; controlled merge with audit (US-040). *Owner: Product + Security.* |
| **Scope creep into full EHR or full scheduling suite** | High / High (delays MVP) | New requests for prescriptions, diagnoses codes, full notes, LIS/RIS, bed board | Enforce TDD §2.2 out-of-scope list; change-control board requiring effort impact on 32-week baseline; keep clinical notes decision explicit (US-004). *Owner: Product Owner.* |
| **Display shows stale/wrong patient data after network issues** | Medium / High (AC-12, privacy) | Clients applying buffered events before snapshot | Snapshot-authoritative client state machine (clear state on disconnect or gate events until fresh snapshot applied); version/event ID dedup; network-partition tests (US-080). *Owner: Frontend Lead + Backend Lead.* |
| **PHI leaked into logs, analytics, or event payloads** | Medium / High (regulatory breach) | Entity serialization directly into JSONB outbox or log lines | Explicit payload allowlists, PHI redaction middleware, automated log scanner in staging, `metrics` label allowlist, PR privacy checklist (US-089, US-063). *Owner: Security Engineer.* |
| **Database contention on hot queues / outbox backlog** | Medium / High | Rising lock wait time or oldest pending outbox age | Proper composite/partial indexes (§7.1), short transactions, batch claiming with `SKIP LOCKED`, outbox backlog alerts and runbook (US-077, US-088); load test in P10. *Owner: Backend Lead + DevOps.* |
| **Argentina regulatory / cross-border constraints block AWS region or architecture** | Medium / High | Residency requirement emerges late | Choose AWS region with US-007 early (Sprint 1); verify KMS/data residency and backup region implications; no cross-border replication assumed until legally cleared. *Owner: Legal/Compliance + DevOps Lead.* |

---

## 9. Workstream plans and responsibilities

| Workstream | Core ownership across phases | Key deliverables by gate |
|---|---|---|
| **Product & Clinical Governance** | Scope decisions (E0), policy docs (US-001 – US-005), acceptance sign-off, UAT coordination | M0 policies; M5 triage sign-off; M6 queue rule sign-off; M10 §22 UAT evidence |
| **Backend Engineering** | Modules, domain state machines, RLS transaction wrapper, RBAC, concurrency/idempotency, outbox/WS/worker, reports | M1 tenant wrapper; M3–M9 module services/APIs; P10 report indexes/perf tuning |
| **Frontend Engineering** | App shell, role workspaces (reception, triage, professional, admin), OpenAPI typed client, realtime state/reconnect, kiosk display app | M2 admin shell; M3 registration UI; M5 triage UI; M6–M7 queue/consult UI; M8 kiosk app; M9 scheduling UI |
| **DevOps / Platform Engineering** | Monorepo CI/CD, Terraform, ECS services, ALB/WAF, Secrets/KMS, backups/PITR, monitoring/alerts, runbooks | M1 dev/staging CI-CD; M7 staging HA config; M10 prod infra, alerts, restore drill |
| **QA / Automation & Security** | Test strategy, RLS/isolation matrix, concurrency harness, E2E Playwright, PHI telemetry checks, threat model, pen test | M1 RLS CI suite; M6 concurrency suite; M8 fault-injection suite; M10 full security/load/E2E sign-off |
| **Legal / Privacy / Compliance** | Law 25,326 & health data review, retention/legal-hold schedules, data-subject rights procedure, cross-border assessment | M0 matching legal basis; M8 retention/DSR procedure; M10 signed compliance assessment |

### RACI for critical cross-cutting concerns

| Concern | Responsible (R) | Accountable (A) | Consulted (C) | Informed (I) |
|---|---|---|---|---|
| RLS policy & DB role design | Backend Lead / DBA | Tech Lead | Security, DevOps | QA, Product |
| Identity matching policy & legal basis | Product Owner / Legal | Compliance Owner | Security, Clinical Lead, Reception rep | Backend, QA |
| Triage protocol & queue rules | Clinical Governance Lead | Hospital Clinical Authority | Product Owner, Triage Nurses | Backend, Frontend, QA |
| `call-next` concurrency correctness | Backend Engineers | Tech Lead | QA Lead | Product, Frontend |
| Display privacy format | Frontend/Backend Leads | Security / Privacy Officer | Clinical Lead, Reception rep | Product, QA |
| Production release Go/No-Go | Release Manager / Tech Lead | Product Owner & Ops Lead | Security, Legal, Clinical, QA | All stakeholders |

---

## 10. Definition of Ready (DoR) and Definition of Done (DoD)

### Definition of Ready (story can enter sprint)

- Linked to an epic (`E#`), TDD section, and (where applicable) MVP acceptance criterion (`AC-01` – `AC-15`).
- User story and Given/When/Then acceptance criteria clear, dependencies identified, blocking `[DECISION]` items resolved.
- Permission(s) from the permission catalog named; expected tenant/sector resource scope stated.
- Edge/error cases noted (duplicate/retry, cross-tenant ID, invalid state transition, no-response/empty result, unauthorized access).
- Estimated and sized (target stories ≤ 3–5 days of dev work; larger items split).

### Definition of Done (story complete)

1. **Code & architecture:** passes lint, strict TS typecheck, module boundary check; uses module application interfaces (no cross-module table writes).
2. **Tenant security:** tenant context passed explicitly; composite FKs/RLS added for any new tenant table; no trust of client `tenant_id`; cross-tenant 404/no-leak behavior verified.
3. **Authorization:** endpoint annotated with permission and enforced server-side; allow/deny tests added.
4. **State & transactions:** state transition validated in domain service (not blind status patch); multi-step writes in one tenant transaction; idempotency on retryable commands.
5. **Audit & events:** audit log written for sensitive/operational action (metadata free of unnecessary PHI); domain event + outbox insert in same transaction with minimal schema-validated payload.
6. **Tests:**
   - Unit tests for domain rules and state transitions.
   - Integration tests against real PostgreSQL (`app_runtime` role, RLS active) — mock-only not accepted for data-access/tenancy stories.
   - Frontend tests for key UI logic and error states; Playwright E2E added/updated for cross-screen flows.
7. **Contracts & docs:** OpenAPI updated/validated; event schema version documented; runbooks updated if operational behavior changes.
8. **Observability & privacy:** structured logs use correlation ID, no PHI in logs/metrics/URLs; metric labels bounded cardinality.
9. **UX:** loading, empty, error (with correlation ID), and confirmation states handled; keyboard/contrast basics verified.

---

## 11. Verification matrix: TDD acceptance criteria → test evidence at M10

| TDD AC | Verification method | Test suite / artifact |
|---|---|---|
| AC-01 Platform admin provisions tenant | Automated API + E2E test | `platform-tenant-provisioning.spec.ts` (E2E) |
| AC-02 Tenant admin configures structure/professionals/users/queues | Automated API + Playwright admin flow | `tenant-admin-configuration.spec.ts` |
| AC-03 Patient registered via new or existing global identity per policy | Integration + E2E (new, matched, ambiguous) | `identity-matching.integration.test.ts`, `patient-registration.spec.ts` |
| AC-04 Each tenant receives its own local record | DB constraint + API test with two tenants | `tenant-patients.integration.test.ts` |
| AC-05 Tenant cannot retrieve another tenant's records | Cross-tenant API & RLS tests (same/different UUIDs) | `cross-tenant-isolation.test.ts` (runs per resource family) |
| AC-06 Reception registers emergency arrival and creates episode | E2E + idempotency integration test | `emergency-registration.spec.ts` |
| AC-07 Authorized staff create/reassess triage assessments | E2E + permission + immutability tests | `triage-workflow.spec.ts`, `triage-immutability.test.ts` |
| AC-08 Eligible episodes assigned using approved rules | Rule-engine unit + integration tests | `queue-eligibility.test.ts` |
| AC-09 Concurrent call-next cannot reserve same entry | 50-way concurrency test | `call-next-concurrency.test.ts` |
| AC-10 Calls/recalls/arrivals/no-responses/transfers auditable | Audit + `queue_calls` history assertions | `queue-audit.integration.test.ts` |
| AC-11 Professional starts/completes consultation | E2E + state guard tests | `consultation-workflow.spec.ts` |
| AC-12 Display authenticates, snapshots, updates, recovers | WS integration + network partition E2E | `display-sync.integration.test.ts`, `display-reconnect.spec.ts` |
| AC-13 Critical events recoverable through outbox | Worker kill / Redis outage fault injection | `outbox-recovery.test.ts` |
| AC-14 Second tenant onboarded without new deployment | Deployment-level test against shared staging/prod-like env | `multi-tenant-onboarding.spec.ts` |
| AC-15 Security tests across API, DB, cache, storage, reports, WS | Automated security test matrix + external pen test | `isolation-matrix.test.ts`, pen-test report |

---

## 12. Immediate next actions (Week 1 checklist)

1. **Approve team and timeline assumptions** in §2 (or adjust dates proportionally) and confirm AWS region/data residency candidate.
2. **Schedule three decision workshops** in Week 1–2:
   - Identity matching, legal basis, and visibility (Product + Legal/Privacy + Security + Reception rep).
   - Triage protocol, queue ordering, recall/no-response, and clinical config permissions (Clinical Governance + Product).
   - Appointment exclusivity, self-service boundary, clinical notes boundary, ticket format, notification channels (Product + Clinical + Privacy).
3. **Select OIDC provider and finalize Prisma + RLS + pooling design spike** (US-006, E0-T11/T13).
4. **Stand up monorepo, Docker Compose (Postgres with `migration_role` + `app_runtime`), and CI skeleton** (E1).
5. **Convert backlog into tracking tool** using `product-backlog.csv` and configure board states (`Backlog`, `Ready`, `In Progress`, `In Review`, `In QA`, `Done`) with epic and priority fields (`Must`/`Should`/`Post-MVP`/`Decision`).
