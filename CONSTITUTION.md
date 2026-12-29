# Project Constitution — Hospital Management & Patient Flow Platform

**Authority:** Subordinate only to the manager's explicit decisions and `docs/TDD.md` (HMP-TDD-001 v0.2). Supersedes informal scope, ad-hoc backlog items, and the archived v1 backlog artifacts in `docs/archive/`.

## 1. Roles and method (Spec-Driven Development)
- **Manager (product owner):** approves scope, milestones, and business/clinical/legal decisions (`docs/business-decisions.md`). Does not need to decide technical choices.
- **Developer (AI agent):** designs architecture, writes ADRs (`docs/ADR/`), specs (`specs/`), plans, code, and tests; keeps `backlog/backlog.json` accurate.
- **Workflow per slice:** Spec (`spec.md` with numbered `FR-xx` requirements and acceptance criteria) → Plan (`plan.md`) → Linked Tasks (`backlog/backlog.json`, generated views in `docs/backlog.md`) → Implement with tests → Verify and record evidence.
- **Gate before coding:** no application code is written until the manager reviews and approves this SDD package and says to start.
- **Backlog shape:** only **Milestones → Epics → Tasks**. There is no separate story tier. Role workflows and acceptance criteria live in `spec.md`.

## 2. Non-negotiable domain and security invariants
1. **Global identity, local care (ADR-008, ADR-009):** `GlobalPatient` represents a person; every clinical/operational record references `TenantPatient`, never `GlobalPatient`. Identity sharing never grants access to another tenant's records.
2. **Tenant isolation by design (ADR-007, NFR-004):**
   - Tenant context comes from authenticated identity + validated active membership, never a raw client `tenant_id`.
   - Application repositories always scope by `tenant_id`; composite foreign keys include `tenant_id`; PostgreSQL RLS is enabled and forced on every tenant table.
   - Runtime DB role `app_runtime` is not a table owner and has `NOBYPASSRLS`. Tenant context is set transaction-locally (`set_config(..., true)`).
   - Equivalent isolation applies to Redis keys, S3 keys, outbox payloads, and WebSocket rooms. Cross-tenant API access returns `404` (no existence leak).
3. **Append-only clinical and audit history:**
   - `triage_assessments`, `queue_calls`, `audit_logs`, and `patient_identity_audit` are append-only. Corrections create superseding/amendment rows with references; never silent overwrites. Enforced by database privileges/triggers, not only convention.
4. **Human clinical authority (§1.3, ADR-014):**
   - Triage and clinical classification are made by authorized personnel under approved, versioned protocols. The platform never diagnoses or runs autonomous/AI triage.
5. **Appointments ≠ emergency queues (ADR-015):**
   - Separate tables, services, APIs, and state machines. Booking/check-in never auto-inserts into an emergency queue.
6. **Transactional consistency, at-least-once events (§10, NFR-005):**
   - Domain writes, audit records, and `outbox_events` commit in the **same database transaction**. Delivery is at-least-once; consumers are idempotent. Never claim exactly-once.
7. **Authoritative snapshot, recoverable real-time (NFR-006):**
   - PostgreSQL is the system of record; Redis is never the system of record. WebSocket messages notify; displays reconcile with an authoritative snapshot after reconnect.
8. **Concurrency-safe reservations (§7.2, §9.4, ADR-023):**
   - Queue `call-next` and appointment booking use DB-enforced atomic mechanisms and idempotency keys, verified by real multi-connection concurrency tests.
9. **Privacy and PHI hygiene (§12.2, §13.3):**
   - Public displays show only non-identifying ticket references and room labels (no names, national IDs, diagnoses, triage notes, contacts).
   - No PHI in logs, metrics labels, traces, URLs, audit metadata, or event payloads. Sensitive identifiers use KMS-backed envelope encryption and keyed HMAC lookup tokens. Non-production uses synthetic data only.
10. **MVP scope boundary (§2.2):** out unless separately approved in writing — full EHR/EMR, e-prescriptions, labs/imaging, billing/insurance, pharmacy, bed management, autonomous diagnosis/AI triage, interoperability certification, native mobile apps, advanced CDS, clinical notes/diagnoses/orders/attachments (see BD-08), and patient self-service portal (BD-06 default: out).
11. **Retention and no blanket cascade (§7.3):** `ON DELETE RESTRICT` by default on clinical/audit relationships; retention policies and legal holds govern disposal; never cascade-delete patients, episodes, triage, or audit data.

## 3. Engineering standards
- Stack per TDD: Node.js LTS, TypeScript `strict`, Fastify + Zod, Prisma + hand-reviewed SQL migrations, PostgreSQL, Socket.IO, Redis, React + Vite + React Hook Form, separate `apps/display` kiosk app, Vitest, Playwright.
- Module boundaries (§4.5): modules own their tables. Cross-module calls go through exported application interfaces inside an explicit transaction context; direct cross-module table imports are lint errors.
- Avoid building empty modules ahead of need (§18). Create a module folder when its first vertical slice is implemented.
- Tests are part of every task, never a separate later phase. RLS tests must run against real PostgreSQL with `app_runtime`, never mocked repositories (§17.4).

## 4. Definition of Done (every task)
1. Code and SQL migrations match the spec's `FR-xx` requirements and linked ADRs; no `TODO` left for core logic.
2. Unit tests pass; integration tests pass against real PostgreSQL (and Redis where used) with `app_runtime` for tenant data.
3. New or changed endpoints enforce authentication, server-side permission, tenant scope, Zod validation, and `Idempotency-Key` on retryable commands; OpenAPI schema updated.
4. Security checks: cross-tenant tests added/updated for new tables or channels; audit + outbox written atomically where state changes; no PHI in logs/events.
5. `node scripts/validate-sdd.cjs` passes; task status updated via `node scripts/update-task.cjs <ID> done "<evidence>"` only when all `dependsOn` tasks are done.
6. If a spec, state machine, or ADR changes, update `spec.md`/`state-machines.md`/`ADR` and affected tasks in the same change.
