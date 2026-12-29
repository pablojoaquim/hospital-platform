# Hospital Management & Patient Flow Platform — Product Backlog (Epics & Tasks)

**Source:** `Hospital_Platform_TDD_v0.2.md` (HMP-TDD-001, v0.2, 2026-12-28, Draft for technical review)  
**Related artifacts:** `user-stories.md` (user stories with acceptance criteria), `implementation-plan.md` (phased implementation & rollout plan), `product-backlog.csv` (CSV export of epics, stories, and tasks), `backlog-explorer.html` (interactive offline Backlog & Implementation Plan Explorer)  
**Artifact purpose:** Implementation-ready backlog of epics and tasks to develop the product described in the TDD.  
**Scope note:** Items are tagged **[MVP]**, **[POST-MVP]**, or **[DECISION]**. Tasks assume the TDD baseline: modular monolith, Node.js/TypeScript/Fastify, PostgreSQL/Prisma, Redis, Socket.IO, React/Vite, AWS reference deployment.

## How to use this backlog

- **Do not build all modules/tables at once.** Follow the TDD vertical-slice recommendation: tenant setup → patient identity → local patient → emergency episode → triage → queue → call → display.
- **Security foundation first.** Tenant isolation (app context + composite FKs + PostgreSQL RLS) and auditability are prerequisites for tenant-scoped clinical workflows.
- **Definition of done (global):** code + migration + tests (unit/integration/e2e as applicable) + OpenAPI/schema updates + audit/logging review + permission checks + tenant-isolation test + docs/runbook updates.
- **ID convention:** `E#` epic, `E#-T#` task, `E#-T#.#` subtask.

## MVP acceptance criteria traceability (TDD §22)

| AC | Acceptance criterion | Primary epics |
|---|---|---|
| AC-01 | Platform admin can provision a tenant | E2, E4, E16 |
| AC-02 | Tenant admin can configure hospitals/sites/sectors/rooms/professionals/users/queues | E3, E4, E10, E15 |
| AC-03 | Patient registered using new or existing global identity per approved matching policy | E5, E6 |
| AC-04 | Each tenant gets its own local patient record | E6 |
| AC-05 | Tenant cannot retrieve another tenant's patient/clinical records | E2, E3, E17 |
| AC-06 | Reception can register emergency arrival and create care episode | E6, E8, E15 |
| AC-07 | Authorized clinical personnel can create/reassess triage assessments | E3, E9, E15 |
| AC-08 | Eligible episodes assigned to queues using approved rules | E9, E10 |
| AC-09 | Concurrent call-next cannot reserve same queue entry | E10, E17 |
| AC-10 | Calls/recalls/arrivals/no-responses/transfers are auditable | E10, E12, E14 |
| AC-11 | Professional can start/complete consultation | E11, E15 |
| AC-12 | Display authenticates, loads snapshot, receives updates, recovers after interruption | E12, E15 |
| AC-13 | Critical events recoverable through outbox | E12, E13, E17 |
| AC-14 | Second tenant onboarded without separate deployment | E2, E4, E16 |
| AC-15 | Security tests verify isolation across API/DB/cache/storage/reports/WebSockets | E2, E17 |

---

## E0 — Product Decisions & Architecture Baselines [DECISION/MVP]
**Goal:** Resolve/blocking decisions and produce the detailed design artifacts required before broad implementation.  
**TDD refs:** §20, §21, §23.

