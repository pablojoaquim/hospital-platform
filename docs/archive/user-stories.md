# Hospital Management & Patient Flow Platform — User Stories & Acceptance Criteria

**Source:** `Hospital_Platform_TDD_v0.2.md` (HMP-TDD-001, v0.2)  
**Related artifacts:** `product-backlog-epics-and-tasks.md`, `implementation-plan.md`, `product-backlog.csv`  
**Format:** `As a <role>, I want <capability>, so that <outcome/value>` followed by verifiable acceptance criteria.

## Conventions

- **Priority:**
  - `Must` — required for MVP release and acceptance criteria (TDD §22).
  - `Should` — expected in MVP if effort permits; degradable without breaking core safety/isolation.
  - `Could` — nice-to-have within MVP hardening if capacity allows.
  - `Post-MVP` — excluded from MVP scope unless separately approved.
  - `Decision` — governance/policy decision or spike needed before dependent stories can be completed.
- **Personas:**
  - **Platform Administrator** — vendor operator with platform-scoped privileges (separate from tenant clinical access).
  - **Tenant Administrator** — customer admin configuring org, users, queues, devices (not authorized for clinical config unless granted clinical admin permission).
  - **Reception Staff** — registers patients, matches identities, registers emergency arrivals, checks in appointments.
  - **Triage Clinician** — authorized nurse/clinician performing triage and reassessments.
  - **Healthcare Professional** — clinician/doctor calling patients and conducting consultations.
  - **Security / Compliance Officer** — audits access, reviews privacy and policy adherence.
  - **Operations Engineer (SRE/DevOps)** — monitors platform health, outbox, backups, incidents.
  - **Sector Display (device)** — authenticated kiosk displaying public-safe calling information.
  - **Patient** — person receiving care (self-service portal is Post-MVP unless approved).

## Coverage summary

| Epic | Story IDs | Primary TDD acceptance criteria supported |
|---|---|---|
| E0 — Decisions & Design Baselines | US-001 – US-010 (10) | Enabling governance/policy prerequisites |
| E1 — Foundation & Developer Platform | US-011 – US-016 (6) | NFR-003, NFR-007, NFR-008 |
| E2 — Multi-Tenancy & Isolation | US-017 – US-024 (8) | AC-05, AC-14, AC-15, NFR-004 |
| E3 — Authentication & Authorization | US-025 – US-030 (6) | AC-05, AC-15, §13.1–13.2 |
| E4 — Tenant & Organization Admin | US-031 – US-034 (4) | AC-01, AC-02, AC-14 |
| E5 — Global Patient Identity | US-035 – US-040 (6) | AC-03, §5.5, §13.3 |
| E6 — Tenant Patient Records | US-041 – US-046 (6) | AC-03, AC-04, AC-05 |
| E7 — Scheduling & Appointments | US-047 – US-053 (7) | §2.1, §8.7 (foundation), Phase 9 |
| E8 — Emergency Registration & Episodes | US-054 – US-058 (5) | AC-06, §6.9 |
| E9 — Triage Assessments | US-059 – US-064 (6) | AC-07, §6.9 |
| E10 — Queue Management | US-065 – US-072 (8) | AC-08, AC-09, AC-10 |
| E11 — Consultations & Rooms | US-073 – US-075 (3) | AC-11, §6.11 |
| E12 — Displays, Outbox & Real-time | US-076 – US-082 (7) | AC-12, AC-13, §12.2, §10 |
| E13 — Notifications & Background Jobs | US-083 – US-084 (2) | §6.13, §10.4 |
| E14 — Audit, Reporting & Observability | US-085 – US-089 (5) | AC-10, §8.13, §16 |
| E15 — Frontend Workspaces & UX | US-090 – US-093 (4) | §12, NFR-009 |
| E16 — DevOps, Cloud & Compliance | US-094 – US-100 (7) | §14, §13.4, §7.3 |
| E17 — Testing & Release Readiness | US-101 – US-107 (7) | AC-09, AC-13, AC-15, NFR-001/002 |
| E18 — Integrations (Post-MVP) | US-108 – US-109 (2) | Future interoperability |

**Total:** 109 user stories across 19 epics.

---

## E0 — Decisions & Design Baselines

### US-001 — Approve global identity matching and visibility policy
- **Priority:** Decision | **Epic:** E0 | **Tasks:** E0-T2, E0-T3, E5-T3
- **Story:** As a Security / Compliance Officer, I want an approved policy for patient identity matching and minimum visible fields so that cross-tenant identity resolution is lawful and does not leak personal or clinical data.
- **Acceptance criteria:**
  1. Policy document lists exact matching inputs, allowed operators/permissions, confidence tiers, and ambiguous-match handling.
  2. Policy specifies maximum fields returned by `/patient-identities/match` (minimum necessary to resolve local registration).
  3. Policy explicitly forbids returning other tenants' names, MRNs, episodes, or appointments.
  4. Legal basis under applicable health/personal-data law (Argentina Law 25,326 review) is documented and signed off.

### US-002 — Govern identity merges and unmerges
- **Priority:** Decision | **Epic:** E0 | **Tasks:** E0-T4, E5-T8
- **Story:** As a Security / Compliance Officer, I want controlled identity merge/unmerge rules so that mistaken identity links can be safely corrected without corrupting tenant-local records.
- **Acceptance criteria:**
  1. Only explicitly authorized roles may execute or approve merges/unmerges.
  2. Merge and unmerge produce immutable `patient_identity_audit` entries with actor, timestamp, reason, and affected IDs.
  3. Merge never merges clinical histories from different tenants; tenant-local ownership is preserved.
  4. Reversibility/compensation procedure is documented and tested.

### US-003 — Approve triage protocols and queue prioritization rules
- **Priority:** Decision | **Epic:** E0 | **Tasks:** E0-T5, E0-T6, E9-T1, E10-T8
- **Story:** As a Triage Clinician (clinical governance owner), I want approved, versioned triage and queue rules so that clinical priority decisions follow hospital policy rather than unapproved software behavior.
- **Acceptance criteria:**
  1. Initial triage standard/protocol, version identifiers, and effective dates are specified.
  2. Queue eligibility and ordering rules (classification, waiting time, reassessment) are documented.
  3. Roles permitted to modify clinical configuration are explicitly restricted and separate from general tenant admin.
  4. No-response, recall, and timeout behavior is defined and auditable.

### US-004 — Decide scheduling, self-service, and clinical notes MVP boundaries
- **Priority:** Decision | **Epic:** E0 | **Tasks:** E0-T7, E0-T8, E7-T6
- **Story:** As a Product Owner, I want explicit MVP scope decisions on patient self-service, appointment exclusivity, and clinical notes so that delivery does not silently expand into a full EHR.
- **Acceptance criteria:**
  1. Decision recorded on patient self-service portal inclusion (default: Post-MVP).
  2. Exclusive booking resources (professional, room, or both) and conflict policy defined.
  3. Decision recorded on whether MVP stores only workflow metadata or limited clinical notes; scope aligned with §2.2.
  4. OpenAPI and database specification updated to match decisions.

### US-005 — Decide public display ticket format and notification channels
- **Priority:** Decision | **Epic:** E0 | **Tasks:** E0-T9, E0-T10
- **Story:** As a Security / Compliance Officer, I want approved public display ticket rules and notification channels so that public displays and notifications cannot expose PHI.
- **Acceptance criteria:**
  1. Ticket format contains no full names, national IDs, diagnoses, or triage classifications.
  2. Re-identification risk in small/specialized departments is reviewed and mitigations recorded.
  3. MVP notification channels (if any) and PHI-minimization rules are documented.

### US-006 — Select identity provider and Prisma/RLS integration pattern
- **Priority:** Decision | **Epic:** E0 | **Tasks:** E0-T11, E0-T13
- **Story:** As a Technical Lead, I want the OIDC provider and Prisma + PostgreSQL RLS transaction pattern selected so that authentication and tenant isolation are implemented consistently.
- **Acceptance criteria:**
  1. ADR recorded for OIDC provider choice, token/session strategy, and display device auth approach.
  2. ADR/technical design records transaction wrapper setting `app.tenant_id` transaction-locally and DB runtime role restrictions (no BYPASSRLS, not table owner).
  3. Pooling behavior (PgBouncer/session vs transaction mode if used) is evaluated and documented.

### US-007 — Define workload, scale, residency, and RPO/RTO targets
- **Priority:** Decision | **Epic:** E0 | **Tasks:** E0-T16, E16-T1
- **Story:** As an Operations Engineer, I want defined workload, residency, and recovery targets so that AWS infrastructure is sized and configured against measurable requirements.
- **Acceptance criteria:**
  1. Assumptions documented for tenants, sites, peak registrations, concurrent staff, concurrent displays/WS connections, and queue ops/sec.
  2. AWS region/data-residency constraints and cross-border transfer considerations recorded.
  3. Availability target, RPO, and RTO targets approved by business stakeholders.

### US-008 — Approve Database Design Specification
- **Priority:** Must | **Epic:** E0 | **Tasks:** E0-T17
- **Story:** As a Backend Engineer, I want a complete column-level database specification so that migrations and Prisma models implement constraints, RLS, and indexes consistently.
- **Acceptance criteria:**
  1. Specification covers all MVP tables from TDD §6 with types, nullability, defaults, and check constraints.
  2. Composite tenant unique/FK constraints and uniqueness constraints specified per table.
  3. RLS policies and required indexes (TDD §7.1) mapped to every tenant-scoped table.
  4. Retention/soft-delete rules follow §7.3 (no blanket cascading deletes across patient/episode/triage/audit).

### US-009 — Approve domain state machine specification
- **Priority:** Must | **Epic:** E0 | **Tasks:** E0-T18
- **Story:** As a Product Owner, I want explicit state machines for CareEpisode, QueueEntry, Appointment, Consultation, and DisplayDevice so that invalid transitions are rejected consistently.
- **Acceptance criteria:**
  1. Each state machine lists states, allowed transitions, actors/permissions, guards, side effects, and emitted events.
  2. Reassessment, no-response, recall, transfer, cancellation, and correction paths explicitly defined.
  3. Terminal states and irreversibility rules defined.

