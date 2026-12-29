# Business, Clinical & Legal Decisions Register (Manager-owned)

**Only these items require your decision.** All technical choices in TDD §21.2 are made by me (the developer) and recorded in `docs/ADR/`.

**How this works**
- **BD-01 … BD-10** correspond **1:1, in the same order**, to the 10 Product decisions in TDD §21.1.
- **BD-11 … BD-13** cover business obligations that TDD §7.3, §13.4, §14.4, and §15 say must not be assumed by developers (retention, scale/SLO/RPO-RTO, legal/residency).
- Nothing blocks early coding: I build with synthetic data, feature flags, and the **recommended default** below. You only need to answer an item **before its `Needed by` milestone's real-data gate**.
- To decide: reply with e.g. `BD-01 approved`, or `BD-05: change no-response to manual only`. I will set `Status: Decided`, record your answer and date, and update affected specs/tasks.
- Statuses: `Open (default active)` = working default is used in code behind config/flags; `Decided` = approved by manager/stakeholder; `Blocked` = explicitly paused by manager.

## Summary for the manager

| ID | Topic (TDD source) | Needed by (real-data gate) | Recommended default | Status |
|----|--------------------|----------------------------|---------------------|--------|
| BD-01 | Identity matching rules & visibility (§21.1 #1) | M3 exit | Conservative match; ambiguous → review case; minimal match response; no global identifier unique DB constraint yet | Open (default active) |
| BD-02 | Legal basis & consent for global identity (§21.1 #2, §13.4) | M3 real-data gate (before cross-tenant matching on non-synthetic data) | Cross-tenant matching flag OFF until counsel sign-off; local-tenant registration unaffected; every match audited | Open (default active) |
| BD-03 | Identity merge / unmerge governance (§21.1 #3) | M3 exit | Never auto-merge; platform `IDENTITY_STEWARD` executes only via approved reconciliation case; unmerge supported; full audit | Open (default active) |
| BD-04 | Triage standard, protocol owner & "external triage" meaning (§21.1 #4, ADR-014) | M5 real-data gate | Protocol-agnostic versioned engine; placeholder scale for dev only; external triage recorded as external-origin with source + verification status, no auto-diagnosis | Open (default active) |
| BD-05 | Queue priority, reassessment, no-response & transfer rules (§21.1 #5) | M6 exit | Rank by classification then effective wait; priority rises on reassessment with audit; no-response → operator action or return after N recalls; transfer = close old entry + new target entry | Open (default active) |
| BD-06 | Patient self-service booking / portal in MVP? (§21.1 #6) | M9 start | **No** — staff-operated booking only in MVP; Patient Portal excluded | Open (default active) |
| BD-07 | Appointment confirmation, cancellation & no-show policies (§21.1 #7) | M9 exit | Staff bookings start `CONFIRMED`; cancel until start (2h patient-facing cutoff config, staff override w/ reason); manual staff `NO_SHOW` | Open (default active) |
| BD-08 | Clinical notes vs workflow metadata only (§21.1 #8, §2.2, §6.9) | M5 real-data gate | Workflow metadata only; `triage_assessments.notes` column exists per §6.9 but writes disabled (`TRIAGE_NOTES_ENABLED=false`); consultation notes/diagnoses/attachments OFF | Open (default active) |
| BD-09 | Supported notification channels (§21.1 #9) | M10 start | Internal staff alerts (dead-letter events, identity review cases) ON; external SMS/email/WhatsApp patient notifications OFF until channel & cost approved | Open (default active) |
| BD-10 | Public display ticket format & privacy review (§21.1 #10, §12.2) | M6 exit (format) / M8 gate (privacy review) | Per-queue daily letter + sequence (`A-001` style); never derived from MRN/name/DNI; zero patient names on display | Open (default active) |
| BD-11 | Workload scale targets, availability SLO, RPO/RTO (§15, §14.4) | M10 load/backup tests | Planning baseline only: p95 <500 ms API, <2 s display, 2,000 concurrent staff, 500 displays, 50 call-next/s peak; 99.9% target; RPO ≤5 min, RTO ≤60 min | Open (default active) |
| BD-12 | AWS region, data residency & Law 25,326 cross-border review (§13.4, §14.1) | M10 cloud apply | `sa-east-1` (São Paulo) recommended; legal counsel to confirm cross-border transfer basis & Law 25,326 controls before real patient data in AWS | Open (default active) |
| BD-13 | Retention periods, disposal & data-subject rights (§7.3, §13.4) | M10 disposal job enable | Dry-run only by default (`RETENTION_DISPOSAL_ENABLED=false`); legal holds always block disposal; placeholder retention schedule below for counsel sign-off | Open (default active) |

---

## Detailed items

### BD-01 — Patient identity matching rules and visibility
- **TDD source:** §21.1 #1, §5.5, §6.3, §8.5, §9.1 | **Owner:** Manager + Clinical Governance + Legal | **Needed by:** M3 exit
- **Question:** Which identifiers (DNI, passport, other) trigger a match, how are name/DOB discrepancies handled, and what may reception see?
- **Options:** (a) Exact verified identifier only; (b) exact identifier + name/DOB similarity scoring; (c) probabilistic/broad search (rejected: collision & enumeration risk).
- **Recommended default (a+b bounded):** candidate lookup by keyed HMAC `lookup_token` on `(identifier_type, issuer_country, issuer)`; auto-select **one** verified candidate only when identifier matches and DOB (if both known) does not conflict and names are compatible (conservative policy v1 additionally routes missing DOB on either side, `UNVERIFIED` identifier status, or `<0.85` name similarity to `AMBIGUOUS` for human confirmation — confirm you accept this conservative bias); 0 candidates → `NO_MATCH`; ≥2 candidates, conflicting DOB/name on strong ID, or identifier belonging to `UNDER_REVIEW`/`MERGED` record → `AMBIGUOUS` (reconciliation case, never auto-link). Match response returns only `matchStatus`, `globalPatientId` (when single verified match or caller's own linked local record), `minimalProfile { firstName, lastName, birthDate }` for verified matches, and `caseId` for ambiguous (no browsable directory). No DB global unique constraint on `lookup_token` until counsel approves issuer scope.
- **Working default used in code:** `IDENTITY_MATCH_POLICY=v1_conservative`; synthetic fixtures cover all branches in M3.

### BD-02 — Legal basis and consent model for global identity resolution
- **TDD source:** §21.1 #2, §5.5, §13.3–13.4, §21.3 risk "Unclear legal basis" | **Owner:** Manager + Legal Counsel | **Needed by:** M3 real-data gate (required before production/any real-patient environment)
- **Question:** Under Argentine Law 25,326 (and health confidentiality rules), what is the legal basis for cross-tenant person recognition, and is consent required?
- **Recommended default:** build the mechanism, **keep cross-tenant matching feature-flagged OFF (`CROSS_TENANT_IDENTITY_MATCHING_ENABLED=false`) for any non-synthetic data** until Legal signs the legal-basis memo (expected candidates to assess with counsel: healthcare provision / public health obligation / legitimate health-assistance interest vs explicit consent where applicable). Concrete behavior of flag `false`: exact-token match still runs locally-scoped, and returns `MATCHED` **only** for identities already linked to a `TenantPatient` in the caller's own tenant; all other outcomes return `NO_MATCH` (no cross-tenant person recognition or cross-tenant case disclosure). Tenant-local registration (`TenantPatient` within the tenant) therefore never depends on cross-tenant matching being enabled. Flag may be `true` only when `SYNTHETIC_DATA_ENVIRONMENT=true` or after Legal sign-off sets it in a real-data environment. Every match attempt, hit, and reviewer view writes `patient_identity_audit`.
- **Non-blocking guarantee:** M3 development, CI, and M3 exit demonstration run on 100% synthetic data with the flag enabled only in synthetic environments.

### BD-03 — Identity merge/unmerge governance
- **TDD source:** §21.1 #3, §6.3 (`identity_status`, `merged_into_id`), §21.3 | **Owner:** Manager + Clinical Governance + Legal | **Needed by:** M3 exit
- **Question:** Who can merge two global identities or undo a merge, and what happens to local records?
- **Recommended default:** dual-control workflow: reconciliation case must be `APPROVED` by a platform `IDENTITY_STEWARD` (separate from tenant admins and clinical roles). Merge sets loser `identity_status='MERGED'`, `merged_into_id=winner`, keeps all `TenantPatient` and clinical rows untouched (they reference `TenantPatient`); `tenant_patients.global_patient_id` is updated to the surviving ID in an audited relink step (previous value recorded in `patient_identity_audit` and `identity_merge_tenant_links`). If winner and loser both have local charts in the same tenant, merge execution is rejected with `409 MERGE_LOCAL_CHART_CONFLICT` until manual resolution. Unmerge reverses a recorded merge batch, restoring prior links with full audit. Never hard-delete.

### BD-04 — Exact triage standard, protocol ownership, and ADR-014 "external triage"
- **TDD source:** ADR-014 (Accepted: "Support internal and external triage workflows"), §21.1 #4, §9.3, §11.4 | **Owner:** Manager + Clinical Governance | **Needed by:** M5 real-data gate
- **Question:** (1) Which triage scale/protocol is officially used (e.g., Manchester 5-level, ESI 5-level, Argentine local protocol, pediatric variant)? (2) ADR-014 accepts internal and external triage but TDD never defines "external triage" — what does it mean operationally?
- **Recommended default:**
  1. Engine is protocol-agnostic: versioned `triage_protocols` per tenant with structured Zod-validated classification definitions and optional reassessment intervals. Dev seeds use a **clearly labeled synthetic 5-level placeholder** (`P1`..`P5`), not a certified clinical protocol. Activating a real protocol requires `triage.protocol.approve` by designated clinical governance user.
  2. **External triage** (my proposed operational interpretation for your sign-off): a triage classification performed **outside this tenant** (e.g., another hospital/healthcare provider before referral or ambulance transfer) and recorded on arrival with `triage_origin='EXTERNAL'`, `external_source_name`, `external_reference`, and `external_verification_status` (`UNVERIFIED` by default). External classifications **do not bypass local triage by default** (`EXTERNAL_TRIAGE_AUTO_ACCEPT=false`); local clinician verifies/amends under local protocol, or queue rule explicitly grants eligibility for verified external classifications. External parties never get direct write API credentials into a tenant's clinical tables without an explicit future integration ADR. Internal triage has `triage_origin='INTERNAL'` and full immutability/amendment rules.
  - Please confirm if "external triage" instead means an external triage center/telephone triage line assigning patients to sites — the data model supports both via `arrival_source` + `triage_origin`, but workflow wording changes.

### BD-05 — Queue prioritization and reassessment rules
- **TDD source:** §21.1 #5, §9.4, §11.1–11.4, ADR-015 | **Owner:** Manager + Clinical Governance | **Needed by:** M6 exit
- **Question:** Exact ordering within/across classifications, reassessment effect on queue position, no-response handling, transfer semantics, and recall limits.
- **Recommended default:**
  - Deterministic total order: `(current_priority_rank ASC, effective_wait_since ASC, sequence_number ASC)` from server-side snapshot + versioned queue rule (client never sends priority). `current_priority_rank` maps approved protocol classification → numeric rank (lower = earlier); ties broken by longest effective wait then sequence number.
  - Reassessment: new append-only assessment; current entry priority recomputed in same transaction and logged in `queue_priority_history` (original snapshot never overwritten). Upgrades (lower rank number) apply immediately; downgrades apply immediately to `current_priority_rank` while preserving `entered_at` and recording prior rank in history.
  - No-response: entry → `NO_RESPONSE`, removed from active display. Default policy is **operator action required (`NO_RESPONSE_POLICY=MANUAL_RETURN`)**: operator explicitly requeues to `WAITING` (sets `effective_wait_since = now()`, placing the patient at the back of their current priority band so re-entry is fair to others waiting in that band) or cancels. Per-queue clinical config (`autoRequeueOnNoResponse=true` + `maxRecallsBeforeRequeue` default 2, approved via queue config version approval) optionally enables automatic return to `WAITING` in the same `no-response` transaction when `no_response_count <= maxRecallsBeforeRequeue` (up to 2 automatic returns with default 2; subsequent no-response stays `NO_RESPONSE` for manual review).
  - Recall: allowed while entry `CALLED`/`RECALLED`; creates new `queue_calls` row (`RECALLED`), never overwrites prior call rows.
  - Transfer: source entry → `TRANSFERRED` (terminal for that row), new `queue_entries` row in target queue linked by `transferred_from_entry_id` in one transaction, carrying current valid triage classification snapshot; episode status adjusted to target workflow (`WAITING_FOR_CARE` or sector-appropriate status per explicit mapping).

### BD-06 — Patient self-service booking in MVP
- **TDD source:** §21.1 #6, §12.1 ("Patient portal … if enabled") | **Owner:** Manager | **Needed by:** M9 start
- **Question:** Is patient-facing self-service booking included in MVP?
- **Recommended default:** **No.** MVP implements staff-operated scheduling (Reception workspace) only. No public patient portal or unauthenticated booking endpoint is built. `appointment_types.self_bookable` flag reserved in schema for future use.

### BD-07 — Appointment confirmation and cancellation policies
- **TDD source:** §21.1 #7, §6.8, §8.7 | **Owner:** Manager + Hospital Operations | **Needed by:** M9 exit
- **Question:** Initial status on booking, who can confirm/cancel/reschedule, cutoff windows, late cancellations, and `NO_SHOW` marking.
- **Recommended default:** staff-created bookings default to `CONFIRMED` (`REQUESTED` allowed explicitly for pending review); cancel/reschedule allowed while status in `REQUESTED`/`CONFIRMED`; tenant cancellation cutoff default 0 hours before start for staff with reason recorded (configurable `cancellationCutoffMinutes`, default 0 for staff override; patient-facing cutoff irrelevant while BD-06 is No); `CHECKED_IN` cannot be cancelled (must follow episode flow); `NO_SHOW` marked manually by staff after `scheduled_start_at` (no silent background status mutation by default); `CHECKED_IN → IN_PROGRESS` via explicit staff endpoint `POST /appointments/{id}/start-service` (supporting endpoint, `appointment.manage`, audit only) and `IN_PROGRESS → COMPLETED` via `POST /appointments/{id}/complete` (also `CHECKED_IN → COMPLETED` directly). Where `source_appointment_id` links an appointment to a `care_episode`, episode consultation start/complete automatically advances the linked appointment `CHECKED_IN → IN_PROGRESS` / `IN_PROGRESS → COMPLETED` in the same transaction (still **zero** emergency queue side effects beyond the episode's own queue entry). All transitions write audit rows.

### BD-08 — Whether MVP stores clinical notes or only workflow metadata
- **TDD source:** §21.1 #8, §2.2 (clinical notes, diagnoses, orders, attachments need separate design), §6.9 (`triage_assessments.notes`) | **Owner:** Manager + Legal + Clinical Governance | **Needed by:** M5 real-data gate
- **Question:** TDD §2.2 excludes clinical notes/attachments unless separately approved, yet §6.9 lists `triage_assessments.notes`. What is stored in MVP?
- **Recommended default:** store **workflow and administrative metadata only** (classifications, statuses, timestamps, staff/room/queue IDs, contacts, protocol versions). Keep `triage_assessments.notes` column in the DB per §6.9 for forward compatibility but **disable note capture and return by default** (`TRIAGE_NOTES_ENABLED=false`, excluded from API responses and audit metadata when disabled). Consultation tables hold **no** free-text clinical note/diagnosis/order fields. S3 is used **only** for non-clinical report CSV exports (ADR-021), never clinical attachments.

### BD-09 — Supported notification channels
- **TDD source:** §21.1 #9, §6.13, §1.2 #12 | **Owner:** Manager + Operations + Legal | **Needed by:** M10 start
- **Question:** Which notification channels are in MVP, to whom (staff vs patients), and via which providers?
- **Recommended default:** internal staff notifications only (`INTERNAL` channel stored in `notifications` table and surfaced in staff web notification bell/list): outbox dead-letter alerts (ops/admin), identity reconciliation case assignments (identity steward). External patient messaging (`EMAIL`, `SMS`, `WHATSAPP`) is schema-supported but disabled by config (`EXTERNAL_NOTIFICATIONS_ENABLED=false`) until provider accounts, sender domains/numbers, message templates, opt-out wording, and per-message budget are approved.

### BD-10 — Public display ticket format and privacy review
- **TDD source:** §21.1 #10, §11.4, §12.2 | **Owner:** Manager + Privacy/Security Officer | **Needed by:** M6 exit (ticket format); M8 gate (display privacy sign-off)
- **Question:** Exact ticket format and privacy sign-off for small or specialized departments where a ticket/time could re-identify a patient.
- **Recommended default:** opaque per-queue daily ticket: 1–3 letter queue prefix + hyphen + zero-padded sequence reset daily per queue in facility timezone (default `A-001`, configurable prefix per queue, no patient-derived characters). Display shows **only** `ticket_number` and `room_label` (plus sector display title). Optional privacy hardening flag `DISPLAY_SHOW_ROOM_ONLY=false` (if enabled, shows room label without ticket in ultra-small sectors — default false). Privacy review checklist in M8 E13 spec must be signed before staging with real data.

### BD-11 — Workload scale targets, availability SLO, RPO and RTO
- **TDD source:** §15 ("Before production, define…"), §14.4 ("RPO and RTO are open business requirements and must not be assumed"), NFR-001/002 | **Owner:** Manager + Operations + Finance | **Needed by:** M10 load & restore drills (planning defaults usable now)
- **Question:** Expected tenant count, hospitals/sites per tenant, daily/peak registrations, concurrent staff, concurrent displays/WS connections, peak queue ops/sec, availability target, RPO/RTO.
- **Recommended default (synthetic load-test baseline, non-contractual):**
  - Scale dataset: 20 tenants; 3 hospitals / 10 sectors per tenant; 50,000 `tenant_patients` per large tenant (1M rows total to stress RLS + indexes honestly); 2,000 emergency episodes/day per tenant peak, 20 peak arrivals/min per sector.
  - Concurrency: 2,000 concurrent staff sessions; 500 concurrent displays/WebSocket connections; **50 `call-next` executions/second** burst across queues (and 10/s sustained on a single hot queue).
  - Targets to validate (§15 non-contractual): API p95 < 500 ms (excluding external IdP network latency), normal display delivery < 2 s (NFR-001, NFR-002).
  - Availability target: **99.9%** monthly for API/WS (proposed SLO). **RPO ≤ 5 minutes** (RDS PITR) and **RTO ≤ 60 minutes** (documented restore runbook + Multi-AZ failover) — proposed business targets for your approval, not assumed SLAs.

### BD-12 — AWS region, data residency, and Law 25,326 cross-border review
- **TDD source:** §13.4, §14.1, §21.2 (AWS region and data residency — technical recommendation mine, legal/residency basis yours) | **Owner:** Manager + Legal Counsel | **Needed by:** M10 Terraform apply (before any real data)
- **Question:** Which AWS region is legally and commercially approved to store/process Argentine patient data, and is cross-border transfer authorized?
- **Recommended default:** primary region **`sa-east-1` (São Paulo, Brazil)** for proximity to Argentina and regional data residency, keeping DB backups and KMS keys in the same region unless cross-region DR is explicitly approved (then requires cross-border legal review). All infrastructure is parameterized by region so `us-east-1` (N. Virginia, lower AWS service cost in some catalogs) can be selected instead without code changes — but only if Legal confirms cross-border transfer safeguards under Law 25,326 (art. 12 and AAIP resolutions). Technical controls support both; **compliance itself is not claimed from code alone** (§13.4).

### BD-13 — Retention schedule, disposal approvals, and data-subject rights
- **TDD source:** §7.3, §13.4 (access/rectification/erasure under Law 25,326) | **Owner:** Manager + Legal Counsel + Clinical Governance | **Needed by:** M10 disposal enable (schema/flags built with safe defaults)
- **Question:** Exact retention periods per data category, who approves disposal, and how access/rectification/erasure requests are fulfilled without corrupting clinical/audit history.
- **Recommended default (placeholder schedule for counsel sign-off; `RETENTION_DISPOSAL_ENABLED=false` always in MVP until set true by config after sign-off):**

| Data category | Placeholder retention after closure/creation | Disposal mode when enabled | Legal hold override |
|---|---|---|---|
| Clinical/workflow operational records (`care_episodes`, triage, queue, consultations) | 10 years from episode closure (typical health-record benchmark — **counsel to confirm**) | Pseudonymization/anonymization workflow preserving referential integrity, dual approval, never hard cascade delete | Always blocks |
| Tenant patient admin & contacts (`tenant_patients`, `patient_contacts`) | Life of local relationship + statutory period; anonymized on approved disposal | Anonymize local contact/admin fields; keep audit trail of action | Always blocks |
| Identity audit & merge trail (`patient_identity_audit`) | 10 years | Retain or aggregate-deidentify per legal ruling | Always blocks |
| General audit logs (`audit_logs`) | 5 years | Archive to cold storage then purge partition after expiry | Always blocks |
| Outbox events (published) | 30 days after `published_at` | Purge published rows in batches (never pending/failed/dead-letter) | N/A (non-clinical envelope) |
| Application/security operational logs | 90 days hot, 1 year archived (no PHI allowed) | Automated log retention policy | N/A |

  - **Data-subject rights procedure (documented runbook):** access requests fulfilled via audited tenant-scoped export of the requester's own tenant records (never other tenants'); rectification via permitted local attribute PATCH (`tenant_patients`/contacts) or superseding triage amendment (never silent rewrite of clinical/audit history); erasure requests checked against statutory retention and active `legal_holds`, then anonymized where permitted with an immutable record of the erasure action itself. Cross-tenant global identity erasure requires `IDENTITY_STEWARD` + Legal review.