- [ ] **E0-T1 [DECISION]** Confirm MVP scope boundaries and sign-off (explicitly exclude full EHR/EMR, prescriptions, labs/imaging, billing, pharmacy/bed mgmt, autonomous AI triage, native mobile, full interoperability certification).
- [ ] **E0-T2 [DECISION]** Define identity matching policy: matching inputs, confidence rules, operator-visible minimum data, ambiguous-match flow, and manual review permissions.
- [ ] **E0-T3 [DECISION]** Define legal basis/consent model for global identity resolution (Argentina Law 25,326 / health-data review) and cross-tenant identity constraints.
- [ ] **E0-T4 [DECISION]** Define identity merge/unmerge governance, roles, audit evidence, and rollback/correction procedure.
- [ ] **E0-T5 [DECISION]** Select initial triage protocol/standard, protocol ownership, versioning, and who may configure clinical rules.
- [ ] **E0-T6 [DECISION]** Define queue prioritization/reassessment rules, no-response/recall policy, and timeout behavior.
- [ ] **E0-T7 [DECISION]** Define appointment MVP policy (staff-only vs patient self-service), confirmation/cancellation/no-show rules, and resource exclusivity (professional/room/both).
- [ ] **E0-T8 [DECISION]** Decide MVP clinical data boundary (workflow metadata only vs minimal clinical notes) and retention/access implications.
- [ ] **E0-T9 [DECISION]** Define notification channels for MVP (none/internal/email/SMS/WhatsApp) and PHI-minimization rules.
- [ ] **E0-T10 [DECISION]** Define public display ticket format and privacy/re-identification review.
- [ ] **E0-T11 [DECISION]** Select identity provider (OIDC/OAuth2) and tenant-membership model; decide platform-admin separation.
- [ ] **E0-T12 [DECISION]** Confirm repo strategy (monorepo proposed), frontend state management, and package/module boundaries.
- [ ] **E0-T13 [DECISION]** Define Prisma + PostgreSQL RLS transaction integration pattern and DB runtime role constraints.
- [ ] **E0-T14 [DECISION]** Decide Redis necessity/topology for MVP and degraded-mode behavior.
- [ ] **E0-T15 [DECISION]** Define event schema governance/versioning and outbox payload minimization rules.
- [ ] **E0-T16 [DECISION]** Define AWS region/data-residency, RPO/RTO, availability target, and backup/restore objectives.
- [ ] **E0-T17 [MVP]** Produce Database Design Specification (column-level schema, Prisma models, SQL constraints/indexes, RLS policies, migration strategy).
- [ ] **E0-T18 [MVP]** Produce Domain State Machine spec (CareEpisode, QueueEntry, Appointment, Consultation, DisplayDevice) with allowed transitions/guards.
- [ ] **E0-T19 [MVP]** Produce API Contract (OpenAPI, schemas, error codes, permissions, idempotency, pagination/filtering).
- [ ] **E0-T20 [MVP]** Produce Security Design (threat model, data classification, IAM matrix, identity-matching policy, audit requirements).
- [ ] **E0-T21 [MVP]** Produce Deployment Design (AWS topology, ECS services, RDS/Redis sizing assumptions, CI/CD, secrets, backup/recovery).
- [ ] **E0-T22 [MVP]** Produce Test Strategy with requirement traceability (unit/integration/security/concurrency/E2E/load).

---

## E1 — Foundation, Repository & Developer Platform [MVP]
**Goal:** Establish the codebase, runtime, tooling, and local environment for a modular monolith with API/WS/worker processes.  
**TDD refs:** §4, §18.

- [ ] **E1-T1 [MVP]** Create monorepo structure (`apps/api`, `apps/web`, `apps/display`, `packages/*`, `src/modules/*`, `src/infrastructure/*`, `src/processes/*`, `prisma/`, `tests/`, `infra/`, `docs/`).
- [ ] **E1-T2 [MVP]** Configure TypeScript strict baseline, lint/format, path aliases, and shared config package.
- [ ] **E1-T3 [MVP]** Bootstrap Fastify API process with health/readiness endpoints, request validation (Zod), error handler, and OpenAPI generation.
- [ ] **E1-T4 [MVP]** Bootstrap WebSocket process entrypoint (Socket.IO server) with auth hook placeholder and health checks.
- [ ] **E1-T5 [MVP]** Bootstrap background worker process entrypoint with graceful shutdown and job loop/outbox poller skeleton.
- [ ] **E1-T6 [MVP]** Configure Prisma + PostgreSQL connection, migration workflow, seed scripts, and local Docker Compose (Postgres/Redis).
- [ ] **E1-T7 [MVP]** Implement structured JSON logging, correlation/request IDs, and base observability hooks (no PHI).
- [ ] **E1-T8 [MVP]** Implement configuration management (env schema validation, secrets loading, per-environment config).
- [ ] **E1-T9 [MVP]** Set up CI pipeline (lint, typecheck, unit tests, build, migration validation, container build).
- [ ] **E1-T10 [MVP]** Create base domain/contracts packages and module boundary conventions (application interfaces, no cross-module table writes).
- [ ] **E1-T11 [MVP]** Add developer runbooks (local setup, migrations, running API/WS/worker, debugging).
- [ ] **E1-T12 [POST-MVP]** Add developer portal/docs site for internal API/module documentation.

---

## E2 — Multi-Tenancy & Data Isolation Foundation [MVP]
**Goal:** Make tenant isolation enforceable by default across DB, app, cache, storage, events, and websockets.  
**TDD refs:** §5, §6.1, §7.2, §22 AC-05/14/15.