### US-010 — Approve OpenAPI and error/idempotency contract baseline
- **Priority:** Must | **Epic:** E0 | **Tasks:** E0-T19, E1-T3
- **Story:** As a Frontend Engineer, I want a versioned OpenAPI contract and standard error/idempotency conventions so that UI and API integration is predictable.
- **Acceptance criteria:**
  1. OpenAPI document covers `/api/v1` endpoints in TDD §8 with request/response schemas and auth/permissions.
  2. Success envelope (`data`, `meta.requestId`) and error envelope (`error.code`, `error.message`, `error.requestId`) standardized.
  3. Cross-tenant/nonexistent resource responses defined to avoid existence leakage.
  4. `Idempotency-Key` behavior defined for registration, booking, reschedule, and emergency registration.

---

## E1 — Foundation & Developer Platform

### US-011 — Run modular monolith processes from one codebase
- **Priority:** Must | **Epic:** E1 | **Tasks:** E1-T1, E1-T2, E1-T3, E1-T4, E1-T5
- **Story:** As an Operations Engineer, I want separate API, WebSocket, and worker entrypoints from a single codebase so that each process type can be scaled and deployed independently.
- **Acceptance criteria:**
  1. `api`, `websocket`, and `worker` processes build and start independently from shared modules.
  2. Each exposes liveness/readiness health checks that verify required dependencies without leaking secrets.
  3. Processes handle SIGTERM/SIGINT gracefully (stop accepting work, drain/close connections, exit cleanly).

### US-012 — Validate requests and return consistent API errors
- **Priority:** Must | **Epic:** E1 | **Tasks:** E1-T3, E1-T10
- **Story:** As a Frontend Engineer, I want schema-validated requests and consistent error envelopes so that client error handling is reliable.
- **Acceptance criteria:**
  1. Bodies, params, and query strings validated via Zod/Fastify schemas; invalid input returns 400 with standardized `error` object.
  2. Responses include correlation/request ID in `meta.requestId` or `error.requestId`.
  3. Unexpected errors return 500 without stack traces, SQL, or PHI.

### US-013 — Correlate logs and events end-to-end without PHI
- **Priority:** Must | **Epic:** E1 | **Tasks:** E1-T7, E1-T8
- **Story:** As an Operations Engineer, I want structured JSON logs with correlation IDs and no PHI so that incidents can be traced safely.
- **Acceptance criteria:**
  1. Every request/job/outbox dispatch carries a correlation ID propagated through service calls.
  2. Automated log-scrubbing checks reject or redact configured sensitive fields (names, identifiers, contact values, tokens).
  3. Configuration validated at startup; invalid/missing required secrets cause fail-fast startup.

### US-014 — Enforce module boundaries in code
- **Priority:** Must | **Epic:** E1 | **Tasks:** E1-T10
- **Story:** As a Backend Engineer, I want enforced module boundaries so that modules own their tables and business rules.
- **Acceptance criteria:**
  1. Cross-module interactions use exported application interfaces/services rather than direct table mutations.
  2. Lint/architecture check (or documented CI check) flags cross-module internal imports.
  3. Domain types and shared contracts live in `packages/domain` and `packages/contracts` without circular dependencies.

### US-015 — Run local development environment reproducibly
- **Priority:** Should | **Epic:** E1 | **Tasks:** E1-T6, E1-T11
- **Story:** As a Developer, I want Docker Compose for Postgres/Redis and seed scripts so that I can run and test the platform locally.
- **Acceptance criteria:**
  1. One documented command starts local DB, cache, and runs migrations/seeds.
  2. Seed data is synthetic only (no real patient data) and includes two distinct tenants for isolation testing.
  3. README/runbook documents running tests, migrations, and all three processes.

### US-016 — Enforce automated CI quality gates
- **Priority:** Must | **Epic:** E1 | **Tasks:** E1-T9, E16-T3
- **Story:** As a Technical Lead, I want CI gates for lint, types, tests, migrations, and security scans so that broken or insecure changes cannot merge.
- **Acceptance criteria:**
  1. PR pipeline runs lint, strict typecheck, unit tests, and build; failure blocks merge.
  2. CI includes dependency vulnerability scanning, secret scanning, and container image scanning before deploy.
  3. Migration validation runs against a clean database in CI.

---

## E2 — Multi-Tenancy & Isolation

### US-017 — Isolate tenant data at the database layer via RLS
- **Priority:** Must | **Epic:** E2 | **Tasks:** E2-T3, E2-T4, E2-T5
- **Story:** As a Security / Compliance Officer, I want PostgreSQL Row Level Security enforced on every tenant-scoped table so that cross-tenant reads and writes fail even if application filters are missed.
- **Acceptance criteria:**
  1. All tenant-scoped tables have `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` plus `USING` and `WITH CHECK` policies on `tenant_id`.
  2. Runtime DB role is not table owner and does not have `BYPASSRLS`.
  3. `app.tenant_id` is set transaction-locally (`set_config(..., true)`) so context never leaks to subsequent pooled connections.
  4. Integration tests connect with the application DB role and prove cross-tenant SELECT/INSERT/UPDATE/DELETE are denied or return zero rows.

### US-018 — Prevent cross-tenant foreign key references
- **Priority:** Must | **Epic:** E2 | **Tasks:** E2-T6
- **Story:** As a Backend Engineer, I want composite `(tenant_id, ...)` foreign keys so that a record can never reference another tenant's patient, episode, room, or sector.
- **Acceptance criteria:**
  1. Tenant-scoped relationships (e.g., `care_episodes` → `tenant_patients`, `sites` → `hospitals`, `rooms` → `sectors`) enforce composite FKs including `tenant_id`.
  2. Attempting to insert an episode for Tenant A with Tenant B's `tenant_patient_id` fails with a constraint violation.
  3. No blanket `ON DELETE CASCADE` from patient/episode/triage/audit records that bypasses retention rules.

### US-019 — Resolve tenant context only from authenticated membership
- **Priority:** Must | **Epic:** E2 | **Tasks:** E2-T1, E2-T2, E2-T7
- **Story:** As a Security / Compliance Officer, I want tenant context derived from authenticated identity and verified membership so that client-supplied tenant IDs cannot grant access.
- **Acceptance criteria:**
  1. Tenant selection (header/hostname/selector) is validated against active `user_tenant_memberships` and tenant `ACTIVE` status.
  2. Inactive/suspended tenant or inactive membership rejects tenant-scoped requests (401/403 or 404 without leakage).
  3. Client-supplied `tenant_id` in body or query cannot override authenticated context.

### US-020 — Scope caches, storage paths, and events by tenant
- **Priority:** Must | **Epic:** E2 | **Tasks:** E2-T8, E2-T9, E2-T10
- **Story:** As a Security / Compliance Officer, I want tenant namespaces for Redis keys, S3 keys, events, and WebSocket rooms so that non-DB layers respect isolation.
- **Acceptance criteria:**
  1. Cache keys include `tenant:{tenantId}` prefix enforced by a shared key-builder utility.
  2. S3 object keys include `tenant/{tenantId}/...` and presigned URLs are generated only after server-side tenant/permission checks.
  3. Outbox events carry `tenant_id`; WebSocket rooms include tenant ID and sector ID.

### US-021 — Separate platform administration from tenant clinical access
- **Priority:** Must | **Epic:** E2 | **Tasks:** E2-T11, E3-T4
- **Story:** As a Security / Compliance Officer, I want platform administration privileges separated from tenant roles so that platform operators cannot casually browse tenant clinical records.
- **Acceptance criteria:**
  1. Platform roles and tenant roles are stored/validated distinctly; platform role grants no implicit tenant clinical permissions.
  2. Any explicitly authorized cross-tenant/platform support action is permission-gated and written to audit logs.
  3. UI and API do not expose tenant clinical data to users lacking tenant membership/permissions.

### US-022 — Hide existence of other tenants' resources
- **Priority:** Must | **Epic:** E2 | **Tasks:** E2-T7, E3-T6
- **Story:** As a Security / Compliance Officer, I want cross-tenant lookups to behave like nonexistent resources so that attackers cannot enumerate records across tenants.
- **Acceptance criteria:**
  1. Fetching `/patients/{id}`, `/care-episodes/{id}`, `/appointments/{id}` with another tenant's UUID returns `404 RESOURCE_NOT_FOUND` (identical body shape to nonexistent UUID).
  2. List/search endpoints never return counts or metadata revealing another tenant's records.

### US-023 — Keep transactions and idempotency tenant-safe
- **Priority:** Must | **Epic:** E2 | **Tasks:** E2-T3, E2-T7
- **Story:** As a Backend Engineer, I want tenant-scoped idempotency keys and transaction boundaries so that retries cannot collide across tenants or partially commit cross-tenant state.
- **Acceptance criteria:**
  1. Idempotency records (or keys) are scoped by `tenant_id` + command type + key.
  2. Reusing the same `Idempotency-Key` with a different payload returns a conflict error (e.g., 409) rather than silently succeeding with wrong data.
  3. Multi-entity writes run inside a single tenant-context transaction.

### US-024 — Onboard multiple tenants on shared infrastructure
- **Priority:** Must | **Epic:** E2 | **Tasks:** E2-T12, E4-T9
- **Story:** As a Platform Administrator, I want multiple tenants to run safely on the same deployment so that we achieve SaaS cost efficiency without compromising isolation.
- **Acceptance criteria:**
  1. Second tenant can be provisioned with zero code changes and zero additional application deployments.
  2. Identical resource codes (hospital code, MRN, ticket number) in two tenants coexist without collision.
  3. Automated isolation test suite passes for every tenant-scoped table and resource family (AC-15).

---

## E3 — Authentication, Authorization & RBAC

### US-025 — Authenticate staff via OIDC
- **Priority:** Must | **Epic:** E3 | **Tasks:** E3-T1, E3-T2
- **Story:** As a Staff User, I want to sign in through the organization's identity provider so that my credentials are managed securely and centrally.
- **Acceptance criteria:**
  1. Login, callback, logout, and token/session expiry implemented via OIDC/OAuth2; application does not implement custom password storage.
  2. Users mapped by `identity_provider_subject` to local `users` records; unknown/suspended users rejected.
  3. Tokens are never logged or placed in URLs.