- [ ] **E2-T1 [MVP]** Define `TenantContext` contract and propagation mechanism (request scope/service layer) including tenant/user/roles/permissions/correlationId.
- [ ] **E2-T2 [MVP]** Implement tenant resolution from authenticated identity + active membership (hostname/selector may assist but is not authoritative).
- [ ] **E2-T3 [MVP]** Implement Prisma/DB transaction wrapper that sets `app.tenant_id` transaction-locally (`set_config(..., true)`) before tenant-scoped queries.
- [ ] **E2-T4 [MVP]** Create DB role/policy baseline: runtime role has no BYPASSRLS, does not own protected tables, and RLS enabled/forced on tenant-scoped tables.
- [ ] **E2-T5 [MVP]** Implement PostgreSQL RLS policies for all tenant-scoped tables (USING/WITH CHECK) and automated migration checks for missing policies.
- [ ] **E2-T6 [MVP]** Implement composite tenant foreign-key/unique constraints for tenant-scoped relationships (e.g., tenant_patient/episode/queue references).
- [ ] **E2-T7 [MVP]** Implement repository/service guardrails: tenant scope required on queries/commands; reject client-supplied tenant_id overrides.
- [ ] **E2-T8 [MVP]** Define tenant-scoped cache key strategy and enforce tenant prefixing/namespacing.
- [ ] **E2-T9 [MVP]** Define tenant-scoped object storage key strategy and enforce server-side prefix authorization.
- [ ] **E2-T10 [MVP]** Define tenant-scoped event/outbox/WebSocket room naming conventions (`tenant:{id}:sector:{id}` etc.) and enforce authz.
- [ ] **E2-T11 [MVP]** Implement platform-admin access path as explicit, separately authorized mechanism (no bypass of tenant controls by default).
- [ ] **E2-T12 [MVP]** Add automated tests proving RLS with application DB role and cross-tenant access denial (API + DB + cache + storage + WS + reports).
- [ ] **E2-T13 [POST-MVP]** Design enterprise deployment profile for dedicated DB/private environment (config/deployment boundary, no forks).

---

## E3 — Identity, Authentication, Authorization & RBAC [MVP]
**Goal:** Secure user access with OIDC, tenant membership validation, and server-side RBAC/permissions.  
**TDD refs:** §6.4, §8.2, §13.1, §13.2.

- [ ] **E3-T1 [MVP]** Integrate OIDC/OAuth2 provider (login, callback, logout, token/session lifecycle, expiration/revocation).
- [ ] **E3-T2 [MVP]** Implement `users` model and user provisioning/linking (identity provider subject mapping).
- [ ] **E3-T3 [MVP]** Implement `user_tenant_memberships` with active/inactive states and tenant selection flow.
- [ ] **E3-T4 [MVP]** Implement roles/permissions/role_permissions/user_roles data model (tenant-scoped; platform roles separated).
- [ ] **E3-T5 [MVP]** Implement permission catalog (e.g., `patient.read`, `patient.create`, `patient.identity.match`, `triage.assess`, `triage.amend`, `queue.call`, `queue.transfer`, `consultation.start`, `tenant.configuration.update`, `display.device.manage`).
- [ ] **E3-T6 [MVP]** Implement authorization middleware/guards for tenant context + permission + resource-scope checks on every non-public endpoint.
- [ ] **E3-T7 [MVP]** Implement user management APIs (`GET /users/me`, list/create/update users, role assignment) with audit logging.
- [ ] **E3-T8 [MVP]** Implement admin UI flows for inviting users and assigning roles (tenant admin workspace).
- [ ] **E3-T9 [MVP]** Implement MFA/policy hooks for privileged roles (provider-dependent) and account recovery controls.
- [ ] **E3-T10 [MVP]** Implement secure session/device auth foundation for display devices (separate from user auth).
- [ ] **E3-T11 [MVP]** Add authorization tests (allow/deny, tenant mismatch, inactive membership, privilege escalation attempts).

---

## E4 — Tenant & Organization Administration [MVP]
**Goal:** Provision tenants and configure hospital structure (hospital/site/sector/room) and tenant settings.  
**TDD refs:** §3.1, §6.4, §6.6, §8.3, §22 AC-01/02/14.

- [ ] **E4-T1 [MVP]** Implement `tenants` model/API for current tenant profile/configuration (`GET/PATCH /tenants/current`, `/tenants/current/configuration`).
- [ ] **E4-T2 [MVP]** Implement platform-admin tenant lifecycle APIs/operations (create, suspend, activate, close) with separate privileges and audit.
- [ ] **E4-T3 [MVP]** Implement hospital CRUD (`/hospitals`) with tenant scoping and validation.
- [ ] **E4-T4 [MVP]** Implement site CRUD (`/sites`) including timezone/status/address fields and tenant-hospital integrity.
- [ ] **E4-T5 [MVP]** Implement sector CRUD (`/sectors`) including sector type, status, and controlled configuration.
- [ ] **E4-T6 [MVP]** Implement room CRUD (`/rooms`) including room type/status and tenant-sector integrity.
- [ ] **E4-T7 [MVP]** Implement organization hierarchy constraints (composite FKs across hospital/site/sector/room).
- [ ] **E4-T8 [MVP]** Implement admin UI for tenant/org structure management and context visibility (tenant/hospital/sector).
- [ ] **E4-T9 [MVP]** Seed/demo data workflow for onboarding a second tenant without code/deployment fork.
- [ ] **E4-T10 [MVP]** Add API/DB tests for tenant isolation and hierarchy integrity.
- [ ] **E4-T11 [MVP]** Implement professionals, specialties, and professional_assignments models/APIs (§6.7, §8.6: `/professionals`, `/professionals/{id}`, `/specialties`, `/professional-assignments`) with valid_from/valid_to, user_id optional link, composite tenant FKs, and audit.

---

## E5 — Global Patient Identity Service [MVP]
**Goal:** Provide safe, audited global identity resolution/creation without exposing cross-tenant clinical data.  
**TDD refs:** §3.2, §5.5, §6.3, §8.5, §9.1, §13.3.

- [ ] **E5-T1 [MVP]** Implement `global_patients` model (status, merge pointer, timestamps) with controlled state transitions.
- [ ] **E5-T2 [MVP]** Implement `patient_identifiers` model with encrypted normalized value storage and keyed lookup token (HMAC) where approved.
- [ ] **E5-T3 [MVP]** Implement identity matching service/API (`POST /patient-identities/match`) returning minimum necessary result.
- [ ] **E5-T4 [MVP]** Implement safe match outcomes: verified single match, no match, ambiguous/manual review required.
- [ ] **E5-T5 [MVP]** Implement global identity creation workflow (`POST /patient-identities`) with idempotency and anti-duplicate safeguards.
- [ ] **E5-T6 [MVP]** Implement identifier add/verification workflow (`POST /patient-identities/{id}/identifiers`) with audit.
- [ ] **E5-T7 [MVP]** Implement reconciliation case workflow for ambiguous/duplicate identities (`/reconciliation-cases`) with authorized roles.
- [ ] **E5-T8 [MVP]** Implement merge/unmerge (or controlled link) workflow with audit trail and safety checks (no silent destructive merge).
- [ ] **E5-T9 [MVP]** Implement `patient_identity_audit` (create/match/change/merge/unmerge/access) without storing unnecessary plaintext identifiers.
- [ ] **E5-T10 [MVP]** Enforce service boundary: no tenant names/memberships/MRNs/episodes/appointments from other tenants in responses.
- [ ] **E5-T11 [MVP]** Add security tests for identity enumeration, unauthorized lookup, and cross-tenant disclosure.

---

## E6 — Tenant Patient Records [MVP]
**Goal:** Manage tenant-local patient records linked to global identities, with local MRN/contacts and isolation.  
**TDD refs:** §3.2, §6.5, §8.4, §9.1.

- [ ] **E6-T1 [MVP]** Implement `tenant_patients` model (tenant_id, global_patient_id, MRN, status, registered_at) with uniqueness/composite FK constraints.
- [ ] **E6-T2 [MVP]** Implement `patient_contacts` model (tenant-local, encrypted where appropriate, primary/verified metadata).
- [ ] **E6-T3 [MVP]** Implement patient registration command/service: resolve identity → create/retrieve TenantPatient transactionally/safely with idempotency key.
- [ ] **E6-T4 [MVP]** Implement patient APIs (`GET/POST /patients`, `GET/PATCH /patients/{id}`, episodes/appointments sub-resources).
- [ ] **E6-T5 [MVP]** Implement tenant-scoped patient search (permission-filtered, pagination, no cross-tenant existence leakage).
- [ ] **E6-T6 [MVP]** Implement registration UI flow for reception (search, match result handling, ambiguous review handoff, create local record).
- [ ] **E6-T7 [MVP]** Implement MRN generation/validation policy (tenant-local) and collision handling.
- [ ] **E6-T8 [MVP]** Handle partial-failure recovery for global identity created but local patient creation fails (compensating/retryable workflow).
- [ ] **E6-T9 [MVP]** Add tests for uniqueness, tenant isolation, idempotent registration, and ambiguous match handling.

---

## E7 — Scheduling & Appointments [MVP foundation / configurable]
**Goal:** Support appointment scheduling foundation with conflict-safe booking and staff workflows.  
**TDD refs:** §2.1, §6.8, §8.7, §18 phase 9.

- [ ] **E7-T1 [MVP]** Implement `schedules` model (professional/sector/room, weekday/time, validity window, timezone, status).
- [ ] **E7-T2 [MVP]** Implement `schedule_exceptions` model (unavailable/additional availability, date/time window, reason).
- [ ] **E7-T3 [MVP]** Implement availability calculation service (schedules + exceptions + existing appointments + timezone/DST rules).
- [ ] **E7-T4 [MVP]** Implement `appointments` model and state machine (`REQUESTED/CONFIRMED/CHECKED_IN/IN_PROGRESS/COMPLETED/CANCELLED/NO_SHOW`) with audit.
- [ ] **E7-T5 [MVP]** Implement appointment APIs (availability search, book, list/detail, cancel, reschedule, check-in) with `Idempotency-Key` support.
- [ ] **E7-T6 [MVP]** Implement conflict prevention strategy (DB constraint/transaction-safe reservation) for exclusive resources per policy.
- [ ] **E7-T7 [MVP]** Implement staff scheduling UI (availability lookup, booking, reschedule/cancel/check-in).
- [ ] **E7-T8 [POST-MVP]** Implement patient self-service portal booking/management (if enabled by product decision).
- [ ] **E7-T9 [MVP]** Emit appointment domain events (`AppointmentBooked`, `AppointmentCancelled`, etc.) via outbox.
- [ ] **E7-T10 [MVP]** Add concurrency/idempotency/timezone/DST tests for booking and rescheduling.

---