### US-026 — Manage users and memberships within my tenant
- **Priority:** Must | **Epic:** E3 | **Tasks:** E3-T3, E3-T7, E3-T8
- **Story:** As a Tenant Administrator, I want to invite, deactivate, and manage users in my tenant so that only authorized staff can access our workflows.
- **Acceptance criteria:**
  1. `GET /users`, `POST /users`, `PATCH /users/{userId}`, `GET /users/me` operate strictly within current tenant scope.
  2. Deactivating membership immediately prevents access to that tenant on subsequent requests.
  3. Unique `(tenant_id, user_id)` prevents duplicate memberships; user creation/invitation is audited.

### US-027 — Assign tenant-scoped roles and permissions
- **Priority:** Must | **Epic:** E3 | **Tasks:** E3-T4, E3-T5, E3-T7, E3-T8
- **Story:** As a Tenant Administrator, I want to assign roles to users for my tenant so that each staff member gets only the permissions their job requires.
- **Acceptance criteria:**
  1. Roles and permissions can be listed and role assignments updated (`GET/POST /roles`, `PUT /users/{userId}/roles`).
  2. Permissions describe actions/resources (e.g., `patient.read`, `triage.assess`, `queue.call`), not just UI pages.
  3. Role assignments apply only to the target tenant and do not affect a user's roles in another tenant.
  4. Role/permission changes emit audit log entries.

### US-028 — Enforce server-side permissions on every protected endpoint
- **Priority:** Must | **Epic:** E3 | **Tasks:** E3-T6, E3-T11
- **Story:** As a Security / Compliance Officer, I want authorization enforced server-side on every request so that hiding UI buttons is never the only access control.
- **Acceptance criteria:**
  1. Every non-public endpoint declares required permission(s) and checks tenant context and permissions before executing business logic.
  2. Missing permission returns 403 with standard error envelope and correlation ID; unauthorized denial is auditable/logged (metric without PHI).
  3. Tests verify all listed permissions in TDD §13.2 (`patient.read`, `patient.create`, `patient.identity.match`, `triage.assess`, `triage.amend`, `queue.call`, `queue.transfer`, `consultation.start`, `tenant.configuration.update`, `display.device.manage`).

### US-029 — Require MFA for privileged roles where supported
- **Priority:** Should | **Epic:** E3 | **Tasks:** E3-T9
- **Story:** As a Security / Compliance Officer, I want MFA required for privileged roles so that administrative and clinical configuration accounts are better protected.
- **Acceptance criteria:**
  1. Privileged role set is configurable (platform admin, tenant admin, clinical config admin).
  2. Authentication flow enforces MFA assurance/policy via OIDC provider for those roles (or documented provider configuration verification).
  3. Account recovery does not bypass MFA for privileged accounts without policy-approved procedure.

### US-030 — Authenticate sector display devices separately
- **Priority:** Must | **Epic:** E3 | **Tasks:** E3-T10, E12-T7
- **Story:** As a Security / Compliance Officer, I want displays to use dedicated device credentials so that a compromised screen does not expose user sessions or non-display APIs.
- **Acceptance criteria:**
  1. Display devices authenticate with revocable device credentials, not staff user passwords/tokens.
  2. Device credentials allow only display snapshot, heartbeat, and display-scoped realtime subscriptions.
  3. Revoked device credentials are rejected on both HTTP and WebSocket connections.

---

## E4 — Tenant & Organization Administration

### US-031 — Provision and manage tenant lifecycle
- **Priority:** Must | **Epic:** E4 | **Tasks:** E4-T1, E4-T2
- **Story:** As a Platform Administrator, I want to create, suspend, activate, and close tenants so that customer onboarding and commercial lifecycle are controlled.
- **Acceptance criteria:**
  1. Platform administration API supports tenant creation and status changes (`PENDING`, `ACTIVE`, `SUSPENDED`, `CLOSED`) with separate platform privileges.
  2. Tenant creation initializes default settings/timezone/locale and an initial tenant admin invitation/membership path.
  3. Suspending a tenant blocks its users' access to tenant-scoped clinical/operational endpoints and is audited.
  4. `GET /tenants/current` returns current tenant profile only to its members.

### US-032 — Configure tenant settings
- **Priority:** Must | **Epic:** E4 | **Tasks:** E4-T1
- **Story:** As a Tenant Administrator, I want to view and update permitted tenant configuration so that operational defaults match our organization.
- **Acceptance criteria:**
  1. `GET/PATCH /tenants/current/configuration` requires `tenant.configuration.update` for writes.
  2. Timezone and default locale validate against supported values; invalid payloads return 400.
  3. Clinical configuration changes are not permitted through general tenant settings without specific clinical-config authorization.

### US-033 — Manage hospital structure hierarchy
- **Priority:** Must | **Epic:** E4 | **Tasks:** E4-T3, E4-T4, E4-T5, E4-T6
- **Story:** As a Tenant Administrator, I want to create and maintain hospitals, sites, sectors, and rooms so that the platform reflects our physical and operational structure.
- **Acceptance criteria:**
  1. CRUD endpoints exist per TDD §8.3 for `/hospitals`, `/sites`, `/sectors`, `/rooms` with permission checks and audit.
  2. Codes are unique within their parent scope (e.g., hospital code per tenant, site code per hospital) and names/codes validated.
  3. Child records cannot reference a parent belonging to another tenant (enforced by composite FKs and service validation).
  4. Hierarchy supports multiple hospitals and sites per tenant (TDD §3.1).

### US-034 — Navigate organization context in staff UI
- **Priority:** Must | **Epic:** E4 | **Tasks:** E4-T8, E15-T1
- **Story:** As a Staff User, I want the current tenant, hospital, and sector clearly visible in the UI so that I never operate in the wrong context.
- **Acceptance criteria:**
  1. App shell displays active tenant and selected hospital/sector context persistently.
  2. Switching hospital/sector context updates available queues, rooms, and pending lists accordingly.
  3. Users only see hospitals/sectors belonging to their active tenant and permitted scope.

---

## E5 — Global Patient Identity

### US-035 — Match a patient identity safely without exposing other tenants' data
- **Priority:** Must | **Epic:** E5 | **Tasks:** E5-T3, E5-T4, E5-T10
- **Story:** As a Reception Staff member with `patient.identity.match` permission, I want to match a person against global identity using authorized identifiers so that I can link to an existing person without becoming a directory of other hospitals' patients.
- **Acceptance criteria:**
  1. `POST /patient-identities/match` requires `patient.identity.match` and active tenant membership.
  2. Exact matching on sensitive identifiers uses encrypted values + keyed HMAC lookup tokens (where approved), never unsalted hashes or plaintext logs.
  3. Match response returns only approved minimum fields (e.g., `globalPatientId`, match outcome, minimal confirmation attributes allowed by policy).
  4. Response never includes other tenants' names, MRNs, hospital names, episodes, or appointments.
  5. Every match attempt (hit or miss) is recorded in `patient_identity_audit` without unnecessary plaintext identifiers.

### US-036 — Handle ambiguous identity matches via review
- **Priority:** Must | **Epic:** E5 | **Tasks:** E5-T4, E5-T7, E0-T2
- **Story:** As a Reception Staff member, I want ambiguous identity matches routed to manual review so that two different people are never silently linked to one identity.
- **Acceptance criteria:**
  1. Multiple plausible candidates or low-confidence demographic matches return an `AMBIGUOUS`/manual-review-required outcome, not automatic selection.
  2. Operator cannot force-create/override ambiguous match without specific authorized review permission/policy.
  3. Reconciliation case can be opened via `POST /patient-identities/{id}/reconciliation-cases` and tracked to resolution with audit.
  4. While under review, workflow either holds patient creation or creates a clearly flagged unverified local flow per policy (no silent merge).

### US-037 — Create a new global identity through controlled workflow
- **Priority:** Must | **Epic:** E5 | **Tasks:** E5-T1, E5-T2, E5-T5
- **Story:** As a Reception Staff member, I want a new global identity created only after a safe match decision so that duplicate global identities are minimized.
- **Acceptance criteria:**
  1. `POST /patient-identities` requires authorization, idempotency key, and passes matching pre-checks per policy.
  2. `global_patients` stores names and nullable `birth_date`; name + DOB is never used as a unique key.
  3. Duplicate submission with same idempotency key returns original result without creating another `GlobalPatient`.
  4. `identity_status` defaults to `ACTIVE` (or policy-defined initial state) and creation is audited.

### US-038 — Manage and verify patient identifiers
- **Priority:** Must | **Epic:** E5 | **Tasks:** E5-T2, E5-T6
- **Story:** As a Reception Staff member, I want to add and verify a patient's identifiers (e.g., DNI, passport) with issuer context so that identity matching respects issuer/country boundaries.
- **Acceptance criteria:**
  1. `POST /patient-identities/{id}/identifiers` validates `identifier_type`, `value`, optional `issuer_country` (char(2)), and `issuer`.
  2. Stored `value_ciphertext` is encrypted at application/KMS envelope level (or approved mechanism) and `lookup_token` uses HMAC.
  3. Uniqueness constraints (if enabled) apply only on approved `(identifier_type, issuer_country, issuer, lookup_token)` combinations — never globally on raw identifier value alone.
  4. `verification_status` transitions (`UNVERIFIED`, `VERIFIED`, `REJECTED`) set `verified_at` appropriately and write audit entries.

### US-039 — Protect global identity from enumeration and abuse
- **Priority:** Must | **Epic:** E5 | **Tasks:** E5-T10, E5-T11, E17-T7
- **Story:** As a Security / Compliance Officer, I want rate limits, permission checks, and abuse monitoring on identity matching so that the endpoint cannot be used as a global patient directory.
- **Acceptance criteria:**
  1. Identity match and creation endpoints are rate-limited per user/tenant/IP and monitored for abnormal query volume.
  2. Users without `patient.identity.match` receive 403; cross-tenant identifier probing yields only minimum allowed output.
  3. Threat model tests for identity enumeration, collision, and malicious merge are implemented in CI/security suite.

### US-040 — Link identity history through controlled merge audit
- **Priority:** Should | **Epic:** E5 | **Tasks:** E5-T8
- **Story:** As an authorized Identity Reviewer, I want approved merges to link records via `merged_into_id` with audit so that identity corrections are traceable.
- **Acceptance criteria:**
  1. Merged identity moves to `MERGED` status with `merged_into_id` referencing surviving identity (self-reference validated to prevent cycles).
  2. Tenant-local `TenantPatient` ownership is not automatically shared across tenants; local links handled per approved policy.
  3. Merge/unmerge events write full audit entries (actor, reason, timestamp, before/after references).