## E8 — Emergency Registration & Care Episodes [MVP]
**Goal:** Register emergency arrivals and manage care-episode lifecycle as tenant-local clinical workflow records.  
**TDD refs:** §3.3, §6.9, §8.8, §9.2, §22 AC-06.

- [ ] **E8-T1 [MVP]** Implement `care_episodes` model (tenant/hospital/site/sector/patient refs, episode number/type/status/timestamps/source/creator).
- [ ] **E8-T2 [MVP]** Implement episode state machine and allowed transitions (`REGISTERED`, `WAITING_FOR_TRIAGE`, `TRIAGE_IN_PROGRESS`, `WAITING_FOR_CARE`, `IN_CONSULTATION`, `UNDER_OBSERVATION`, `REFERRED`, `DISCHARGED`, `CANCELLED`) with domain validation.
- [ ] **E8-T3 [MVP]** Implement emergency registration command/API (`POST /emergency/registrations`) transactionally creating required local records + audit + outbox.
- [ ] **E8-T4 [MVP]** Implement episode query/detail APIs (`GET /care-episodes`, `GET /care-episodes/{id}`) with tenant/permission filters.
- [ ] **E8-T5 [MVP]** Implement episode actions (`close`, `refer`, `observation`) with audit and state guards.
- [ ] **E8-T6 [MVP]** Implement tenant-local human-readable episode number generation (unique, concurrency-safe).
- [ ] **E8-T7 [MVP]** Implement reception UI for emergency arrival registration and episode status visibility.
- [ ] **E8-T8 [MVP]** Emit `CareEpisodeCreated`/`CareEpisodeClosed` and relevant lifecycle events via outbox.
- [ ] **E8-T9 [MVP]** Add tests for state transitions, idempotency, tenant isolation, and episode number uniqueness.

---

## E9 — Triage Assessments & Clinical Protocols [MVP]
**Goal:** Support authorized, auditable, append-only triage assessments and reassessments under versioned protocols.  
**TDD refs:** §6.9, §8.9, §9.3, §22 AC-07.

- [ ] **E9-T1 [MVP]** Implement `triage_protocols` model (name/version/effective window/status/structured config) with tenant governance.
- [ ] **E9-T2 [MVP]** Implement `triage_assessments` model (protocol/version, classification, assessed_at/by, notes, supersedes assessment) append-only.
- [ ] **E9-T3 [MVP]** Implement triage APIs (`GET /triage/pending`, create/list assessments, create amendment, list protocols).
- [ ] **E9-T4 [MVP]** Enforce permissions for triage create/amend (`triage.assess`, `triage.amend`) and clinical-role constraints.
- [ ] **E9-T5 [MVP]** Implement reassessment/amendment workflow preserving original assessment and audit trail (no silent overwrite).
- [ ] **E9-T6 [MVP]** Integrate triage result with queue eligibility evaluation (domain service call) using approved rules.
- [ ] **E9-T7 [MVP]** Implement triage workspace UI (pending list, assessment form, history, reassessment).
- [ ] **E9-T8 [MVP]** Emit `PatientTriaged`/assessment events via outbox with minimal payload (no unnecessary PHI).
- [ ] **E9-T9 [MVP]** Add tests for append-only behavior, protocol version capture, permissions, and reassessment history.

---

## E10 — Queue Management [MVP]
**Goal:** Provide configurable, priority-aware, concurrency-safe queue operations with full auditability.  
**TDD refs:** §6.10, §8.10, §9.4, §11, §22 AC-08/09/10.

- [ ] **E10-T1 [MVP]** Implement `queues` model/configuration (tenant/sector, type/status, versioned config, operating rules).
- [ ] **E10-T2 [MVP]** Implement `queue_entries` model/state machine (`WAITING/CALLED/ARRIVED/IN_SERVICE/COMPLETED/RECALLED/NO_RESPONSE/TRANSFERRED/CANCELLED` as finalized).
- [ ] **E10-T3 [MVP]** Implement `queue_calls` model (every call/recall attempt recorded; no overwrite).
- [ ] **E10-T4 [MVP]** Implement queue admin APIs/UI (create/list/get queue, configure approved rules).
- [ ] **E10-T5 [MVP]** Implement entry lifecycle APIs (add entry, list entries, arrived, transfer, complete, no-response, recall).
- [ ] **E10-T6 [MVP]** Implement atomic `call-next` command with transaction + concurrency control (e.g., `SELECT ... FOR UPDATE SKIP LOCKED` or validated equivalent) preserving clinical ordering.
- [ ] **E10-T7 [MVP]** Ensure server computes eligibility/ordering; reject client-authoritative priority.
- [ ] **E10-T8 [MVP]** Implement priority/rule snapshotting at queue entry and reassessment-driven queue decisions.
- [ ] **E10-T9 [MVP]** Implement ticket number generation (tenant/queue scoped, non-identifying for public display).
- [ ] **E10-T10 [MVP]** Emit queue events (`QueueEntryCreated`, `PatientCalled`, `PatientRecalled`, `PatientArrived`, `PatientTransferred`) via outbox.
- [ ] **E10-T11 [MVP]** Add concurrency tests (parallel call-next), state-transition tests, and audit assertions.