---

## E6 — Tenant Patient Records

### US-041 — Create a local patient record linked to a global identity
- **Priority:** Must | **Epic:** E6 | **Tasks:** E6-T1, E6-T3
- **Story:** As a Reception Staff member, I want to register a patient in my tenant linked to their global identity so that our hospital maintains its own patient record and MRN.
- **Acceptance criteria:**
  1. `POST /patients` creates `tenant_patients` with `tenant_id`, `global_patient_id`, local `medical_record_number`, status, and `registered_at`.
  2. Default uniqueness enforced: `(tenant_id, global_patient_id)` and `(tenant_id, medical_record_number)`; duplicate local creation returns existing record or clear conflict per policy.
  3. Creation of `TenantPatient` is tenant-isolated; clinical/operational records reference `TenantPatient`, never `GlobalPatient` directly.
  4. Idempotency key prevents duplicate local patient records on client retries.

### US-042 — Recover safely when global identity creation succeeds but local creation fails
- **Priority:** Must | **Epic:** E6 | **Tasks:** E6-T8, E6-T9
- **Story:** As a Reception Staff member, I want registration failures between global identity and local patient creation handled gracefully so that retries do not create orphaned duplicate identities.
- **Acceptance criteria:**
  1. Global identity creation and local `TenantPatient` creation are designed to minimize split-brain states (or wrapped in a single DB transaction when same DB; otherwise documented compensating/idempotent resume flow).
  2. Retrying with the same idempotency key resumes/reuses the already-created global identity and completes local registration.
  3. Partial failures are logged with correlation ID and surfaced to the operator with a safe retry action.

### US-043 — Search and view local patients only
- **Priority:** Must | **Epic:** E6 | **Tasks:** E6-T5, E6-T4
- **Story:** As a Reception Staff member with `patient.read`, I want to search and view patients registered in my tenant so that I can find local records quickly.
- **Acceptance criteria:**
  1. `GET /patients` searches only `tenant_patients` for current tenant using indexed/approved search fields (never unbounded scan in production).
  2. Search requires `patient.read` and supports pagination with consistent response metadata.
  3. `GET /patients/{patientId}` returns local record details; another tenant's patient ID returns 404.
  4. Sub-resources `GET /patients/{patientId}/episodes` and `/appointments` return only current tenant's records for that local patient.

### US-044 — Update permitted local attributes and contacts
- **Priority:** Must | **Epic:** E6 | **Tasks:** E6-T2, E6-T4
- **Story:** As a Reception Staff member, I want to update local contact details and preferences for a patient so that our hospital can reach them appropriately.
- **Acceptance criteria:**
  1. `PATCH /patients/{patientId}` updates only permitted local attributes; global identity fields are not silently overwritten through local patient update.
  2. `patient_contacts` are stored per tenant (`tenant_id`, `tenant_patient_id`), with sensitive values encrypted where appropriate.
  3. Contact verification timestamps and audit metadata recorded; cross-tenant `tenant_patient_id` rejected by FK and RLS.

### US-045 — Complete reception patient registration in UI
- **Priority:** Must | **Epic:** E6 | **Tasks:** E6-T6, E15-T3
- **Story:** As a Reception Staff member, I want a step-by-step registration UI (search → match → confirm/create) so that I can register patients accurately without accidentally duplicating charts.
- **Acceptance criteria:**
  1. UI guides operator through local search and global match request, clearly presenting new vs matched vs ambiguous outcomes.
  2. High-impact/irreversible actions (creating new global identity when candidates exist) require explicit confirmation per policy.
  3. Retrying after a network timeout sends the same `Idempotency-Key` and shows final result without creating duplicates.
  4. Current tenant context is visible throughout registration.

### US-046 — Audit patient registration and updates
- **Priority:** Must | **Epic:** E6 | **Tasks:** E6-T9, E14-T2
- **Story:** As a Security / Compliance Officer, I want all patient record creations and updates audited so that patient data access/modification is accountable.
- **Acceptance criteria:**
  1. Local patient create/update and identity match events write `audit_logs` with actor, tenant, action, resource ID, outcome, timestamp, correlation ID.
  2. Audit records do not duplicate full clinical notes or plaintext national identifiers in metadata.
  3. Clinical records are corrected via explicit status/correction workflows rather than silent hard deletion.

---

## E7 — Scheduling & Appointments

### US-047 — Configure professional schedules and exceptions
- **Priority:** Must | **Epic:** E7 | **Tasks:** E7-T1, E7-T2
- **Story:** As a Tenant Administrator (scheduling admin), I want to define weekly schedules and dated exceptions (holidays, leave, extra sessions) so that availability reflects real operating hours.
- **Acceptance criteria:**
  1. Schedules capture `professional_id`, optional `sector_id`/`room_id`, weekday, start/end times, `valid_from`/`valid_to`, `timezone`, and `status`.
  2. `schedule_exceptions` support `UNAVAILABLE` and `ADDITIONAL_AVAILABILITY` with `exception_date` and optional `start_at`/`end_at` windows.
  3. Availability calculation applies timezone and daylight-saving transition rules explicitly rather than naive UTC offsets.
  4. Schedules reference only tenant-local professionals/sectors/rooms.

### US-048 — Search available appointment slots
- **Priority:** Must | **Epic:** E7 | **Tasks:** E7-T3, E7-T5
- **Story:** As a Reception Staff member, I want to search available slots by sector, professional, and date range so that I can offer patients valid times.
- **Acceptance criteria:**
  1. `GET /appointments/availability` computes slots from schedules + exceptions minus active appointments.
  2. Results respect tenant, sector, professional, room availability, and configured slot duration/interval.
  3. Unavailable/inactive professionals or past timestamps are excluded.

### US-049 — Book an appointment without double-booking resources
- **Priority:** Must | **Epic:** E7 | **Tasks:** E7-T4, E7-T5, E7-T6
- **Story:** As a Reception Staff member, I want to book appointments atomically with conflict protection so that two patients cannot be booked into the same exclusive resource at the same time.
- **Acceptance criteria:**
  1. `POST /appointments` validates local `tenant_patient_id`, professional, sector, optional room, and time window.
  2. Overlap prevention is enforced by database constraint or transaction-safe reservation logic (not check-then-insert outside lock/transaction).
  3. Concurrent booking attempts for the same exclusive slot result in exactly one success and one conflict error (409).
  4. `Idempotency-Key` header returns original booking on retry with identical payload.
  5. Booking writes audit entry and outbox event `AppointmentBooked` in the same transaction.

### US-050 — Cancel or reschedule an appointment
- **Priority:** Must | **Epic:** E7 | **Tasks:** E7-T4, E7-T5
- **Story:** As a Reception Staff member, I want to cancel or reschedule appointments so that slot capacity is freed or moved according to patient needs.
- **Acceptance criteria:**
  1. `POST /appointments/{id}/cancel` sets status `CANCELLED` from allowed non-terminal states and emits `AppointmentCancelled`.
  2. `POST /appointments/{id}/reschedule` validates new slot availability and updates time atomically with conflict checks and audit.
  3. Cancelling or rescheduling another tenant's appointment returns 404.
  4. Already completed or already cancelled appointments reject conflicting transitions per state machine.

### US-051 — Check in a scheduled patient
- **Priority:** Must | **Epic:** E7 | **Tasks:** E7-T4, E7-T5, E8-T3
- **Story:** As a Reception Staff member, I want to check in patients with scheduled appointments so that arrival is recorded and the care workflow can proceed.
- **Acceptance criteria:**
  1. `POST /appointments/{id}/check-in` transitions appointment to `CHECKED_IN` and records timestamp/audit.
  2. Check-in links or creates the appropriate care workflow per approved policy while keeping appointments and emergency queues as separate domains (ADR-015).
  3. Repeat check-in is idempotent (returns current checked-in state or clear already-checked-in response without duplicate episodes).

### US-052 — View appointment lists and details
- **Priority:** Must | **Epic:** E7 | **Tasks:** E7-T5, E7-T7
- **Story:** As a Reception Staff member or Professional, I want to view appointment schedules and details so that daily sessions are organized.
- **Acceptance criteria:**
  1. `GET /appointments` and `GET /appointments/{id}` enforce tenant scope, permission checks, and filters (date, professional, sector, status).
  2. Staff scheduling UI supports availability lookup, booking, cancel, reschedule, and check-in.
  3. Listing is paginated and uses indexes on `(tenant_id, professional_id, scheduled_start_at)`.

### US-053 — Let patients self-book via portal (Post-MVP)
- **Priority:** Post-MVP | **Epic:** E7 | **Tasks:** E7-T8, E15-T11
- **Story:** As a Patient, I want to book, view, and cancel my own appointments in a secure portal so that I do not need to call reception.
- **Acceptance criteria:**
  1. Patient authenticates via patient identity flow and can only access appointments linked to their own identity.
  2. Portal respects tenant policies for cancellation lead time and confirmation.
  3. All booking/cancellation concurrency and idempotency rules match staff booking rules.

---

## E8 — Emergency Registration & Care Episodes

### US-054 — Register an emergency arrival and create an episode
- **Priority:** Must | **Epic:** E8 | **Tasks:** E8-T3, E8-T6, E8-T7
- **Story:** As a Reception Staff member, I want to register an emergency arrival and immediately open a care episode so that the patient enters triage/care flow without delay.
- **Acceptance criteria:**
  1. `POST /emergency/registrations` requires authentication, tenant scope, and registration permission.
  2. Resolves/creates local `TenantPatient` (per approved identity flow) and creates `CareEpisode` with hospital/site/sector, unique tenant-local `episode_number`, `episode_type` (`EMERGENCY`), `opened_at`, `arrival_source`, and initial status (`REGISTERED` or `WAITING_FOR_TRIAGE` per workflow).
  3. Episode + audit + outbox `CareEpisodeCreated` commit in the same transaction (or documented consistent local transaction boundary).
  4. Idempotency key ensures a retried submission never creates two active episodes for the same arrival request.

### US-055 — Enforce valid CareEpisode state transitions
- **Priority:** Must | **Epic:** E8 | **Tasks:** E8-T2, E8-T5
- **Story:** As a Healthcare Professional, I want episode statuses to change only through valid domain transitions so that patient flow status is trustworthy.
- **Acceptance criteria:**
  1. Allowed statuses include `REGISTERED`, `WAITING_FOR_TRIAGE`, `TRIAGE_IN_PROGRESS`, `WAITING_FOR_CARE`, `IN_CONSULTATION`, `UNDER_OBSERVATION`, `REFERRED`, `DISCHARGED`, `CANCELLED`.
  2. Invalid transitions (e.g., `CLOSED/DISCHARGED` directly to `IN_CONSULTATION` without reopening workflow, or transition skipping required guards) are rejected with 409/domain error and audited.
  3. `close`, `refer`, and `observation` endpoints (`/care-episodes/{id}/close`, `/refer`, `/observation`) enforce guards and set `closed_at` when closed/discharged.
  4. Every transition records actor, timestamp, and previous/new status in audit trail.

### US-056 — Search and view care episodes
- **Priority:** Must | **Epic:** E8 | **Tasks:** E8-T4
- **Story:** As a Triage Clinician or Reception Staff member, I want to search and filter care episodes by sector, status, and time so that I can see current patient flow.
- **Acceptance criteria:**
  1. `GET /care-episodes` supports tenant-scoped filtering (sector, status, episode number, opened date range) with pagination.
  2. `GET /care-episodes/{id}` returns episode detail only within current tenant (404 cross-tenant).
  3. Queries use indexes `(tenant_id, status, opened_at)` and `(tenant_id, tenant_patient_id, opened_at DESC)`.

### US-057 — Prevent duplicate simultaneous open episodes per policy
- **Priority:** Should | **Epic:** E8 | **Tasks:** E8-T3, E8-T9
- **Story:** As a Reception Staff member, I want the system to warn or prevent duplicate open episodes for the same patient according to policy so that a person is not processed twice in parallel unintentionally.
- **Acceptance criteria:**
  1. Policy-defined uniqueness rule for active/open episodes per tenant patient (e.g., partial unique index or transactional check) is implemented.
  2. When duplicates are disallowed, concurrent requests cannot both create an open episode.
  3. When policy allows a second episode (e.g., separate sector), system flags existing open episode to the operator.

### US-058 — Keep clinical history tenant-local on episodes
- **Priority:** Must | **Epic:** E8 | **Tasks:** E8-T1, E8-T9
- **Story:** As a Healthcare Professional, I want episodes and their triage/consultation history scoped to my tenant so that another hospital's episodes are never visible to us.
- **Acceptance criteria:**
  1. All episode child records (assessments, queue entries, consultations) carry/enforce `tenant_id` matching the episode.
  2. A patient having a `TenantPatient` in Tenant A and Tenant B shows completely separate episode histories in each tenant.
  3. Cross-tenant isolation tests cover all episode-related endpoints.

---

## E9 — Triage Assessments

### US-059 — List episodes awaiting triage
- **Priority:** Must | **Epic:** E9 | **Tasks:** E9-T3, E9-T7
- **Story:** As a Triage Clinician, I want to see a prioritized list of patients pending triage in my sector so that I know who needs assessment next.
- **Acceptance criteria:**
  1. `GET /triage/pending` returns tenant-scoped episodes in triage-awaiting states for authorized sectors, ordered by arrival/pending policy.
  2. Only users with triage permission (or approved read permission) can access pending triage data.
  3. UI shows waiting time and status without requiring color alone to convey urgency.

### US-060 — Record an initial triage assessment
- **Priority:** Must | **Epic:** E9 | **Tasks:** E9-T2, E9-T3, E9-T4
- **Story:** As a Triage Clinician with `triage.assess`, I want to record a structured triage assessment under the active protocol so that clinical urgency is documented and versioned.
- **Acceptance criteria:**
  1. `POST /care-episodes/{id}/triage-assessments` requires `triage.assess` and records `protocol_id`, `protocol_version`, `classification`, `assessed_at`, and `assessed_by` (from authenticated user/professional context, not arbitrary client spoofing).
  2. Only active/effective protocols for the tenant can be used; expired/inactive protocol versions are rejected for new assessments unless explicitly permitted.
  3. Creating assessment updates episode state (e.g., `TRIAGE_IN_PROGRESS` → `WAITING_FOR_CARE` or reassessment flow) via domain transition and writes audit + outbox `PatientTriaged` in the same transaction.
  4. Assessment history endpoint `GET /care-episodes/{id}/triage-assessments` returns assessments ordered by `assessed_at DESC` (or chronological option) with original preserved.

### US-061 — Reassess a patient by superseding prior assessment
- **Priority:** Must | **Epic:** E9 | **Tasks:** E9-T5, E9-T6
- **Story:** As a Triage Clinician, I want to reassess a patient whose condition changes so that updated urgency is recorded without erasing clinical history.
- **Acceptance criteria:**
  1. New assessment links via `supersedes_assessment_id` to the prior assessment being replaced.
  2. Prior assessments remain immutable; no update/overwrite of historical `classification`, `notes`, or `assessed_by` is allowed from application endpoints.
  3. Reassessment triggers re-evaluation of queue eligibility/ordering per approved rules and records resulting queue decision/audit.

### US-062 — Amend or correct a triage assessment with permission
- **Priority:** Must | **Epic:** E9 | **Tasks:** E9-T3, E9-T5, E9-T9
- **Story:** As a Triage Clinician with `triage.amend`, I want to submit a formal amendment/correction to an assessment so that documentation errors are corrected transparently.
- **Acceptance criteria:**
  1. `POST /triage-assessments/{id}/amendments` requires `triage.amend` and a non-empty reason/correction payload.
  2. Amendment creates a new version/record referencing the original; original record is never deleted or silently mutated.
  3. Audit log records original assessment ID, amendment ID, actor, timestamp, and reason.
  4. Users without `triage.amend` receive 403.

### US-063 — Restrict clinical notes visibility and retention
- **Priority:** Must | **Epic:** E9 | **Tasks:** E9-T2, E14-T2
- **Story:** As a Security / Compliance Officer, I want triage notes protected by clinical access policy and excluded from logs/events so that sensitive free-text clinical data is not overexposed.
- **Acceptance criteria:**
  1. Triage `notes` returned only to roles authorized by clinical access policy (not reception-only or public displays).
  2. Outbox payloads (`PatientTriaged`) contain minimal identifiers/classification reference needed by consumers — never full notes or patient names.
  3. Audit metadata avoids copying full free-text clinical notes.

### US-064 — Evaluate queue eligibility from approved rules
- **Priority:** Must | **Epic:** E9 | **Tasks:** E9-T6, E9-T8
- **Story:** As a Product Owner (clinical workflow owner), I want triage classification mapped to queue eligibility by versioned configuration so that patients enter the right queues automatically under hospital-approved rules.
- **Acceptance criteria:**
  1. Queue eligibility mapping is driven by approved configuration referencing protocol version and classification.
  2. The platform executes configured workflow rules and never autonomously diagnoses or invents classifications.
  3. Failed eligibility (no matching queue/rule) leaves clear status and operator action required rather than silently dropping the patient.

---

## E10 — Queue Management

### US-065 — Configure queues for sectors
- **Priority:** Must | **Epic:** E10 | **Tasks:** E10-T1, E10-T4
- **Story:** As a Tenant Administrator (with appropriate config permissions), I want to create and configure queues per sector so that departments can organize waiting lines by workflow.
- **Acceptance criteria:**
  1. `POST /queues`, `GET /queues`, `GET /queues/{id}` manage queues bound to `tenant_id` and `sector_id`.
  2. Queue configuration includes name/code, queue type, status, eligible episode types, allowed triage classifications, call/recall/no-response policy, ticket format, display behavior, and operating hours (`configuration_version` tracked).
  3. Clinical classification eligibility changes require clinical-config authorization where applicable; all config changes are audited with version increment.

### US-066 — Add eligible episodes to a queue with priority snapshot
- **Priority:** Must | **Epic:** E10 | **Tasks:** E10-T5, E10-T8, E10-T9
- **Story:** As the Queue Service (triggered by triage or authorized staff), I want eligible episodes added to a queue with a ticket number and priority/rule snapshot so that ordering is explainable historically.
- **Acceptance criteria:**
  1. `POST /queues/{id}/entries` validates episode is in an eligible state and belongs to same tenant/sector rules; ineligible episodes rejected with clear error.
  2. Entry records `ticket_number`, `entered_at`, `sequence_number`, `status = WAITING`, and `priority_snapshot` (classification/rule version used at entry).
  3. Reassessment changes create a new assessment + new queue decision/snapshot (or state transition) rather than rewriting historical snapshots.
  4. Prevent duplicate active `WAITING`/`CALLED` participation of the same episode in the same queue simultaneously (unique partial constraint).

### US-067 — Atomically call the next eligible patient
- **Priority:** Must | **Epic:** E10 | **Tasks:** E10-T6, E10-T7, E10-T10
- **Story:** As a Healthcare Professional with `queue.call`, I want `call-next` to atomically reserve and call the highest-priority eligible patient so that concurrent professionals never call the same patient.
- **Acceptance criteria:**
  1. `POST /queues/{id}/call-next` executes in a transaction: validates professional/room (same tenant, assignment/sector eligibility) → selects eligible entry using concurrency control (e.g., `FOR UPDATE SKIP LOCKED` on deterministic ordered selection, verified by tests) → marks `CALLED` → inserts `queue_calls` → inserts outbox `PatientCalled` → commits.
  2. Client-provided priority override is ignored/rejected; ordering strictly follows approved triage classification, waiting time, and queue rules.
  3. Under N concurrent `call-next` requests with M waiting entries, at most min(N, M) distinct entries are called and no entry is called twice concurrently.
  4. When queue is empty, returns a well-defined empty/no-candidates result without creating fake calls.
  5. `SKIP LOCKED` selection is tested under concurrent load to prove priority ordering semantics are not violated.

### US-068 — Recall a called patient without overwriting history
- **Priority:** Must | **Epic:** E10 | **Tasks:** E10-T3, E10-T5, E10-T10
- **Story:** As a Healthcare Professional, I want to recall a patient who has not arrived so that they are notified again while preserving the full call history.
- **Acceptance criteria:**
  1. `POST /queue-entries/{id}/recall` is allowed only from recallable states (`CALLED`/`RECALLED` per policy) and respects recall limits/policies.
  2. Inserts a new `queue_calls` row with incremented `call_number`, new `called_at`, and `result = RECALLED` — never overwrites previous call timestamps.
  3. Updates entry `called_at` current pointer/status per state machine and emits `PatientRecalled` outbox event + audit entry.