---

## E11 — Consultations & Room Assignments [MVP]
**Goal:** Manage consultation lifecycle and room/professional assignment with auditable state changes.  
**TDD refs:** §6.11, §8.11, §22 AC-11.

- [ ] **E11-T1 [MVP]** Implement `consultations` model/state machine (`PENDING/IN_PROGRESS/COMPLETED/CANCELLED`) linked to care episode/professional/sector.
- [ ] **E11-T2 [MVP]** Implement `room_assignments` model (time-bounded, assigned/released metadata, auditable).
- [ ] **E11-T3 [MVP]** Implement consultation APIs (create/start/complete, assign/release room).
- [ ] **E11-T4 [MVP]** Validate room/professional/sector/tenant consistency before assignment/start.
- [ ] **E11-T5 [MVP]** Integrate queue arrival/call flow with consultation start (authorized workflow).
- [ ] **E11-T6 [MVP]** Implement professional workspace actions for start/complete consultation and room handling.
- [ ] **E11-T7 [MVP]** Emit `ConsultationStarted`/`ConsultationCompleted`/`RoomStatusChanged` events via outbox.
- [ ] **E11-T8 [MVP]** Add tests for invalid transitions, cross-tenant/resource mismatch, and assignment/release audit.
- [ ] **E11-T9 [MVP]** Implement `GET /rooms/{id}/availability` (§8.6) considering room status and active consultation room assignments (and appointment bookings where policy applies).

---

## E12 — Real-time Displays, Outbox & Event Delivery [MVP]
**Goal:** Deliver reliable real-time sector display updates with authoritative snapshots and recoverable event publication.  
**TDD refs:** §4.1, §6.12, §8.12, §9.4, §9.5, §10, §12.2, §22 AC-12/13.

- [ ] **E12-T1 [MVP]** Implement `outbox_events` table and transactional write pattern (domain change + outbox in same DB transaction).
- [ ] **E12-T2 [MVP]** Implement worker outbox poller/dispatcher with retries, backoff, attempt tracking, sanitized errors, and idempotent publish markers.
- [ ] **E12-T3 [MVP]** Implement event catalog/versioned payload schemas (minimal data, no unnecessary PHI/patient identifiers).
- [ ] **E12-T4 [MVP]** Implement Redis pub/sub integration for fan-out (optional acceleration) with degraded-mode behavior when Redis unavailable.
- [ ] **E12-T5 [MVP]** Implement Socket.IO tenant/sector room authorization and subscription flow.
- [ ] **E12-T6 [MVP]** Implement `display_devices` model (tenant/site/sector binding, credential hash/ref, status, last_seen_at).
- [ ] **E12-T7 [MVP]** Implement display enrollment/registration, heartbeat, revoke/rotation APIs and admin controls.
- [ ] **E12-T8 [MVP]** Implement display snapshot endpoint (`GET /display-devices/{id}/snapshot`) as authoritative state.
- [ ] **E12-T9 [MVP]** Implement display client behavior: authenticate → fetch snapshot → subscribe → apply events → on reconnect fetch fresh snapshot.
- [ ] **E12-T10 [MVP]** Implement reconnect/dedup handling for at-least-once delivery (event IDs/sequence checks).
- [ ] **E12-T11 [MVP]** Add integration tests for outbox publish/retry, Redis outage degradation, WS authz, snapshot reconciliation.
- [ ] **E12-T12 [POST-MVP]** Add dead-letter review UI/tooling and replay controls for failed outbox events.

---

## E13 — Notifications & Background Jobs [MVP foundation]
**Goal:** Support asynchronous processing for notifications and scheduled tasks with safe retries and minimal data handling.  
**TDD refs:** §2.1, §6.13, §10.4.

- [ ] **E13-T1 [MVP]** Implement `notifications` model (recipient ref, channel, template, status, attempts, provider ref, timestamps, minimal payload).
- [ ] **E13-T2 [MVP]** Implement notification dispatch worker/queue with idempotency and retry/backoff.
- [ ] **E13-T3 [POST-MVP/DECISION]** Integrate selected external channel provider(s) (email/SMS/WhatsApp) behind interface.
- [ ] **E13-T4 [MVP]** Implement scheduled jobs framework (appointment reminders/no-show checks, outbox cleanup/monitoring) as approved.
- [ ] **E13-T5 [MVP]** Ensure notification/event payloads exclude unnecessary PHI and secrets.
- [ ] **E13-T6 [MVP]** Add operational metrics/logs for job success/failure/retry/dead-letter.

---

## E14 — Audit, Reporting & Observability [MVP]
**Goal:** Provide traceable audit records, operational reporting, and production observability without PHI leakage.  
**TDD refs:** §6.13, §8.13, §13.3, §16.