### US-069 — Record patient arrival after call
- **Priority:** Must | **Epic:** E10 | **Tasks:** E10-T5, E10-T10
- **Story:** As a Reception Staff member or Healthcare Professional, I want to record that a called patient arrived so that consultation can proceed in an orderly way.
- **Acceptance criteria:**
  1. `POST /queue-entries/{id}/arrived` transitions `CALLED` (or `RECALLED` per state machine) to `ARRIVED` and sets `arrived_at`.
  2. Arrival emits `PatientArrived` event and audit entry.
  3. Invalid states (e.g., `COMPLETED`, `CANCELLED`, `TRANSFERRED`) are rejected.

### US-070 — Handle no-response and return/requeue per policy
- **Priority:** Must | **Epic:** E10 | **Tasks:** E10-T5, E10-T2
- **Story:** As a Healthcare Professional, I want to mark a non-arriving patient as no-response so that the workflow follows hospital policy transparently.
- **Acceptance criteria:**
  1. `POST /queue-entries/{id}/no-response` records outcome (`result = NO_RESPONSE` on call or status transition per finalized state machine) with timestamp and actor.
  2. Behavior follows configured policy (e.g., returns to `WAITING` with re-entry rules, moves to review state, or stays `NO_RESPONSE` requiring operator action) — behavior is explicit, never hardcoded ambiguously.
  3. Audit log and relevant event capture the decision and policy reason.

### US-071 — Transfer a patient to another queue
- **Priority:** Must | **Epic:** E10 | **Tasks:** E10-T5, E10-T10
- **Story:** As a Healthcare Professional or authorized operator with `queue.transfer`, I want to transfer a queue entry to another appropriate queue so that the patient receives the right level of care without restarting registration.
- **Acceptance criteria:**
  1. `POST /queue-entries/{id}/transfer` requires `queue.transfer` and target queue in same tenant with valid eligibility (sector/target rules per policy).
  2. Transactionally completes/marks source entry `TRANSFERRED` (preserving history) and creates new target `queue_entries` record linked to same `care_episode_id` with new entry timestamps/snapshot.
  3. Emits `PatientTransferred` outbox event and audit entry; original queue history remains queryable.

### US-072 — Complete or cancel queue participation
- **Priority:** Must | **Epic:** E10 | **Tasks:** E10-T5, E10-T2
- **Story:** As a Healthcare Professional, I want to mark queue participation complete (or cancel when appropriate) so that completed patients leave active lists.
- **Acceptance criteria:**
  1. `POST /queue-entries/{id}/complete` transitions entry to `COMPLETED` and sets `completed_at`.
  2. `GET /queues/{id}/entries` and `GET /queues/{id}` return active queue state efficiently (indexed by `(tenant_id, queue_id, status, entered_at)` plus active partial index).
  3. Completed/cancelled/transferred entries never appear in `call-next` candidate selection.

---

## E11 — Consultations & Room Assignments

### US-073 — Create and start a consultation
- **Priority:** Must | **Epic:** E11 | **Tasks:** E11-T1, E11-T3, E11-T4, E11-T5
- **Story:** As a Healthcare Professional, I want to create and start a consultation for an episode so that care delivery is tracked from start to finish.
- **Acceptance criteria:**
  1. `POST /consultations` validates `care_episode_id`, `professional_id`, and `sector_id` belong to current tenant and are mutually consistent.
  2. `POST /consultations/{id}/start` requires `consultation.start` permission (and professional authorization per policy), transitions to `IN_PROGRESS`, and sets `started_at`.
  3. Episode status updates consistently (e.g., to `IN_CONSULTATION`) through domain transition rules and emits `ConsultationStarted` + audit.

### US-074 — Complete a consultation
- **Priority:** Must | **Epic:** E11 | **Tasks:** E11-T1, E11-T3, E11-T7
- **Story:** As a Healthcare Professional, I want to complete a consultation so that workflow status reflects care delivery completion.
- **Acceptance criteria:**
  1. `POST /consultations/{id}/complete` transitions `IN_PROGRESS` → `COMPLETED` and sets `completed_at`.
  2. Completing a consultation does not silently hard-delete clinical/workflow records; episode closure/next status follows explicit transition rules.
  3. Emits `ConsultationCompleted` outbox event and audit entry in same transaction.
  4. Completing an already completed/cancelled consultation is rejected or safely idempotent per contract.

### US-075 — Assign and release consultation rooms with audit history
- **Priority:** Must | **Epic:** E11 | **Tasks:** E11-T2, E11-T3, E11-T4, E11-T8, E11-T9
- **Story:** As a Healthcare Professional or coordinator, I want to assign a room to a consultation and release it later so that room usage is time-bounded and traceable.
- **Acceptance criteria:**
  1. `POST /consultations/{id}/room-assignments` creates `room_assignments` (`room_id`, `assigned_at`, `assigned_by`, `released_at = null`) after verifying room and consultation belong to same tenant and room is available/not conflicting per policy.
  2. `POST /consultations/{id}/room-assignments/{assignmentId}/release` sets `released_at` and prevents release by another tenant.
  3. Assignment history is retained (multiple assignments per consultation over time are supported).
  4. Room availability/status change emits `RoomStatusChanged` event and audit entry; `GET /rooms/{id}/availability` reflects active room assignments accurately for current tenant.

---

## E12 — Real-Time Displays, Outbox & Event Delivery

### US-076 — Persist domain changes and outbox events atomically
- **Priority:** Must | **Epic:** E12 | **Tasks:** E12-T1, E12-T3
- **Story:** As a Backend Engineer, I want outbox rows written in the same DB transaction as domain changes so that committed state changes are never lost if event publishing fails.
- **Acceptance criteria:**
  1. Critical mutations (registration, episode creation, triage, queue call/recall/arrival/transfer, consultation start/complete, appointment book/cancel) insert corresponding `outbox_events` rows inside the same transaction.
  2. `outbox_events` records `id`, `tenant_id` (nullable only for explicitly global events), `aggregate_type`, `aggregate_id`, `event_type`, `event_version`, minimal `payload` JSONB, `occurred_at`, `attempt_count`, `next_attempt_at`.
  3. Rollback of domain transaction also rolls back outbox insert (verified by fault-injection integration test).

### US-077 — Publish outbox events reliably with retries
- **Priority:** Must | **Epic:** E12 | **Tasks:** E12-T2, E12-T11, E13-T6
- **Story:** As an Operations Engineer, I want a background worker that publishes pending outbox events with backoff and retry tracking so that transient Redis/broker failures recover automatically.
- **Acceptance criteria:**
  1. Worker claims pending events (`published_at IS NULL` and due `next_attempt_at`) using safe concurrency control so multiple workers don't process the same batch uncontrolled.
  2. On success sets `published_at`; on failure increments `attempt_count`, schedules `next_attempt_at` with backoff, and stores sanitized `last_error` (no PHI/secrets).
  3. At-least-once delivery semantics are assumed and consumers are idempotent using event ID / dedup strategy; system never claims exactly-once across PG/Redis/WS.
  4. Metrics expose outbox backlog size, oldest pending event age, and retry/dead-letter counts; alerts fire above threshold.

### US-078 — Fan out realtime events through Redis and Socket.IO safely
- **Priority:** Must | **Epic:** E12 | **Tasks:** E12-T4, E12-T5, E12-T10
- **Story:** As a Sector Display (device), I want realtime updates delivered to my sector's channel only so that displays receive timely updates without cross-sector or cross-tenant leakage.
- **Acceptance criteria:**
  1. Worker publishes events to Redis channel/topic scoped by tenant; Socket.IO servers subscribe and emit to rooms `tenant:{tenantId}:sector:{sectorId}`.
  2. Socket.IO connection and room-join authorization verify device/user credentials and permitted tenant + site + sector; cross-tenant room subscription attempts are denied and logged.
  3. When Redis is unavailable, core DB transactions still succeed; outbox events remain pending and publish after Redis recovers.

### US-079 — Enroll, monitor, and revoke display devices
- **Priority:** Must | **Epic:** E12 | **Tasks:** E12-T6, E12-T7
- **Story:** As a Tenant Administrator with `display.device.manage`, I want to enroll displays bound to a specific site/sector and revoke or rotate credentials so that only authorized screens show patient flow.
- **Acceptance criteria:**
  1. `POST /display-devices/registration` enrolls device through controlled enrollment flow (not open unauthenticated self-assignment to arbitrary sectors).
  2. `display_devices` binds `tenant_id`, `site_id`, `sector_id` and stores `credential_hash` (or secure credential reference), never plaintext credentials.
  3. `POST /display-devices/{id}/heartbeat` updates `last_seen_at` for that authenticated device only.
  4. `POST /display-devices/{id}/revoke` immediately invalidates credentials/sessions and disconnects active sockets; rotation supported.

### US-080 — Serve authoritative display snapshot and reconcile on reconnect
- **Priority:** Must | **Epic:** E12 | **Tasks:** E12-T8, E12-T9, E12-T11
- **Story:** As a Sector Display, I want to load an authoritative snapshot before applying live events and refresh it after disconnection so that missed or duplicate events never leave stale calls on screen.
- **Acceptance criteria:**
  1. `GET /display-devices/{id}/snapshot` authenticates the device and returns current active calls for its bound sector (ticket reference, room label, call timestamp/sequence/version metadata as needed — no PHI).
  2. Client startup sequence: fetch snapshot → subscribe to tenant/sector room → apply new events after snapshot point (or refetch on gap).
  3. On WebSocket reconnect, client fetches a fresh snapshot before applying subsequent events (or reconciles deterministically via version/event sequence with snapshot fallback).
  4. Test proves: disconnect display → perform calls/recalls during outage → reconnect → display converges to exact DB-backed snapshot state.

### US-081 — Protect patient privacy on public sector displays
- **Priority:** Must | **Epic:** E12 | **Tasks:** E12-T8, E15-T9
- **Story:** As a Security / Compliance Officer, I want public displays to show only non-identifying ticket and room information so that patient privacy is preserved in public areas.
- **Acceptance criteria:**
  1. Snapshot and `PatientCalled`/`PatientRecalled` display payloads contain only ticket display code and room name/number (plus non-PHI call metadata).
  2. Payloads never contain full patient names, national identifiers, diagnoses, triage notes/classification labels (unless approved non-diagnostic priority indicator policy explicitly allows), or contact details.
  3. Payload schema contract test rejects PHI fields on display channel.

### US-082 — Meet normal display delivery latency target
- **Priority:** Should | **Epic:** E12 | **Tasks:** E12-T11, E17-T8
- **Story:** As a Healthcare Professional, I want calls to appear on sector displays quickly so that patients see timely instructions.
- **Acceptance criteria:**
  1. Under target load (per NFR-002 assumption), normal delivery from commit to display receipt is within 2 seconds target (measured in staging load test, reported as design target not contractual SLA).
  2. Outbox backlog and end-to-end publish latency are observable in metrics.

---

## E13 — Notifications & Background Jobs

### US-083 — Track notifications and delivery attempts safely
- **Priority:** Should | **Epic:** E13 | **Tasks:** E13-T1, E13-T2, E13-T5
- **Story:** As an Operations Engineer, I want notification records with status and attempt tracking so that delivery failures can be diagnosed without storing unnecessary patient data.
- **Acceptance criteria:**
  1. `notifications` records recipient reference (opaque/minimal reference per design), channel, template ID/version, delivery status, attempt count, provider reference, and timestamps.
  2. Notification content avoids unnecessary PHI; templates never log raw sensitive identifiers.
  3. Dispatch is idempotent (deduplication key prevents double-sending on worker retry) and retried with backoff.

### US-084 — Run scheduled background tasks reliably
- **Priority:** Should | **Epic:** E13 | **Tasks:** E13-T4, E13-T6
- **Story:** As an Operations Engineer, I want scheduled jobs (e.g., reminders, maintenance, outbox retention) to run idempotently across worker replicas so that scaling workers doesn't duplicate side effects.
- **Acceptance criteria:**
  1. Scheduled job execution uses distributed lock or DB-backed scheduling so multiple worker instances don't run the same scheduled tick concurrently.
  2. Jobs respect tenant context explicitly (looping authorized tenant set or platform job boundary, never mixing tenant contexts in one RLS transaction).
  3. Job success/failure/duration metrics and sanitized logs emitted.

---

## E14 — Audit, Reporting & Observability

### US-085 — Record immutable audit logs for sensitive actions
- **Priority:** Must | **Epic:** E14 | **Tasks:** E14-T1, E14-T2
- **Story:** As a Security / Compliance Officer, I want a comprehensive, tamper-evident audit trail of who did what, when, and to which resource so that access and clinical workflow actions are accountable.
- **Acceptance criteria:**
  1. `audit_logs` captures actor (user/device/system), `tenant_id` (where applicable), action, resource type/ID, timestamp (`occurred_at`), outcome (success/denied/failure), correlation ID, and minimal relevant metadata.
  2. Application API exposes no update/delete endpoints for audit logs; retention/correction follows legal policy (§7.3).
  3. Failed authorization and cross-tenant denial attempts are logged/observable without recording sensitive payloads.
  4. Audit logs indexed by `(tenant_id, occurred_at DESC)` and resource lookup.

### US-086 — View queue and waiting time reports
- **Priority:** Must | **Epic:** E14 | **Tasks:** E14-T3, E14-T4
- **Story:** As a Tenant Administrator or authorized manager, I want queue performance and waiting time metrics so that I can identify bottlenecks in patient flow.
- **Acceptance criteria:**
  1. `GET /reports/queue-performance` and `GET /reports/waiting-times` return tenant-scoped aggregates (e.g., average/median/P90 wait by queue/sector/period, call counts, no-response counts).
  2. Endpoints enforce tenant context and reporting read permissions; users cannot query another tenant's metrics.
  3. Aggregates avoid unnecessary patient-level detail and exclude records outside requested filters accurately.

### US-087 — View appointment, emergency, and triage activity reports
- **Priority:** Must | **Epic:** E14 | **Tasks:** E14-T3, E14-T4
- **Story:** As an authorized manager, I want operational reports for appointments, emergency activity, and triage volume so that service demand and throughput can be monitored.
- **Acceptance criteria:**
  1. Endpoints `GET /reports/appointments`, `/reports/emergency-activity`, and `/reports/triage-activity` implemented per TDD §8.13 with date range and sector/hospital filters.
  2. All report queries scoped by `tenant_id` (and RLS enforced).
  3. Report access itself is auditable where required by policy.

### US-088 — Monitor platform health with actionable alerts and runbooks
- **Priority:** Must | **Epic:** E14 | **Tasks:** E14-T5, E14-T6, E14-T7
- **Story:** As an Operations Engineer, I want dashboards and alerts covering API, DB, WebSockets, outbox, workers, and displays so that I can detect and resolve incidents before patient care is disrupted.
- **Acceptance criteria:**
  1. Dashboards/alerts cover TDD §16 signals: API availability/latency, HTTP error rate, DB latency & pool saturation, RLS/auth denials, WS connection count & reconnect rate, display last-seen, queue call failures/contention, outbox backlog/oldest age, worker retries/dead letters, notification delivery, storage growth, backup status.
  2. No patient identifiers are used as metric label values (cardinality + privacy control verified).
  3. Runbooks exist and are reviewed for DB outage, Redis outage, WebSocket outage, worker backlog, compromised display credentials, tenant suspension, and backup restoration.

### US-089 — Protect sensitive data in logs, traces, and non-production
- **Priority:** Must | **Epic:** E14 | **Tasks:** E14-T8, E16-T2
- **Story:** As a Security / Compliance Officer, I want PHI excluded from telemetry and production data excluded from lower environments so that observability and testing do not create data breaches.
- **Acceptance criteria:**
  1. URL paths/query strings logged in access logs omit raw national IDs or patient names (use path params for resource UUIDs, avoid PII in query URLs).
  2. Non-production environments use synthetic or approved anonymized data only; CI checks enforce synthetic seed data.
  3. Telemetry pipeline applies attribute/field allowlisting for sensitive spans/log fields.

---

## E15 — Frontend Workspaces & UX

### US-090 — Use a role-specific staff workspace shell
- **Priority:** Must | **Epic:** E15 | **Tasks:** E15-T1, E15-T2, E15-T3, E15-T4, E15-T5
- **Story:** As a Staff User, I want a clean workspace tailored to my role so that I can complete my daily tasks without navigating irrelevant screens.
- **Acceptance criteria:**
  1. Role-based navigation shows Reception, Triage, Professional, and Administration workspaces only for permitted roles (backed by server-side authz).
  2. Shared components support loading, empty, error (with correlation ID), and confirmation states.
  3. High-impact actions (close episode, cancel appointment, merge/review action, revoke device) require explicit confirmation.

### US-091 — Operate the professional queue and consultation workflow in UI
- **Priority:** Must | **Epic:** E15 | **Tasks:** E15-T5, E15-T6
- **Story:** As a Healthcare Professional, I want to view my queue and perform call-next, recall, arrival, and consultation start/complete from one screen so that I can manage patient flow efficiently.
- **Acceptance criteria:**
  1. Queue view updates live via WebSocket events and reconciles via snapshot refetch on reconnect or stale indication.
  2. Buttons disabled or hidden per permission, and server rejections shown clearly with actionable message.
  3. Room selection shows only rooms in authorized sector with status.

### US-092 — Manage administration settings and devices in UI
- **Priority:** Must | **Epic:** E15 | **Tasks:** E15-T6, E15-T7, E4-T11
- **Story:** As a Tenant Administrator, I want dedicated administration screens for users, org structure, professionals, queues, and displays so that I can configure operations without engineering help.
- **Acceptance criteria:**
  1. Admin screens exist for users/roles, hospitals/sites/sectors/rooms, professionals/assignments, queues, and display device enrollment/revocation.
  2. Platform Administration screens (tenant lifecycle) are isolated in a separate admin entry/section restricted to platform admins.
  3. Destructive/high-impact admin changes show confirmation and audit reference/correlation ID.

### US-093 — Run an accessible, high-contrast kiosk sector display
- **Priority:** Must | **Epic:** E15 | **Tasks:** E15-T8, E15-T9, E15-T10
- **Story:** As a Patient in a waiting area, I want to read the called ticket and room clearly on a large screen so that I know where to go without seeing private health information.
- **Acceptance criteria:**
  1. Display app runs full-screen kiosk mode with large typography, high-contrast mode support, and clear visual/audio-friendly layout (non-color-only cues).
  2. Only ticket reference and room identifier are prominently shown; recent called history follows approved minimal format.
  3. If connection drops, display shows a non-intrusive reconnecting indicator while retaining last known state and resyncs on reconnect.
  4. Staff UI passes keyboard navigation and contrast checks (WCAG-oriented review).

---

## E16 — DevOps, Cloud, Security & Compliance

### US-094 — Deploy environments using Infrastructure as Code
- **Priority:** Must | **Epic:** E16 | **Tasks:** E16-T1, E16-T2
- **Story:** As an Operations Engineer, I want reproducible Terraform (or chosen IaC) stacks for AWS resources so that dev, staging, and prod environments are consistent and auditable.
- **Acceptance criteria:**
  1. IaC provisions VPC, private subnets, security groups, ALB, WAF, ECS Fargate services (API, WS, worker), ECR, RDS PostgreSQL, ElastiCache Redis, S3, Secrets Manager, KMS, CloudWatch, and Route 53/CloudFront as applicable.
  2. RDS/Redis/containers run in private subnets with least-privilege security groups; public access restricted via WAF/ALB/CloudFront boundaries.
  3. Secrets stored in Secrets Manager and injected at runtime, never hardcoded in images or repos.

### US-095 — Roll out backward-compatible releases safely
- **Priority:** Must | **Epic:** E16 | **Tasks:** E16-T3, E16-T4
- **Story:** As a Backend Engineer, I want expand/contract database migrations and rolling deployments so that old and new application versions can coexist safely during rollout.
- **Acceptance criteria:**
  1. Migration pipeline separates backward-compatible pre-deploy migrations from cleanup/contract migrations run after full rollout.
  2. CI/CD executes TDD §14.3 stages (analysis, tests, dep/secret scan, build, container scan, integration tests, migration validation, staging deploy, smoke/E2E, approved prod rollout, health checks).
  3. Rollback procedure documented and tested in staging (application rollback with compatible schema, plus data-compatibility notes).