- [ ] **E14-T1 [MVP]** Implement `audit_logs` model and shared audit service (actor, tenant, action, resource, timestamp, outcome, correlation ID, metadata).
- [ ] **E14-T2 [MVP]** Audit critical actions: identity match/create/merge, patient registration, episode transitions, triage create/amend, queue actions, consultation actions, config changes, device revoke, admin actions.
- [ ] **E14-T3 [MVP]** Implement reporting endpoints (`queue-performance`, `waiting-times`, `appointments`, `emergency-activity`, `triage-activity`) with tenant/role enforcement.
- [ ] **E14-T4 [MVP]** Implement report query/index strategy and aggregation-safe outputs (no unnecessary patient-level disclosure).
- [ ] **E14-T5 [MVP]** Implement metrics/logging dashboards/alerts for API latency/errors, DB latency/pool saturation, RLS/auth denials, WS connections/reconnects, outbox backlog/age, worker retries, display last-seen.
- [ ] **E14-T6 [MVP]** Implement correlation ID propagation across API → DB/outbox → worker → WebSocket.
- [ ] **E14-T7 [MVP]** Add runbooks for DB outage, Redis outage, WebSocket outage, worker backlog, compromised display credentials, tenant suspension, backup restoration.
- [ ] **E14-T8 [MVP]** Add privacy review checks ensuring no PHI in logs/metrics/traces/URLs/events.

---

## E15 — Frontend Applications & UX Workspaces [MVP]
**Goal:** Deliver role-based staff/admin experiences and a kiosk-oriented sector display UI.  
**TDD refs:** §4.4, §12.

- [ ] **E15-T1 [MVP]** Create web app shell with authenticated routing, tenant/hospital/sector context selector, and role-based navigation.
- [ ] **E15-T2 [MVP]** Build shared UI component system (forms, tables, status badges, dialogs, loading/error/empty states).
- [ ] **E15-T3 [MVP]** Implement Reception workspace (patient search/registration, emergency arrival, appointment check-in).
- [ ] **E15-T4 [MVP]** Implement Triage workspace (pending triage queue, assessment entry, reassessment/history).
- [ ] **E15-T5 [MVP]** Implement Professional workspace (queue view, call-next/recall/arrived, consultation start/complete, room assignment).
- [ ] **E15-T6 [MVP]** Implement Administration workspace (users/roles, hospitals/sites/sectors/rooms, professionals, queues, display devices, config).
- [ ] **E15-T7 [MVP]** Implement Platform Administration workspace (tenant lifecycle/operations) with strict access separation.
- [ ] **E15-T8 [MVP]** Implement sector display app (kiosk mode, large/high-contrast UI, snapshot + realtime updates, reconnect handling).
- [ ] **E15-T9 [MVP]** Enforce display privacy rules (no full names, IDs, diagnoses, notes, contact info; non-identifying ticket only).
- [ ] **E15-T10 [MVP]** Accessibility pass: keyboard navigation, contrast, non-color-only status cues, readable display typography.
- [ ] **E15-T11 [POST-MVP]** Implement patient portal (appointment discovery/management) if approved.
- [ ] **E15-T12 [MVP]** Add frontend tests (Vitest/RTL) and Playwright E2E for critical workflows.

---

## E16 — DevOps, Infrastructure, Security & Compliance Operations [MVP]
**Goal:** Deploy and operate the platform safely on AWS reference architecture with backup/recovery and security controls.  
**TDD refs:** §13, §14, §16.

- [ ] **E16-T1 [MVP]** Define IaC (Terraform or chosen tool) for VPC, subnets, security groups, ALB/WAF, ECS Fargate services, ECR, RDS PostgreSQL, ElastiCache Redis, S3, Secrets Manager, KMS.
- [ ] **E16-T2 [MVP]** Configure environments (dev/test/staging/prod) with isolated secrets/config and no prod data in lower envs without approved de-identification.
- [ ] **E16-T3 [MVP]** Implement CI/CD pipeline: static analysis, tests, dependency/secret scan, build, container scan, integration tests, migration validation, staging deploy, smoke/E2E, approved prod rollout, health checks.
- [ ] **E16-T4 [MVP]** Implement migration strategy for rolling deployments (backward-compatible migrations, expand/contract where needed).
- [ ] **E16-T5 [MVP]** Configure TLS in transit, encryption at rest, KMS key policies, and secrets rotation process.
- [ ] **E16-T6 [MVP]** Configure RDS backups, PITR, backup encryption, retention, and restore runbook; execute periodic restore exercise.
- [ ] **E16-T7 [MVP]** Configure logging/metrics/traces stack (CloudWatch/OTel-compatible) with PHI-scrubbing controls.
- [ ] **E16-T8 [MVP]** Configure WAF/rate limiting, network isolation, least-privilege IAM, and service-to-service access controls.
- [ ] **E16-T9 [MVP]** Implement incident response and security operations procedures (credential compromise, breach/ransomware, tenant suspension).
- [ ] **E16-T10 [MVP]** Perform legal/security compliance review for Argentina (Law 25,326 and health-data obligations) and document gaps/actions.
- [ ] **E16-T11 [POST-MVP]** Multi-region/DR enhancements based on RPO/RTO and residency decisions.