### US-096 — Encrypt data and manage encryption keys
- **Priority:** Must | **Epic:** E16 | **Tasks:** E16-T5, E5-T2
- **Story:** As a Security / Compliance Officer, I want encryption in transit and at rest with KMS-backed key management so that sensitive identity/contact data is protected at rest and on the wire.
- **Acceptance criteria:**
  1. RDS, S3, and ElastiCache encryption at rest enabled (KMS-backed per environment policy); TLS enforced for DB/Redis connections and HTTPS at ALB/API.
  2. Sensitive fields (`patient_identifiers.value_ciphertext`, contact values where appropriate) use KMS-backed envelope encryption or approved application-level encryption with rotation procedure.
  3. Key access restricted by IAM least privilege and key usage audited.

### US-097 — Recover data through automated backups and tested restores
- **Priority:** Must | **Epic:** E16 | **Tasks:** E16-T6, E17-T9
- **Story:** As an Operations Engineer, I want automated backups and point-in-time recovery tested by real restore exercises so that we can meet recovery objectives after failure or ransomware.
- **Acceptance criteria:**
  1. RDS automated backups and PITR enabled with encryption and approved retention policy.
  2. At least one documented restore exercise is executed before production release into an isolated environment, verifying data integrity and RPO/RTO measurement.
  3. Recovery runbooks and cross-region strategy (if required by US-007 decision) documented.

### US-098 — Enforce object storage access security
- **Priority:** Must | **Epic:** E16 | **Tasks:** E16-T1, E16-T8, E2-T9
- **Story:** As a Security / Compliance Officer, I want S3 buckets private by default and accessed only via authorized, tenant-scoped operations so that documents or exports cannot be accessed publicly or cross-tenant.
- **Acceptance criteria:**
  1. S3 Block Public Access enabled on all buckets; bucket policies deny non-TLS and non-approved principals.
  2. Presigned upload/download URLs are short-lived and generated only after server-side tenant + permission checks on `tenant/{tenantId}/...` prefixes.
  3. Security acceptance test verifies tenant B cannot access tenant A object keys or presigned URLs.

### US-099 — Complete legal and regulatory assessment for Argentina
- **Priority:** Must | **Epic:** E16 | **Tasks:** E16-T10, E0-T3
- **Story:** As a Security / Compliance Officer, I want documented legal and security review against Argentine data protection and health confidentiality obligations so that deployment is legally grounded rather than assumed compliant from tech controls.
- **Acceptance criteria:**
  1. Review covers Law 25,326 and relevant health data confidentiality, retention, consent/legal basis, data subject rights (access/rectification/suppression within legal retention limits), incident response, and cross-border transfer obligations.
  2. Data retention and legal-hold policies documented by data category (§7.3).
  3. Compliance gaps tracked as release blockers or approved risk acceptances signed by accountable legal/business owners.

### US-100 — Operate secure SDLC and incident response processes
- **Priority:** Must | **Epic:** E16 | **Tasks:** E16-T8, E16-T9, E16-T11
- **Story:** As a Security / Compliance Officer, I want threat-model-driven controls and an incident response plan so that we respond effectively to credential compromise, cross-tenant alerts, or exfiltration attempts.
- **Acceptance criteria:**
  1. Threat model documented and reviewed for TDD §13.5 threats (cross-tenant access, identity enumeration, malicious merge, privilege escalation, display compromise, WS room abuse, S3 exposure, insider misuse, ransomware/exfiltration, event replay).
  2. Incident runbooks include notification/escalation paths, containment steps (e.g., revoking device credentials, rotating keys, suspending tenant), and evidence preservation.
  3. Non-prod environments never hold unapproved production patient data (verified access controls and audit).

---

## E17 — Testing, Quality & Release Readiness

### US-101 — Verify domain and state machine rules in unit tests
- **Priority:** Must | **Epic:** E17 | **Tasks:** E17-T1
- **Story:** As a Technical Lead, I want unit tests covering all state transitions and business rules so that regressions in clinical/queue logic are caught immediately.
- **Acceptance criteria:**
  1. Unit tests cover episode transitions, triage validation/amendment rules, queue eligibility/ordering, queue entry transitions, appointment conflicts, permissions, tenant context, and identity matching logic.
  2. Invalid transition tables tested exhaustively (not just happy paths).
  3. Tests run fast in CI without external services.

### US-102 — Verify RLS and cross-tenant isolation on every resource family
- **Priority:** Must | **Epic:** E17 | **Tasks:** E17-T2, E17-T3, E17-T4
- **Story:** As a Security / Compliance Officer, I want automated integration and security tests proving tenant isolation across API, database, cache, storage, reports, and WebSockets so that AC-05 and AC-15 are demonstrably met.
- **Acceptance criteria:**
  1. Tests use real PostgreSQL with application DB role (not superuser/owner bypass) and real Prisma repositories — repository-mocked-only tests do not count.
  2. Coverage includes patients, episodes, triage assessments, appointments, queues/entries, consultations, rooms/professionals, S3/objects, reports, WebSocket channels, and Redis cache keys.
  3. Composite FK violation tests pass, and CI blocks release if any isolation test fails.

### US-103 — Prove concurrent `call-next` never calls the same entry twice
- **Priority:** Must | **Epic:** E17 | **Tasks:** E17-T5, E10-T6
- **Story:** As a Healthcare Professional, I want proven concurrent call safety so that two rooms never call the same patient at the same time.
- **Acceptance criteria:**
  1. Concurrency test fires parallel `call-next` requests (e.g., 20–50 concurrent workers) against a populated queue and asserts unique entry reservation with zero duplicate active calls.
  2. Test verifies priority ordering remains consistent with approved ordering rules (not distorted by lock skipping).
  3. Test verifies simultaneous recalls/arrivals/no-responses/transfer attempts obey state guards without race conditions.

### US-104 — Prove appointment booking and registration idempotency under retries
- **Priority:** Must | **Epic:** E17 | **Tasks:** E17-T5, E7-T10
- **Story:** As a Reception Staff member, I want retries and double-clicks to be harmless so that network instability never creates duplicate bookings or duplicate episodes.
- **Acceptance criteria:**
  1. Parallel identical booking requests with same `Idempotency-Key` create exactly one appointment; different payload with same key returns conflict.
  2. Concurrent booking for last available slot yields exactly one confirmed appointment.
  3. Emergency registration retried after simulated timeout returns original episode without duplicate `CareEpisode` or `GlobalPatient`.

### US-105 — Pass end-to-end clinical and administrative scenarios
- **Priority:** Must | **Epic:** E17 | **Tasks:** E17-T6, E15-T12
- **Story:** As a Product Owner, I want automated Playwright E2E tests covering the full patient journey and admin onboarding so that MVP acceptance criteria are demonstrated reproducibly.
- **Acceptance criteria:**
  1. Automated E2E covers all 18 scenarios from TDD §17.3 (tenant onboarding through unauthorized identity lookup and Tenant B accessing Tenant A).
  2. Tests run in CI against staging-like stack (real DB/RLS/Redis/WS), with trace/screenshot capture on failure and no PHI in artifacts.
  3. All 15 MVP acceptance criteria in TDD §22 mapped to passing automated or scripted UAT evidence.

### US-106 — Validate performance and outbox recovery under load
- **Priority:** Should | **Epic:** E17 | **Tasks:** E17-T8, E12-T12
- **Story:** As an Operations Engineer, I want load and fault-injection results so that performance targets and outbox recovery guarantees are validated before production.
- **Acceptance criteria:**
  1. Load test executes normal API operations against NFR-001 target (p95 < 500 ms for normal operations excluding external dependencies, under defined assumed load) and reports DB/CPU saturation.
  2. Fault injection kills worker mid-publish and stops Redis temporarily; pending outbox events are published after recovery without losing committed domain events.
  3. Dead-letter/failed-event review procedure (UI or operational tooling) documented and verified.

### US-107 — Complete pre-production security and operational acceptance
- **Priority:** Must | **Epic:** E17 | **Tasks:** E17-T7, E17-T9, E17-T10
- **Story:** As a Security / Compliance Officer, I want final penetration/threat-model verification, restore drills, and operational sign-off so that production launch meets the agreed risk bar.
- **Acceptance criteria:**
  1. External or dedicated internal security assessment covers API, auth, RLS, WS, S3, and global identity endpoints; critical/high findings remediated and retested.
  2. Backup restore exercise meets approved RPO/RTO assumptions (or variance formally escalated).
  3. Release readiness checklist signed off: runbooks, alerts, on-call, rollback plan, legal/privacy sign-off, and all 15 TDD §22 acceptance criteria demonstrated.

---

## E18 — Integrations & Extensibility (Post-MVP)

### US-108 — Integrate external hospital systems through governed adapters
- **Priority:** Post-MVP | **Epic:** E18 | **Tasks:** E18-T1, E18-T2, E18-T3
- **Story:** As a Platform Administrator, I want governed integration adapters for external systems so that data exchange is explicit, tenant-scoped, and audited rather than ad-hoc direct DB links.
- **Acceptance criteria:**
  1. Integration module communicates only through published module application interfaces (never direct cross-module table writes).
  2. Inbound messages validated, idempotently processed (external message ID dedup), authenticated, and tenant-scoped.
  3. Outbound integrations use outbox/webhook delivery with retries and minimal PHI per contract.

### US-109 — Deliver signed, tenant-scoped webhooks to external consumers
- **Priority:** Post-MVP | **Epic:** E18 | **Tasks:** E18-T4, E18-T5
- **Story:** As an External Integration Consumer, I want signed webhooks with event versioning and replay protection so that my system can reliably consume approved platform events.
- **Acceptance criteria:**
  1. Subscriptions scoped to specific tenant and approved event types; no cross-tenant event leakage.
  2. Payloads signed with per-subscription secret, include event ID/version/timestamp, and reject replay outside tolerance window.
  3. Sandbox and contract tests verify delivery, retries, and schema compatibility.

---

## Traceability quick check

Every `Must` user story maps to at least one epic task in `product-backlog-epics-and-tasks.md`. Open `[DECISION]` items in `E0` are tracked as user stories (US-001 – US-007) so governance/legal/product sign-offs are visible on the same board as engineering work.