---

## E17 — Testing, Quality, Security Verification & Release Readiness [MVP]
**Goal:** Prove correctness, isolation, concurrency safety, and operational readiness before production.  
**TDD refs:** §7, §17, §22.

- [ ] **E17-T1 [MVP]** Unit test suite for domain rules (state machines, queue ordering/eligibility, appointment conflicts, permissions, identity matching decisions).
- [ ] **E17-T2 [MVP]** Integration tests for Prisma/PostgreSQL repos, composite FKs, transactions, idempotency, outbox retries, Redis pub/sub, WS auth.
- [ ] **E17-T3 [MVP]** RLS security tests using the same DB role as application (tenant-scoped table coverage; no bypass).
- [ ] **E17-T4 [MVP]** Cross-tenant isolation tests for all resource families (patients, episodes, triage, appointments, queues/entries, consultations, rooms/professionals, documents/storage, reports, WS, cache).
- [ ] **E17-T5 [MVP]** Concurrency/load tests for `call-next`, booking/reschedule, and episode registration idempotency.
- [ ] **E17-T6 [MVP]** E2E scenarios (TDD §17.3) including ambiguous identity, reassessment, transfer/re-entry, reconnect, unauthorized access.
- [ ] **E17-T7 [MVP]** Security tests: tenant enumeration resistance, global identity enumeration/abuse, privilege escalation, WS subscription abuse, object storage access, event replay/duplicate handling.
- [ ] **E17-T8 [MVP]** Performance validation against initial targets (API p95, display latency, WS reconnect behavior) with production-like data.
- [ ] **E17-T9 [MVP]** Backup/restore drill and failover tabletop (DB/Redis/WS/worker outage scenarios).
- [ ] **E17-T10 [MVP]** Release readiness checklist: migrations, runbooks, monitoring alerts, on-call, rollback plan, acceptance sign-off.

---

## E18 — Integrations & Extensibility [POST-MVP foundation]
**Goal:** Prepare safe integration boundaries without expanding MVP into external-system certification scope.  
**TDD refs:** §2.2, §14 (extensibility), module `integrations`.

- [ ] **E18-T1 [POST-MVP]** Define integration module contracts (inbound/outbound adapters, auth, mapping, retry/idempotency, audit).
- [ ] **E18-T2 [POST-MVP]** Design external patient/appointment/encounter import-export interfaces (no clinical record sync beyond approved scope).
- [ ] **E18-T3 [POST-MVP]** Evaluate interoperability standards/certifications (e.g., HL7/FHIR) as separate product/regulatory project.
- [ ] **E18-T4 [POST-MVP]** Implement webhook/event subscription mechanism for tenant-approved external consumers (tenant-scoped, signed, audited).
- [ ] **E18-T5 [POST-MVP]** Add integration sandbox and contract tests.

---

## Suggested implementation sequence (vertical slices)

1. **Slice A (foundation/security):** E0 decisions + E1 + E2 + E3 minimal auth/tenant context + E16 minimal CI/CD/env.
2. **Slice B (tenant onboarding):** E4 + E15 admin shell + E14 audit basics.
3. **Slice C (identity + local patient):** E5 + E6 + E15 reception registration flow.
4. **Slice D (emergency + triage):** E8 + E9 + E15 triage workspace.
5. **Slice E (queue + call):** E10 + concurrency tests (E17 subset).
6. **Slice F (consultation):** E11 + professional workspace.
7. **Slice G (realtime display):** E12 + E15 display app + reconnect/recovery tests.
8. **Slice H (scheduling/reporting/hardening):** E7 + E14 reports + E13 + remaining E16/E17 release readiness.

## Dependencies / blockers (critical)

- **Blocks most tenant-scoped work:** E2 (RLS/composite FK/tenant context), E3 (authz), E0-T13 (Prisma+RLS pattern).
- **Blocks patient registration:** E0-T2/T3 (matching/legal policy), E5, E2.
- **Blocks triage workflow:** E8, E0-T5/T6 (protocol/rules), E3 permissions.
- **Blocks queue correctness:** E9 classification data, E10 state machine/rules, E17 concurrency tests.
- **Blocks display delivery:** E12 outbox/WS/device auth, E10 events, E16 infra/networking.
- **Blocks production release:** E0-T16/T20/T21, E16 backups/monitoring, E17 security/isolation/recovery tests.

## Explicitly out of scope (do not implement in MVP unless separately approved)

- Complete EHR/EMR, clinical notes/orders/attachments as full record system.
- Electronic prescriptions.
- Laboratory/imaging information systems.
- Billing, insurance claims, revenue cycle.
- Pharmacy inventory.
- Bed management.
- Autonomous diagnosis or AI-generated triage.
- Full national/international interoperability certification.
- Native iOS/Android applications.
- Advanced clinical decision support.
