# Hospital Management & Patient Flow Platform

## Technical Design Document (TDD)

**Document ID:** HMP-TDD-001\
**Version:** 0.2\
**Status:** Draft for technical review\
**Date:** 2026-12-28\
**Product type:** Multi-tenant SaaS\
**Architecture:** Modular Monolith\
**Primary language:** English

------------------------------------------------------------------------

## Document control

  -----------------------------------------------------------------------
  Attribute                           Value
  ----------------------------------- -----------------------------------
  Product                             Hospital Management and Patient
                                      Flow Platform

  Intended audience                   Product, Architecture, Backend,
                                      Frontend, QA, DevOps, Security

  Primary deployment model            Shared SaaS infrastructure

  Initial cloud reference             AWS

  Database                            PostgreSQL

  Backend                             Node.js + TypeScript + Fastify

  Frontend                            React + TypeScript + Vite

  ORM                                 Prisma

  Real-time transport                 Socket.IO

  Status                              Architecture baseline; open
                                      decisions are explicitly identified
  -----------------------------------------------------------------------

## 1. Executive summary

The platform is a cloud-based, multi-tenant hospital management solution
focused on patient registration, appointment scheduling, emergency
department workflows, clinical triage, queue management, consultations,
and real-time patient calling displays.

The product is intended to be commercialized as Software as a Service
(SaaS). Multiple independent healthcare organizations (tenants) use a
common platform while their administrative and clinical data remain
isolated.

The platform supports a global patient identity model: a person can be
recognized across the platform, while each tenant maintains its own
local patient record and clinical/operational history. Sharing an
identity does **not** grant one tenant access to another tenant's
clinical records.

The initial implementation will use a Modular Monolith rather than
microservices. The same codebase will run as independently scalable API,
WebSocket, and background-worker processes. This provides clear module
boundaries without introducing premature distributed-system complexity.

### 1.1 Product goals

-   Improve patient flow and visibility across hospital departments.
-   Support both scheduled appointments and emergency care workflows.
-   Provide configurable, auditable queue management.
-   Deliver real-time patient calling to sector displays.
-   Support multiple hospitals and sites per tenant.
-   Provide a secure SaaS foundation with strong tenant isolation.
-   Allow future integration with external hospital and healthcare
    systems.

### 1.2 Core product capabilities

1.  Tenant and hospital administration.
2.  Global patient identity management.
3.  Tenant-specific patient records.
4.  User, role, and permission management.
5.  Hospital, site, sector, room, and professional management.
6.  Appointment scheduling.
7.  Emergency registration and care episodes.
8.  Clinician-operated triage and reassessment.
9.  Priority-based queue management.
10. Consultation and room assignment.
11. Real-time sector displays.
12. Notifications and background processing.
13. Reporting, audit, and operational monitoring.
14. External system integration.

### 1.3 Product principles

-   **Global identity, local care:** identity may be resolved globally;
    care records remain tenant-owned.
-   **Tenant isolation by design:** tenant context is enforced
    throughout the application and database layers.
-   **Clinical authority remains human:** triage and clinical decisions
    are made by authorized healthcare personnel under approved
    protocols.
-   **Appointments and emergency queues are separate domains.**
-   **Critical operations are transactional and concurrency-safe.**
-   **Real-time delivery is recoverable:** database state is
    authoritative; WebSocket messages are notifications, not the source
    of truth.
-   **Configuration over customer-specific forks:** tenant and sector
    differences should be modeled as configuration where safe and
    appropriate.

------------------------------------------------------------------------

## 2. Scope

### 2.1 Initial scope

The first product increment includes:

-   Tenant onboarding and configuration.
-   Hospital, site, sector, room, and professional administration.
-   User authentication, tenant membership, roles, and permissions.
-   Global patient identity creation and matching.
-   Tenant-specific patient registration.
-   Emergency registration and care episode lifecycle.
-   Triage assessment history.
-   Queue creation, prioritization, calling, recall, no-response, and
    transfer.
-   Consultation lifecycle and room assignment.
-   One or more authenticated displays per sector.
-   Appointment scheduling foundation.
-   Audit logging and operational reporting.
-   Cloud deployment, monitoring, backup, and recovery foundations.

### 2.2 Explicitly out of scope for MVP

Unless separately approved, the MVP does not implement:

-   A complete Electronic Health Record (EHR/EMR).
-   Electronic prescriptions.
-   Laboratory or imaging information systems.
-   Billing, insurance claims, or revenue cycle management.
-   Pharmacy inventory.
-   Bed management.
-   Autonomous diagnosis or AI-generated triage.
-   Full national or international interoperability certification.
-   Native iOS/Android applications.
-   Advanced clinical decision support.

The data model must not imply that the MVP is a complete clinical record
system. Clinical notes, diagnoses, orders, attachments, and document
retention require separate product and regulatory design if introduced.

------------------------------------------------------------------------

## 3. Terminology and organizational model

### 3.1 Organizational hierarchy

``` text
Platform
  └── Tenant
       └── Hospital
            └── Site
                 └── Sector
                      └── Room
```

-   **Platform:** SaaS service operated by the vendor.
-   **Tenant:** customer organization contracting the platform. It may
    be an independent hospital or a group operating multiple hospitals.
-   **Hospital:** institution owned or operated by a tenant.
-   **Site:** physical location or campus of a hospital.
-   **Sector:** operational department, such as Emergency, Pediatrics,
    or Cardiology.
-   **Room:** physical consultation or treatment room.

A tenant is not necessarily equivalent to one hospital.

### 3.2 Patient identity hierarchy

``` text
GlobalPatient
  ├── PatientIdentifier
  ├── TenantPatient (Tenant A)
  │    ├── CareEpisode
  │    ├── Appointment
  │    └── local contacts / administrative data
  └── TenantPatient (Tenant B)
       ├── CareEpisode
       ├── Appointment
       └── local contacts / administrative data
```

A `GlobalPatient` represents a person. A `TenantPatient` represents that
person's administrative relationship with one tenant. Clinical and
operational records reference `TenantPatient`, not `GlobalPatient`.

### 3.3 Core domain distinctions

-   `Appointment`: a scheduled reservation for a future service.
-   `CareEpisode`: a specific care encounter or visit.
-   `TriageAssessment`: a time-stamped clinical assessment within an
    episode.
-   `Queue`: an operational waiting line for a sector or workflow.
-   `QueueEntry`: one participation of an episode in a queue.
-   `QueueCall`: an auditable attempt to call a patient.
-   `Consultation`: a professional care interaction.
-   `RoomAssignment`: a time-bounded assignment of a room to a
    professional or consultation.

A single care episode may have multiple queue entries, calls,
consultations, and observation stages.

------------------------------------------------------------------------

## 4. Architecture overview

### 4.1 Selected architecture

**Modular Monolith** with three independently deployable process types:

1.  API Server
2.  WebSocket Server
3.  Background Worker

All processes use the same application codebase and module contracts.
They may be scaled independently.

### 4.2 High-level architecture

``` mermaid
flowchart TB
  subgraph Clients
    Patient[Patient Portal]
    Reception[Reception UI]
    Triage[Triage UI]
    Clinical[Professional UI]
    Admin[Administration UI]
    Display[Sector Displays]
  end

  subgraph Edge[Cloud Edge]
    WAF[WAF / Rate Limiting]
    ALB[Application Load Balancer]
  end

  subgraph App[Application Processes]
    API[Fastify API]
    WS[Socket.IO Server]
    Worker[Background Worker]
  end

  subgraph Data[Data Services]
    DB[(PostgreSQL)]
    Redis[(Redis)]
    S3[(Object Storage)]
  end

  subgraph Ops[Operations]
    Secrets[Secrets Manager / KMS]
    Observability[Logs / Metrics / Traces]
  end

  Patient --> WAF
  Reception --> WAF
  Triage --> WAF
  Clinical --> WAF
  Admin --> WAF
  Display --> WAF
  WAF --> ALB
  ALB --> API
  ALB --> WS
  API --> DB
  API --> Redis
  API --> S3
  WS --> Redis
  WS --> DB
  Worker --> DB
  Worker --> Redis
  Worker --> S3
  API --> Secrets
  Worker --> Secrets
  API --> Observability
  WS --> Observability
  Worker --> Observability
```

### 4.3 Backend technology baseline

  -----------------------------------------------------------------------
  Concern                 Proposed technology     Notes
  ----------------------- ----------------------- -----------------------
  Runtime                 Node.js LTS             Pin supported runtime
                                                  version

  Language                TypeScript              Strict compiler
                                                  settings

  HTTP                    Fastify                 Schema-driven
                                                  validation and OpenAPI

  ORM                     Prisma                  Use SQL migrations for
                                                  advanced PostgreSQL
                                                  features

  Database                PostgreSQL              Primary transactional
                                                  store

  Validation              Zod                     Request and domain
                                                  boundary validation

  API specification       OpenAPI                 Generated and
                                                  version-controlled

  Real-time               Socket.IO               Tenant/sector scoped
                                                  rooms

  Cache / Pub-Sub         Redis                   Optional acceleration
                                                  and fan-out

  Background work         Dedicated worker        Outbox, notifications,
                                                  scheduled tasks

  Unit testing            Vitest                  Domain and application
                                                  tests

  E2E                     Playwright              Browser workflow tests

  Logging                 Structured JSON         Correlation IDs; no
                                                  unnecessary PHI
  -----------------------------------------------------------------------

### 4.4 Frontend baseline

  Concern      Proposed technology
  ------------ ----------------------------------
  Framework    React
  Language     TypeScript
  Build        Vite
  API          REST/JSON
  Real-time    Socket.IO client
  Forms        React Hook Form + Zod (proposal)
  UI testing   Vitest + React Testing Library
  E2E          Playwright

The frontend should provide role-specific workspaces while reusing
design-system components. Public displays should be a separate
kiosk-oriented application or isolated frontend entry point.

### 4.5 Module boundaries

Suggested backend modules:

-   `platform`
-   `tenants`
-   `identity-access`
-   `patient-identity`
-   `patients`
-   `hospital-structure`
-   `professionals`
-   `scheduling`
-   `care-episodes`
-   `triage`
-   `queues`
-   `consultations`
-   `displays`
-   `notifications`
-   `reporting`
-   `audit`
-   `integrations`

A module owns its business rules and persistence operations. Other
modules should call its application interfaces rather than directly
modifying its tables.

------------------------------------------------------------------------

## 5. Multi-tenancy and security boundaries

### 5.1 Database strategy

Initial strategy: **shared PostgreSQL database, shared schema, tenant
discriminator columns**.

Advantages: - Lower operational cost. - Centralized migrations and
releases. - Efficient infrastructure utilization. - Straightforward
tenant onboarding.

The design should permit a future enterprise deployment profile with a
dedicated database or private environment. This should be achieved
through deployment and configuration boundaries, not customer-specific
code forks.

### 5.2 Tenant context

Tenant context is resolved from the authenticated identity and validated
membership. A hostname or tenant selector may help identify the
requested tenant, but it is not authoritative by itself.

``` typescript
interface TenantContext {
  tenantId: string;
  userId: string;
  roles: string[];
  permissions: string[];
  correlationId: string;
}
```

Rules:

-   Never trust a client-supplied `tenant_id` without validation.
-   Verify that the user has an active membership in the selected
    tenant.
-   Pass tenant context explicitly through application services.
-   Include tenant scope in repository queries.
-   Enforce tenant scope with PostgreSQL RLS as defense in depth.
-   Apply equivalent isolation to cache keys, object storage paths,
    events, and WebSocket rooms.

### 5.3 PostgreSQL Row Level Security

Illustrative policy:

``` sql
ALTER TABLE care_episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_episodes FORCE ROW LEVEL SECURITY;

CREATE POLICY care_episode_tenant_policy
ON care_episodes
USING (
  tenant_id = current_setting('app.tenant_id', true)::uuid
)
WITH CHECK (
  tenant_id = current_setting('app.tenant_id', true)::uuid
);
```

Set tenant context transaction-locally:

``` sql
SELECT set_config('app.tenant_id', :tenant_id, true);
```

Important implementation requirements:

-   Use transaction-local settings (`true`) to avoid tenant context
    leaking through pooled connections.
-   The runtime database role must not own protected tables and must not
    have `BYPASSRLS`.
-   Test RLS using the same database role used by the application.
-   Ensure every tenant-scoped table has a policy.
-   Treat background jobs and platform administration as explicit,
    separately authorized access paths.
-   Do not assume ORM filters replace RLS.

Prisma does not automatically provide a complete RLS context
abstraction. Implement and test a transaction wrapper that sets the
tenant context before executing tenant-scoped queries. Review connection
pooling and transaction behavior carefully.

### 5.4 Composite tenant integrity

Tenant-scoped foreign keys should include `tenant_id` where appropriate.

Example:

``` sql
ALTER TABLE tenant_patients
  ADD CONSTRAINT uq_tenant_patients_tenant_id_id
  UNIQUE (tenant_id, id);

ALTER TABLE care_episodes
  ADD CONSTRAINT fk_care_episode_tenant_patient
  FOREIGN KEY (tenant_id, tenant_patient_id)
  REFERENCES tenant_patients (tenant_id, id);
```

This prevents a record from referencing another tenant's patient record
even if application code has a defect.

### 5.5 Global identity security boundary

Global identity records are not ordinary tenant records. They require a
dedicated service boundary and narrowly scoped permissions.

A tenant-facing workflow may request identity matching, but the response
should disclose only the minimum information needed to safely resolve or
create a local patient record.

Do not expose: - Other tenants' names or membership lists. - Other
hospitals' medical record numbers. - Other tenants' care episodes. -
Other tenants' appointments or clinical information.

Global identity access must be audited. Identity matching must not
become a cross-tenant patient directory.

------------------------------------------------------------------------

## 6. Data model

### 6.1 Modeling conventions

-   Primary keys: UUID.
-   Timestamps: `timestamptz`, stored in UTC.
-   Dates without time: PostgreSQL `date`.
-   Monetary values, if introduced: fixed precision numeric, not
    floating point.
-   Enumerations: application-level enums or controlled lookup tables.
    Prefer lookup/configuration tables for values that hospitals may
    configure.
-   Soft deletion: use only where legally and operationally appropriate.
    Clinical and audit records should generally be retained with
    explicit status/correction workflows rather than silently deleted.
-   Every tenant-scoped table includes `tenant_id`.
-   Use `created_at`, `updated_at`, and where needed `created_by`,
    `updated_by`.
-   Avoid storing derived values if they can be safely calculated;
    snapshot values when historical meaning must be preserved.

### 6.2 Entity relationship diagram

``` mermaid
erDiagram
  TENANT ||--o{ HOSPITAL : owns
  HOSPITAL ||--o{ SITE : contains
  SITE ||--o{ SECTOR : contains
  SECTOR ||--o{ ROOM : contains

  GLOBAL_PATIENT ||--o{ PATIENT_IDENTIFIER : has
  GLOBAL_PATIENT ||--o{ TENANT_PATIENT : linked_to
  TENANT ||--o{ TENANT_PATIENT : registers

  TENANT_PATIENT ||--o{ CARE_EPISODE : has
  TENANT_PATIENT ||--o{ APPOINTMENT : books
  CARE_EPISODE ||--o{ TRIAGE_ASSESSMENT : assessed_by
  CARE_EPISODE ||--o{ QUEUE_ENTRY : enters
  QUEUE ||--o{ QUEUE_ENTRY : contains
  QUEUE_ENTRY ||--o{ QUEUE_CALL : receives
  CARE_EPISODE ||--o{ CONSULTATION : receives
  CONSULTATION ||--o{ ROOM_ASSIGNMENT : uses

  TENANT ||--o{ PROFESSIONAL : employs
  TENANT ||--o{ USER_TENANT_MEMBERSHIP : has
  TENANT ||--o{ QUEUE : configures
  SECTOR ||--o{ QUEUE : operates
  SECTOR ||--o{ DISPLAY_DEVICE : displays
```

### 6.3 Global identity tables

#### `global_patients`

  -----------------------------------------------------------------------
  Column                  Type                    Constraints / notes
  ----------------------- ----------------------- -----------------------
  `id`                    uuid                    PK

  `first_name`            text                    Sensitive personal data

  `last_name`             text                    Sensitive personal data

  `birth_date`            date                    Nullable if unknown

  `identity_status`       text/enum               `ACTIVE`,
                                                  `UNDER_REVIEW`,
                                                  `MERGED`, `INACTIVE`

  `merged_into_id`        uuid                    Nullable
                                                  self-reference;
                                                  controlled merge only

  `created_at`            timestamptz             Required

  `updated_at`            timestamptz             Required
  -----------------------------------------------------------------------

Do not use name and date of birth as a unique key. Names can change and
are not reliable identity keys.

#### `patient_identifiers`

  Column                  Type          Constraints / notes
  ----------------------- ------------- --------------------------------------------
  `id`                    uuid          PK
  `global_patient_id`     uuid          FK to global patient
  `identifier_type`       text          DNI, passport, external ID, etc.
  `issuer_country`        char(2)       Nullable where not applicable
  `issuer`                text          Issuing authority
  `value_ciphertext`      bytea/text    Encrypted normalized value
  `lookup_token`          bytea         Keyed hash for exact matching, if approved
  `verification_status`   text          `UNVERIFIED`, `VERIFIED`, `REJECTED`
  `verified_at`           timestamptz   Nullable
  `created_at`            timestamptz   Required

Uniqueness should be defined on the issuer/type/lookup token only after
business and legal review. Do not create a global uniqueness constraint
that incorrectly assumes every identifier is unique across all issuers
and countries.

#### `patient_identity_audit`

Records identity creation, identifier changes, match decisions, merges,
unmerges, and authorized access. It must not store unnecessary plaintext
identifiers.

### 6.4 Tenant and access tables

#### `tenants`

-   `id` UUID PK
-   `legal_name`
-   `display_name`
-   `status` (`ACTIVE`, `SUSPENDED`, `PENDING`, `CLOSED`)
-   `timezone`
-   `default_locale`
-   `created_at`
-   `updated_at`

#### `users`

Platform user identity for authentication. Avoid duplicating
tenant-specific professional information here.

-   `id` UUID PK
-   `email`
-   `display_name`
-   `status`
-   `identity_provider_subject` (where applicable)
-   `created_at`
-   `updated_at`

#### `user_tenant_memberships`

-   `id` UUID PK
-   `tenant_id` FK
-   `user_id` FK
-   `status`
-   `created_at`
-   Unique `(tenant_id, user_id)`

#### `roles`, `permissions`, `role_permissions`, `user_roles`

Use tenant-scoped role assignments. Platform-level roles must be
separated from tenant roles. Permissions should describe
actions/resources, not just UI pages.

### 6.5 Tenant patient tables

#### `tenant_patients`

  Column                    Type          Constraints / notes
  ------------------------- ------------- -----------------------------
  `id`                      uuid          PK
  `tenant_id`               uuid          Required
  `global_patient_id`       uuid          FK to global identity
  `medical_record_number`   text          Local MRN
  `status`                  text          Local administrative status
  `registered_at`           timestamptz   Required
  `created_at`              timestamptz   Required
  `updated_at`              timestamptz   Required

Constraints: - Unique `(tenant_id, id)`. - Unique
`(tenant_id, global_patient_id)` unless product rules explicitly permit
multiple local charts for one identity. - Unique
`(tenant_id, medical_record_number)` where MRN is present.

#### `patient_contacts`

Tenant-local contact details and contact preferences. Do not assume
global contact information is suitable for every hospital.

Suggested columns: - `id`, `tenant_id`, `tenant_patient_id` -
`contact_type` - `contact_value` (encrypted where appropriate) -
`is_primary` - `verified_at` - `created_at`, `updated_at`

### 6.6 Hospital structure tables

#### `hospitals`

-   `id`, `tenant_id`
-   `name`
-   `code`
-   `status`
-   `created_at`, `updated_at`

#### `sites`

-   `id`, `tenant_id`, `hospital_id`
-   `name`, `code`, `address`
-   `timezone`, `status`

#### `sectors`

-   `id`, `tenant_id`, `site_id`
-   `name`, `code`
-   `sector_type`
-   `status`
-   `configuration` (only for non-sensitive, versioned settings; avoid
    unstructured business-critical JSON)

#### `rooms`

-   `id`, `tenant_id`, `sector_id`
-   `name`, `code`
-   `room_type`
-   `status`

Use composite foreign keys to enforce tenant consistency between
hierarchy levels.

### 6.7 Professional tables

#### `professionals`

Represents a healthcare professional's tenant-local profile, not their
login identity.

-   `id`, `tenant_id`
-   `user_id` nullable FK if the professional has a platform login
-   `professional_number` nullable
-   `first_name`, `last_name`
-   `status`
-   `created_at`, `updated_at`

#### `specialties`

-   `id`, `tenant_id`
-   `name`, `code`
-   `status`

#### `professional_assignments`

-   `id`, `tenant_id`, `professional_id`
-   `sector_id`
-   `valid_from`, `valid_to`
-   `assignment_type`
-   `status`

A professional may work in multiple sectors over time.

### 6.8 Scheduling tables

#### `schedules`

-   `id`, `tenant_id`
-   `professional_id`
-   `sector_id` nullable
-   `room_id` nullable
-   `weekday`
-   `start_time`, `end_time`
-   `valid_from`, `valid_to`
-   `timezone`
-   `status`

Define how holidays, exceptions, breaks, and daylight-saving transitions
are handled. Do not rely only on recurring weekly rows for actual
availability.

#### `schedule_exceptions`

-   `id`, `tenant_id`, `schedule_id`
-   `exception_date`
-   `start_at`, `end_at` nullable
-   `exception_type` (`UNAVAILABLE`, `ADDITIONAL_AVAILABILITY`, etc.)
-   `reason`

#### `appointments`

-   `id`, `tenant_id`, `tenant_patient_id`
-   `professional_id`
-   `sector_id`
-   `room_id` nullable
-   `scheduled_start_at`, `scheduled_end_at`
-   `status`
-   `reason` or appointment type
-   `created_by`
-   `idempotency_key` where appropriate
-   `created_at`, `updated_at`

Use database constraints or transaction-safe reservation logic to
prevent overlapping bookings for exclusive resources. The exact policy
depends on whether the professional, room, or both are exclusive
resources.

Suggested status values: `REQUESTED`, `CONFIRMED`, `CHECKED_IN`,
`IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `NO_SHOW`.

### 6.9 Care episode and triage tables

#### `care_episodes`

-   `id`, `tenant_id`, `tenant_patient_id`
-   `hospital_id`, `site_id`, `sector_id`
-   `episode_number` (tenant-local human-readable identifier)
-   `episode_type` (`EMERGENCY`, `SCHEDULED`, `WALK_IN`, etc.)
-   `status`
-   `opened_at`, `closed_at`
-   `arrival_source`
-   `created_by`
-   `created_at`, `updated_at`

Unique constraints should cover tenant-local episode numbers and
composite tenant references.

Suggested statuses: `REGISTERED`, `WAITING_FOR_TRIAGE`,
`TRIAGE_IN_PROGRESS`, `WAITING_FOR_CARE`, `IN_CONSULTATION`,
`UNDER_OBSERVATION`, `REFERRED`, `DISCHARGED`, `CANCELLED`.

Transitions must be explicitly defined. A status field alone is not
sufficient: state transitions must be validated by domain logic and
audited.

#### `triage_protocols`

-   `id`, `tenant_id`
-   `name`, `version`
-   `effective_from`, `effective_to`
-   `status`
-   `configuration` only where a structured, versioned protocol
    representation is approved

#### `triage_assessments`

-   `id`, `tenant_id`, `care_episode_id`
-   `protocol_id`, `protocol_version`
-   `classification`
-   `assessed_at`
-   `assessed_by`
-   `notes` subject to clinical access policy
-   `supersedes_assessment_id` nullable
-   `created_at`

Assessments are append-only from the application's perspective.
Corrections should create an auditable amendment or superseding
assessment rather than silently overwriting the original.

### 6.10 Queue tables

#### `queues`

-   `id`, `tenant_id`, `sector_id`
-   `name`, `code`
-   `queue_type`
-   `status`
-   `configuration_version`
-   `created_at`, `updated_at`

#### `queue_entries`

-   `id`, `tenant_id`, `queue_id`, `care_episode_id`
-   `ticket_number`
-   `status`
-   `entered_at`
-   `called_at` nullable
-   `arrived_at` nullable
-   `completed_at` nullable
-   `priority_snapshot` or classification snapshot as required for
    historical explanation
-   `sequence_number`
-   `created_at`, `updated_at`

A care episode may have multiple queue entries over its lifecycle. A
queue entry belongs to one queue.

#### `queue_calls`

-   `id`, `tenant_id`, `queue_entry_id`
-   `professional_id`
-   `room_id`
-   `call_number`
-   `called_at`
-   `result` (`CALLED`, `RECALLED`, `ARRIVED`, `NO_RESPONSE`, etc.)
-   `created_at`

Every call attempt is retained. Do not overwrite the prior call
timestamp when recalling a patient.

### 6.11 Consultation tables

#### `consultations`

-   `id`, `tenant_id`, `care_episode_id`
-   `professional_id`
-   `sector_id`
-   `status`
-   `started_at`, `completed_at`
-   `created_at`, `updated_at`

Suggested statuses: `PENDING`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`.

#### `room_assignments`

-   `id`, `tenant_id`, `consultation_id`
-   `room_id`
-   `assigned_at`, `released_at`
-   `assigned_by`

Assignments are time-bounded and auditable.

### 6.12 Display and event tables

#### `display_devices`

-   `id`, `tenant_id`, `site_id`, `sector_id`
-   `device_name`
-   `credential_hash` or secure credential reference
-   `status`
-   `last_seen_at`
-   `created_at`, `updated_at`

Each display has its own credentials. Credentials must be revocable and
rotated.

#### `outbox_events`

-   `id` UUID PK
-   `tenant_id` nullable for explicitly global events
-   `aggregate_type`
-   `aggregate_id`
-   `event_type`
-   `event_version`
-   `payload` JSONB
-   `occurred_at`
-   `published_at` nullable
-   `attempt_count`
-   `next_attempt_at`
-   `last_error` sanitized
-   `created_at`

Outbox payloads must contain only the data needed by consumers. Do not
put unnecessary patient identifiers or clinical data into event
payloads.

### 6.13 Audit and notifications

#### `audit_logs`

Record actor, tenant, action, resource type/id, timestamp, outcome,
correlation ID, and relevant metadata. Avoid copying sensitive clinical
content into audit records.

#### `notifications`

Track recipient reference, channel, template, delivery status, attempt
count, provider reference, and timestamps. Store only the minimum data
required for delivery and troubleshooting.

------------------------------------------------------------------------

## 7. Database integrity, indexes, and retention

### 7.1 Indexing baseline

At minimum, evaluate indexes for:

-   Every tenant-scoped table: `(tenant_id, id)` where needed for
    composite references.
-   `tenant_patients`: `(tenant_id, medical_record_number)` unique;
    `(tenant_id, global_patient_id)` unique.
-   `care_episodes`: `(tenant_id, status, opened_at)`;
    `(tenant_id, tenant_patient_id, opened_at DESC)`.
-   `triage_assessments`:
    `(tenant_id, care_episode_id, assessed_at DESC)`.
-   `queue_entries`: `(tenant_id, queue_id, status, entered_at)`.
-   `queue_entries`: partial index for active/waiting entries, based on
    actual query patterns.
-   `appointments`: `(tenant_id, professional_id, scheduled_start_at)`.
-   `appointments`: `(tenant_id, room_id, scheduled_start_at)` where
    room scheduling is used.
-   `outbox_events`: `(published_at, next_attempt_at)` for pending event
    processing.
-   `audit_logs`: `(tenant_id, occurred_at DESC)` and resource lookup
    indexes.

Indexes must be validated against production-like query plans and data
volumes.

### 7.2 Concurrency and consistency

-   Use transactions for multi-entity critical operations.
-   Use row locking or another proven atomic selection mechanism for
    queue calling.
-   Use unique constraints as the final defense against duplicate
    reservations.
-   Use idempotency keys for retryable registration and booking
    commands.
-   Make event consumers idempotent.
-   Define transaction isolation levels intentionally; do not use
    serializable isolation everywhere by default.
-   Avoid long-running transactions.

### 7.3 Retention and deletion

Retention periods must be defined by legal, clinical, contractual, and
operational requirements.

The platform must support: - Retention policies by data category. -
Legal holds where required. - Auditable correction and deletion
workflows. - Secure disposal when legally permitted. - Backup retention
and expiration. - Separation between operational logs and clinical
records.

Do not implement blanket cascading deletion across patient, episode,
triage, and audit data.

------------------------------------------------------------------------

## 8. API design

### 8.1 API conventions

-   Base path: `/api/v1`.
-   REST/JSON for request-response operations.
-   OpenAPI specification is the contract.
-   UUIDs for resource identifiers.
-   UTC timestamps in ISO 8601 format.
-   Consistent pagination and error formats.
-   Validate all request bodies, parameters, and query strings.
-   Authenticate every non-public endpoint.
-   Authorize every operation against tenant context and resource scope.
-   Never expose internal database structure as the API contract.

Example success response:

``` json
{
  "data": {
    "id": "uuid",
    "status": "REGISTERED"
  },
  "meta": {
    "requestId": "correlation-id"
  }
}
```

Example error response:

``` json
{
  "error": {
    "code": "RESOURCE_NOT_FOUND",
    "message": "The requested resource was not found.",
    "requestId": "correlation-id"
  }
}
```

Avoid revealing whether a resource exists in another tenant.
Cross-tenant access should generally return the same externally
observable result as a nonexistent resource.

### 8.2 Authentication and user APIs

  Method   Endpoint                  Purpose
  -------- ------------------------- ----------------------------
  GET      `/users/me`               Current authenticated user
  GET      `/users`                  List tenant users
  POST     `/users`                  Invite/create user
  PATCH    `/users/{userId}`         Update user
  GET      `/roles`                  List roles
  POST     `/roles`                  Create tenant role
  PUT      `/users/{userId}/roles`   Assign roles

Authentication protocol endpoints may be delegated to an OIDC provider
rather than implemented as password endpoints in the application.

### 8.3 Tenant and organization APIs

  Method   Endpoint                           Purpose
  -------- ---------------------------------- ----------------------
  GET      `/tenants/current`                 Current tenant
  GET      `/tenants/current/configuration`   Tenant configuration
  PATCH    `/tenants/current/configuration`   Update configuration
  GET      `/hospitals`                       List hospitals
  POST     `/hospitals`                       Create hospital
  GET      `/sites`                           List sites
  POST     `/sites`                           Create site
  GET      `/sectors`                         List sectors
  POST     `/sectors`                         Create sector
  GET      `/rooms`                           List rooms
  POST     `/rooms`                           Create room

Tenant creation and suspension belong to a platform administration API
with separate privileges.

### 8.4 Patient APIs

  Method   Endpoint                               Purpose
  -------- -------------------------------------- -----------------------------------
  GET      `/patients`                            Search local patient records
  POST     `/patients`                            Create local patient record
  GET      `/patients/{patientId}`                Retrieve local patient record
  PATCH    `/patients/{patientId}`                Update permitted local attributes
  GET      `/patients/{patientId}/episodes`       List local care episodes
  GET      `/patients/{patientId}/appointments`   List local appointments

Patient search must be tenant-scoped and permission-filtered.

### 8.5 Global identity APIs

These APIs are internal or narrowly permissioned. They must not become a
general global patient directory.

  -------------------------------------------------------------------------------------------------
  Method                  Endpoint                                          Purpose
  ----------------------- ------------------------------------------------- -----------------------
  POST                    `/patient-identities/match`                       Request an authorized
                                                                            identity match

  POST                    `/patient-identities`                             Create global identity
                                                                            through controlled
                                                                            workflow

  POST                    `/patient-identities/{id}/identifiers`            Add identifier

  POST                    `/patient-identities/{id}/reconciliation-cases`   Open identity review
                                                                            case
  -------------------------------------------------------------------------------------------------

The match response should return only the minimum data needed to resolve
the local registration. Matching rules, consent/legal basis, and
operator visibility remain open product/legal decisions.

### 8.6 Professional and resource APIs

  Method   Endpoint                      Purpose
  -------- ----------------------------- -------------------------------
  GET      `/professionals`              Search professionals
  POST     `/professionals`              Register professional
  PATCH    `/professionals/{id}`         Update professional
  GET      `/specialties`                List specialties
  POST     `/professional-assignments`   Assign professional to sector
  GET      `/rooms/{id}/availability`    Check room availability

### 8.7 Appointment APIs

  Method   Endpoint                          Purpose
  -------- --------------------------------- --------------------------
  GET      `/appointments/availability`      Search available slots
  POST     `/appointments`                   Book appointment
  GET      `/appointments`                   Search appointments
  GET      `/appointments/{id}`              Appointment details
  POST     `/appointments/{id}/cancel`       Cancel appointment
  POST     `/appointments/{id}/reschedule`   Reschedule appointment
  POST     `/appointments/{id}/check-in`     Register patient arrival

Booking and rescheduling must be concurrency-safe. Support an
`Idempotency-Key` header for operations that clients may retry.

### 8.8 Emergency and care episode APIs

  -----------------------------------------------------------------------------------
  Method                  Endpoint                            Purpose
  ----------------------- ----------------------------------- -----------------------
  POST                    `/emergency/registrations`          Register emergency
                                                              arrival and create
                                                              episode

  GET                     `/care-episodes`                    Search episodes

  GET                     `/care-episodes/{id}`               Retrieve episode

  POST                    `/care-episodes/{id}/close`         Close episode

  POST                    `/care-episodes/{id}/refer`         Record referral

  POST                    `/care-episodes/{id}/observation`   Move to observation
                                                              workflow
  -----------------------------------------------------------------------------------

The emergency registration command should be idempotent and
transactionally create the required local records.

### 8.9 Triage APIs

  ------------------------------------------------------------------------------------------
  Method                  Endpoint                                   Purpose
  ----------------------- ------------------------------------------ -----------------------
  GET                     `/triage/pending`                          List episodes awaiting
                                                                     triage

  POST                    `/care-episodes/{id}/triage-assessments`   Create assessment

  GET                     `/care-episodes/{id}/triage-assessments`   Retrieve assessment
                                                                     history

  POST                    `/triage-assessments/{id}/amendments`      Record
                                                                     correction/amendment

  GET                     `/triage-protocols`                        List active protocols
  ------------------------------------------------------------------------------------------

Only authorized personnel may create or amend assessments. Preserve
protocol version and assessor identity.

### 8.10 Queue APIs

  -----------------------------------------------------------------------------------
  Method                  Endpoint                            Purpose
  ----------------------- ----------------------------------- -----------------------
  GET                     `/queues`                           List queues

  POST                    `/queues`                           Create queue

  GET                     `/queues/{id}`                      Queue state

  GET                     `/queues/{id}/entries`              Queue entries

  POST                    `/queues/{id}/entries`              Add eligible episode

  POST                    `/queues/{id}/call-next`            Atomically call next
                                                              eligible entry

  POST                    `/queue-entries/{id}/recall`        Recall patient

  POST                    `/queue-entries/{id}/no-response`   Record no response

  POST                    `/queue-entries/{id}/arrived`       Record patient arrival

  POST                    `/queue-entries/{id}/transfer`      Transfer to another
                                                              queue

  POST                    `/queue-entries/{id}/complete`      Complete queue
                                                              participation
  -----------------------------------------------------------------------------------

The `call-next` command must not accept a client-provided priority as
authoritative. The server evaluates eligibility and ordering using
approved configuration and clinical data.

### 8.11 Consultation APIs

  ---------------------------------------------------------------------------------------------------------------
  Method                  Endpoint                                                        Purpose
  ----------------------- --------------------------------------------------------------- -----------------------
  POST                    `/consultations`                                                Create consultation

  POST                    `/consultations/{id}/start`                                     Start consultation

  POST                    `/consultations/{id}/complete`                                  Complete consultation

  POST                    `/consultations/{id}/room-assignments`                          Assign room

  POST                    `/consultations/{id}/room-assignments/{assignmentId}/release`   Release room
  ---------------------------------------------------------------------------------------------------------------

### 8.12 Display APIs

  -----------------------------------------------------------------------------------
  Method                  Endpoint                            Purpose
  ----------------------- ----------------------------------- -----------------------
  POST                    `/display-devices/registration`     Register device through
                                                              enrollment flow

  GET                     `/display-devices/{id}/snapshot`    Obtain current display
                                                              state

  POST                    `/display-devices/{id}/heartbeat`   Device heartbeat

  POST                    `/display-devices/{id}/revoke`      Revoke device
  -----------------------------------------------------------------------------------

A display device must be bound to a tenant, site, and sector. Device
credentials must be unique, revocable, and stored securely.

### 8.13 Reporting APIs

  Method   Endpoint                        Purpose
  -------- ------------------------------- ----------------------
  GET      `/reports/queue-performance`    Queue metrics
  GET      `/reports/waiting-times`        Waiting time metrics
  GET      `/reports/appointments`         Appointment metrics
  GET      `/reports/emergency-activity`   Emergency activity
  GET      `/reports/triage-activity`      Triage activity

Reports must enforce tenant and role-level access. Aggregates should
avoid unnecessary disclosure of patient-level data.

------------------------------------------------------------------------

## 9. Critical workflows and sequence designs

### 9.1 Patient registration and identity resolution

``` mermaid
sequenceDiagram
  actor Reception
  participant API
  participant Identity as Identity Module
  participant Patient as Patient Module
  participant DB as PostgreSQL

  Reception->>API: Register patient
  API->>API: Authenticate and validate tenant membership
  API->>Identity: Request authorized identity match
  Identity->>DB: Search permitted identifiers
  DB-->>Identity: Match candidates

  alt One verified match
    Identity-->>API: GlobalPatient ID + minimal match result
  else No match
    Identity->>DB: Create GlobalPatient
    DB-->>Identity: GlobalPatient ID
    Identity-->>API: New GlobalPatient ID
  else Ambiguous match
    Identity-->>API: Manual review required
    API-->>Reception: Request authorized review
  end

  API->>Patient: Create or retrieve TenantPatient
  Patient->>DB: Persist tenant-scoped patient record
  DB-->>Patient: TenantPatient ID
  Patient-->>API: Local patient record
  API-->>Reception: Registration result
```

Design notes: - Use an idempotency key for registration requests. -
Avoid creating a new global identity before the matching workflow
reaches a safe decision. - Define recovery behavior if global identity
creation succeeds but local patient creation fails. - Consider a
controlled identity-registration state or compensating workflow rather
than assuming distributed atomicity. - Do not expose other tenant
memberships or clinical history.

### 9.2 Emergency registration

``` mermaid
sequenceDiagram
  actor Reception
  participant API
  participant Patient
  participant Episode
  participant DB

  Reception->>API: Register emergency arrival
  API->>API: Validate tenant and permissions
  API->>Patient: Resolve local patient
  Patient-->>API: TenantPatient ID
  API->>Episode: Create care episode
  Episode->>DB: Transaction: episode + audit + outbox
  DB-->>Episode: Commit
  Episode-->>API: Episode created
  API-->>Reception: Registration confirmed
```

### 9.3 Triage and queue assignment

``` mermaid
sequenceDiagram
  actor Clinician
  participant API
  participant Triage
  participant Queue
  participant DB

  Clinician->>API: Submit triage assessment
  API->>API: Authorize triage permission
  API->>Triage: Create assessment
  Triage->>DB: Persist immutable assessment + audit
  Triage->>Queue: Evaluate queue eligibility
  Queue->>DB: Create queue entry + outbox event
  DB-->>Queue: Commit
  Queue-->>API: Queue assignment result
  API-->>Clinician: Assessment recorded
```

Clinical classification and queue eligibility must follow approved,
versioned hospital protocols. The platform may execute configured
workflow rules but must not independently diagnose or make unapproved
clinical decisions.

### 9.4 Atomic call-next operation

``` mermaid
sequenceDiagram
  actor Professional
  participant API
  participant QueueService
  participant DB
  participant Outbox

  Professional->>API: Call next patient
  API->>QueueService: callNext(queue, professional, room)
  QueueService->>DB: Begin transaction
  QueueService->>DB: Validate room and professional
  QueueService->>DB: Select eligible entry with concurrency control
  QueueService->>DB: Mark entry as CALLED
  QueueService->>DB: Insert QueueCall
  QueueService->>Outbox: Insert PatientCalled event
  QueueService->>DB: Commit
  API-->>Professional: Call result
```

Implementation options include `SELECT ... FOR UPDATE SKIP LOCKED` or
another carefully tested atomic reservation strategy. The final approach
must be validated under concurrent load and must preserve clinical
ordering rules. `SKIP LOCKED` must not silently violate priority
ordering; selection and locking semantics require explicit tests.

### 9.5 Display synchronization

``` mermaid
sequenceDiagram
  participant Display
  participant WS as WebSocket Server
  participant API
  participant DB
  participant Worker
  participant Redis

  Display->>API: Request sector snapshot
  API->>DB: Read authorized display state
  DB-->>API: Current active calls
  API-->>Display: Snapshot
  Display->>WS: Authenticate and subscribe to sector
  WS->>Redis: Join tenant/sector channel

  Worker->>DB: Read pending outbox events
  Worker->>Redis: Publish event
  Redis-->>WS: Event
  WS-->>Display: PatientCalled update

  Note over Display,API: On reconnect, fetch a new snapshot before applying new events
```

The snapshot is authoritative. Events may be duplicated, delayed, or
missed during disconnection. Displays must reconcile against a fresh
snapshot after reconnecting.

------------------------------------------------------------------------

## 10. Event architecture and background processing

### 10.1 Transactional Outbox

For every important state change: 1. Update domain records. 2. Insert an
outbox event in the same database transaction. 3. Commit. 4. Worker
reads pending outbox records. 5. Worker publishes to Redis, WebSocket
infrastructure, or external providers. 6. Worker marks the event as
published or schedules a retry.

This avoids the dual-write failure where a database transaction commits
but event publication fails.

### 10.2 Initial event catalog

-   `PatientRegistered`
-   `CareEpisodeCreated`
-   `PatientTriaged`
-   `QueueEntryCreated`
-   `PatientCalled`
-   `PatientRecalled`
-   `PatientArrived`
-   `PatientTransferred`
-   `ConsultationStarted`
-   `ConsultationCompleted`
-   `CareEpisodeClosed`
-   `RoomStatusChanged`
-   `AppointmentBooked`
-   `AppointmentCancelled`

Events should include: - Event ID. - Event type and version. - Tenant ID
where applicable. - Aggregate type and ID. - Occurrence timestamp. -
Correlation/causation IDs where useful. - Minimal payload.

### 10.3 Delivery guarantees

Assume at-least-once delivery. Consumers must be idempotent.

Do not claim exactly-once delivery across PostgreSQL, Redis, WebSocket
clients, and external providers.

Use: - Unique event IDs. - Consumer deduplication where side effects
occur. - Retry with backoff. - Dead-letter or failed-event review. -
Outbox backlog monitoring. - Sanitized error records.

### 10.4 Redis role

Redis is an optimization and distribution mechanism, not the system of
record.

If Redis is unavailable: - Critical business transactions should still
be persisted. - Outbox events remain pending. - Real-time updates may be
delayed. - Displays recover by fetching a snapshot.

------------------------------------------------------------------------

## 11. Queue management design

### 11.1 Queue ordering

Emergency queues are not simple FIFO queues. Candidate selection may
consider: - Current approved triage classification. - Waiting time. -
Reassessment requirements. - Sector eligibility. - Operational rules. -
Temporary clinical or resource constraints.

Rules must be versioned, configurable within approved limits, and
auditable.

### 11.2 Priority snapshots

When an episode enters a queue, preserve the relevant
classification/rule version used at that time. If reassessment changes
eligibility or priority, record the new assessment and the resulting
queue decision. Do not silently rewrite history.

### 11.3 Queue state machine

Suggested `QueueEntry` states:

``` text
WAITING
  ├── CALLED
  │    ├── ARRIVED
  │    │    └── IN_SERVICE
  │    │         └── COMPLETED
  │    ├── RECALLED
  │    └── NO_RESPONSE
  ├── TRANSFERRED
  └── CANCELLED
```

This is illustrative. The final state machine must define allowed
transitions, retries, timeouts, and whether a no-response entry returns
to waiting or requires operator action.

### 11.4 Queue configuration

Configuration may include: - Queue name and sector. - Eligible episode
types. - Approved triage classifications. - Call behavior. - Recall
policy. - No-response policy. - Ticket format. - Display behavior. -
Operating hours.

Clinical configuration must be approved by the healthcare organization
and must not be changed by unauthorized administrators.

------------------------------------------------------------------------

## 12. Frontend applications and UX

### 12.1 Role-based workspaces

Initial user experiences:

-   Reception workspace: patient search, registration, appointment
    check-in, emergency arrival.
-   Triage workspace: pending triage, assessment entry, reassessment.
-   Professional workspace: queue view, call-next, patient arrival,
    consultation status.
-   Administration workspace: users, professionals, sectors, rooms,
    queues, displays, configuration.
-   Platform administration: tenant lifecycle and platform operations.
-   Patient portal: appointment discovery and management, if enabled.
-   Sector display: public-safe ticket and room information.

### 12.2 Display privacy

Public displays must not show: - Full patient names. - National
identifiers. - Diagnoses. - Triage notes. - Contact information. - Other
sensitive clinical details.

Use a non-identifying ticket reference and room number/name. Ticket
design must be reviewed for re-identification risks in small or
specialized departments.

### 12.3 Accessibility and usability

-   Large, readable typography for public displays.
-   High-contrast display mode.
-   Keyboard-friendly staff interfaces.
-   Clear error and loading states.
-   Avoid relying only on color to convey clinical or queue state.
-   Confirm high-impact actions.
-   Make current tenant, hospital, and sector context visible to staff.

------------------------------------------------------------------------

## 13. Security, privacy, and compliance

### 13.1 Authentication

Use OpenID Connect / OAuth 2.0 through a suitable identity provider.
Prefer established identity infrastructure over custom password/token
implementations.

Support: - Secure session lifecycle. - Token expiration and
revocation. - MFA for privileged roles where appropriate. - Account
recovery controls. - Tenant membership validation. - Device-specific
authentication for displays.

### 13.2 Authorization

Use RBAC with resource and tenant scope. Consider attribute-based checks
for sensitive clinical operations.

Examples of permissions: - `patient.read` - `patient.create` -
`patient.identity.match` - `triage.assess` - `triage.amend` -
`queue.call` - `queue.transfer` - `consultation.start` -
`tenant.configuration.update` - `display.device.manage`

Permissions should be checked server-side for every operation.

### 13.3 Sensitive data controls

-   Encrypt data in transit and at rest.
-   Use KMS-backed encryption for sensitive fields where appropriate.
-   Store lookup hashes using keyed HMAC rather than unsalted hashes for
    sensitive identifiers.
-   Restrict and audit global identity matching.
-   Avoid PHI in logs, metrics, traces, URLs, and event payloads.
-   Use synthetic or properly anonymized data in non-production.
-   Apply least privilege to database and cloud identities.
-   Separate platform administration from tenant clinical access.

### 13.4 Regulatory assessment

For Argentina, obtain legal and security review of applicable
personal-data and health-data requirements, including Law 25,326 and
relevant confidentiality, retention, consent/legal-basis, data-subject
rights, incident response, and cross-border transfer obligations.

Do not claim regulatory compliance solely because technical controls are
present. Compliance requires documented legal, organizational, and
technical assessment.

### 13.5 Threat modeling

Perform threat modeling for: - Cross-tenant data access. - Global
identity enumeration. - Patient identity collision or malicious merge. -
Privilege escalation. - Display device compromise. - WebSocket room
subscription abuse. - Insecure object storage access. - Insider
misuse. - Ransomware and data exfiltration. - Event replay and duplicate
processing.

------------------------------------------------------------------------

## 14. Cloud and deployment design

### 14.1 Reference AWS services

  Capability                   AWS service
  ---------------------------- ---------------------------------------
  Container runtime            ECS Fargate
  Container registry           ECR
  Load balancing               Application Load Balancer
  Relational database          RDS for PostgreSQL
  Cache / Pub-Sub              ElastiCache for Redis
  Object storage               S3
  Secrets                      Secrets Manager
  Encryption keys              KMS
  Monitoring                   CloudWatch
  DNS                          Route 53
  Edge delivery                CloudFront
  Network isolation            VPC, private subnets, security groups
  Web application protection   AWS WAF

This is a reference architecture, not a final cloud bill of materials.
Select service tiers after capacity, availability, residency, and cost
requirements are known.

### 14.2 Environments

-   Development
-   Test / CI
-   Staging
-   Production

Production patient data must not be copied to lower environments without
an approved de-identification process.

### 14.3 Deployment

Build immutable container images and deploy through a controlled CI/CD
pipeline.

Recommended pipeline: 1. Static analysis and formatting. 2. Unit tests.
3. Dependency and secret scanning. 4. Build. 5. Container vulnerability
scan. 6. Integration tests. 7. Migration validation. 8. Deploy to
staging. 9. Smoke and E2E tests. 10. Approved production rollout. 11.
Post-deployment health checks.

Database migrations must be backward-compatible where rolling
deployments require old and new application versions to coexist.

### 14.4 Backup and recovery

Define and test: - Automated backups. - Point-in-time recovery. - Backup
encryption. - Cross-region strategy if required. - Recovery runbooks. -
Periodic restore exercises. - RPO and RTO targets.

RPO and RTO are open business requirements and must not be assumed.

------------------------------------------------------------------------

## 15. Non-functional requirements

The following are proposed initial targets for validation, not
contractual SLAs.

  -----------------------------------------------------------------------
  ID                      Requirement             Initial target / design
                                                  intent
  ----------------------- ----------------------- -----------------------
  NFR-001                 API responsiveness      Target p95 below 500 ms
                                                  for normal operations,
                                                  excluding external
                                                  dependencies

  NFR-002                 Display event latency   Target normal delivery
                                                  within 2 seconds

  NFR-003                 Horizontal scalability  API, WebSocket, and
                                                  Worker can scale
                                                  independently

  NFR-004                 Tenant isolation        No unauthorized
                                                  cross-tenant access

  NFR-005                 Reliability             Critical operations
                                                  transactional and
                                                  idempotent

  NFR-006                 Recoverability          Display snapshot
                                                  reconciliation after
                                                  reconnect

  NFR-007                 Observability           Structured logs,
                                                  metrics, correlation
                                                  IDs

  NFR-008                 Maintainability         Automated tests,
                                                  modular boundaries,
                                                  documented migrations

  NFR-009                 Accessibility           Staff UI and displays
                                                  designed for accessible
                                                  use

  NFR-010                 Data protection         Encryption, least
                                                  privilege, audit,
                                                  retention controls
  -----------------------------------------------------------------------

Before production, define: - Expected tenant count. - Hospitals and
sites per tenant. - Daily and peak patient registrations. - Concurrent
staff users. - Concurrent displays and WebSocket connections. - Peak
queue operations per second. - Availability target. - RPO/RTO. - Data
retention. - Geographic/data residency constraints.

------------------------------------------------------------------------

## 16. Observability and operations

Monitor: - API availability and latency. - HTTP error rates. - Database
latency and connection pool saturation. - RLS and authorization
denials. - WebSocket connection counts and reconnect rates. - Display
last-seen status. - Queue call failures and contention. - Outbox backlog
and oldest pending event age. - Worker retries and dead-letter events. -
Notification delivery. - Storage growth and backup status.

Use correlation IDs across API requests, database operations, outbox
events, workers, and WebSocket delivery. Do not use patient identifiers
as metric labels.

Operational runbooks should cover database outage, Redis outage,
WebSocket outage, worker backlog, compromised display credentials,
tenant suspension, and backup restoration.

------------------------------------------------------------------------

## 17. Testing and verification strategy

### 17.1 Unit tests

Test domain rules: - Episode state transitions. - Triage assessment
validation. - Queue eligibility and ordering. - Queue entry state
transitions. - Appointment conflict rules. - Permission decisions. -
Tenant context requirements. - Identity matching decision logic.

### 17.2 Integration tests

Test: - Prisma repositories against PostgreSQL. - RLS using the
application database role. - Composite tenant foreign keys. -
Transaction boundaries. - Idempotency. - Outbox processing and
retries. - Redis publish/subscribe. - WebSocket authorization. - Object
storage access policy.

### 17.3 End-to-end scenarios

1.  Tenant onboarding.
2.  Hospital and sector configuration.
3.  User invitation and role assignment.
4.  New patient registration.
5.  Existing global identity match.
6.  Ambiguous identity review.
7.  Local patient record creation.
8.  Emergency episode creation.
9.  Triage assessment and reassessment.
10. Queue assignment.
11. Concurrent call-next attempts.
12. Patient arrival and consultation.
13. Queue transfer and re-entry.
14. Episode closure.
15. Appointment booking and cancellation.
16. Display event delivery and reconnect.
17. Tenant B attempting to access Tenant A resources.
18. Unauthorized global identity lookup.

### 17.4 Security acceptance tests

Cross-tenant isolation must be tested for every tenant-scoped resource
family, including: - Patients. - Episodes. - Triage assessments. -
Appointments. - Queues and entries. - Consultations. - Rooms and
professionals. - Documents and object storage. - Reports. - WebSocket
channels. - Cache entries.

Test both application authorization and database RLS. A test suite that
only mocks repositories is insufficient.

------------------------------------------------------------------------

## 18. Suggested repository structure

``` text
hospital-platform/
├── apps/
│   ├── web/                  # Staff and administration UI
│   ├── display/              # Public sector display
│   └── api/                  # API, WS and worker entry points
├── packages/
│   ├── domain/               # Domain types and rules
│   ├── contracts/            # API schemas and shared contracts
│   ├── ui/                   # Shared UI components
│   └── config/               # Shared lint/tsconfig settings
├── src/
│   ├── modules/
│   │   ├── tenants/
│   │   ├── identity-access/
│   │   ├── patient-identity/
│   │   ├── patients/
│   │   ├── hospital-structure/
│   │   ├── professionals/
│   │   ├── scheduling/
│   │   ├── care-episodes/
│   │   ├── triage/
│   │   ├── queues/
│   │   ├── consultations/
│   │   ├── displays/
│   │   ├── notifications/
│   │   ├── reporting/
│   │   └── audit/
│   ├── infrastructure/
│   │   ├── database/
│   │   ├── websocket/
│   │   ├── messaging/
│   │   ├── storage/
│   │   ├── security/
│   │   └── observability/
│   └── processes/
│       ├── api/
│       ├── websocket/
│       └── worker/
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
├── infra/
│   ├── terraform/
│   └── deployment/
└── docs/
    ├── TDD.md
    ├── ADR/
    ├── domain/
    └── runbooks/
```

This is a logical starting point. Avoid creating empty modules before
their responsibilities are understood. A monorepo is a proposal;
repository boundaries can be revisited.

------------------------------------------------------------------------

## 19. Delivery roadmap

  -----------------------------------------------------------------------
  Phase                   Scope                   Exit criteria
  ----------------------- ----------------------- -----------------------
  1\. Foundation          Repo, CI/CD, DB,        Authenticated
                          authentication, tenant  tenant-scoped request
                          context, audit          and tested RLS

  2\. Organization        Tenants, hospitals,     Tenant can configure
                          sites, sectors, rooms,  its operational
                          professionals           structure

  3\. Patient identity    Global identity,        New, matched, and
                          identifiers, matching,  ambiguous identity
                          local patient records   flows verified

  4\. Emergency           Care episode creation   Patient arrival creates
  registration            and lifecycle           one valid local episode

  5\. Triage              Protocol configuration, Authorized triage
                          assessments,            workflow with immutable
                          reassessment            history

  6\. Queue               Queue entries, priority Concurrency-safe queue
                          rules, call-next,       workflow
                          transfers               

  7\. Consultation        Professional/room       End-to-end emergency
                          assignment and          episode can be
                          consultation lifecycle  completed

  8\. Displays            Device enrollment,      Displays update and
                          snapshot, WebSocket,    recover after
                          outbox                  disconnection

  9\. Scheduling          Availability, booking,  Conflict-safe
                          cancellation, check-in  appointment workflow

  10\. Production         Reports, monitoring,    Security, load, backup,
  readiness               security, recovery      and operational
                                                  acceptance
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 20. Architecture Decision Records

  -----------------------------------------------------------------------
  ADR                     Decision                Status
  ----------------------- ----------------------- -----------------------
  ADR-001                 Modular Monolith for    Accepted
                          initial product         

  ADR-002                 Node.js + TypeScript    Accepted
                          backend                 

  ADR-003                 Fastify framework       Proposed

  ADR-004                 React + TypeScript      Proposed
                          frontend                

  ADR-005                 PostgreSQL primary      Accepted
                          database                

  ADR-006                 Shared database and     Accepted
                          schema for initial SaaS 

  ADR-007                 Tenant isolation        Accepted
                          through application     
                          controls, composite     
                          constraints, and RLS    

  ADR-008                 Global patient identity Accepted
                          with tenant-local       
                          patient records         

  ADR-009                 Clinical records remain Accepted
                          tenant-scoped           

  ADR-010                 Socket.IO for real-time Proposed
                          displays                

  ADR-011                 Transactional Outbox    Proposed
                          for reliable event      
                          publication             

  ADR-012                 AWS ECS Fargate         Proposed
                          reference deployment    

  ADR-013                 API, WebSocket, and     Accepted target
                          Worker as separate      
                          processes               

  ADR-014                 Support internal and    Accepted
                          external triage         
                          workflows               

  ADR-015                 Appointments and        Accepted
                          emergency queues are    
                          separate domains        
  -----------------------------------------------------------------------

Each accepted ADR should eventually have a separate record containing
context, alternatives, decision, consequences, and date.

------------------------------------------------------------------------

## 21. Open decisions and risks

### 21.1 Product decisions

-   Patient identity matching rules and visibility.
-   Legal basis and consent model for global identity resolution.
-   Identity merge/unmerge governance.
-   Exact triage standard and protocol ownership.
-   Queue prioritization and reassessment rules.
-   Whether patient self-service booking is included in MVP.
-   Appointment confirmation and cancellation policies.
-   Whether the MVP stores clinical notes or only workflow metadata.
-   Supported notification channels.
-   Public display ticket format and privacy review.

### 21.2 Technical decisions

-   Identity provider selection.
-   Monorepo versus separate repositories.
-   Frontend state management.
-   Exact Prisma/RLS transaction integration.
-   Redis necessity and topology for MVP.
-   Object storage document model.
-   Event schema governance and versioning.
-   Appointment conflict enforcement strategy.
-   Search implementation for patient identity.
-   AWS region and data residency.
-   Infrastructure as Code tool and deployment strategy.

### 21.3 Principal risks

  -----------------------------------------------------------------------
  Risk                    Impact                  Mitigation
  ----------------------- ----------------------- -----------------------
  Global identity         Wrong-person            Conservative matching,
  collision               association             manual review, audit,
                                                  merge controls

  Cross-tenant data       Critical privacy breach RLS, composite FKs,
  leakage                                         explicit tenant
                                                  context, security tests

  Queue race condition    Duplicate or incorrect  Atomic reservation, DB
                          patient call            constraints,
                                                  concurrency tests

  Lost real-time event    Stale display           Transactional Outbox,
                                                  retries, snapshot
                                                  reconciliation

  Clinical workflow       Patient safety risk     Approved protocols,
  misconfiguration                                restricted
                                                  configuration, audit

  Scope expansion into    Delivery delay and      Explicit MVP boundaries
  full EHR                regulatory complexity   

  Unclear operational     Cost or performance     Define workload
  scale                   issues                  assumptions and load
                                                  tests

  Unclear legal basis for Privacy/compliance risk Legal review before
  global matching                                 enabling cross-tenant
                                                  matching
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 22. MVP acceptance criteria

The MVP is acceptable when the following end-to-end capabilities are
demonstrated:

1.  A platform administrator can provision a tenant.
2.  A tenant administrator can configure hospitals, sites, sectors,
    rooms, professionals, users, and queues.
3.  A patient can be registered using a new or existing global identity,
    subject to the approved matching policy.
4.  Each tenant receives its own local patient record.
5.  A tenant cannot retrieve another tenant's patient or clinical
    records.
6.  Reception can register an emergency arrival and create a care
    episode.
7.  Authorized clinical personnel can create and reassess triage
    assessments.
8.  Eligible episodes can be assigned to queues using approved rules.
9.  Concurrent call-next operations cannot reserve the same queue entry.
10. Calls, recalls, arrivals, no-responses, and transfers are auditable.
11. A professional can start and complete a consultation.
12. A sector display can authenticate, load a snapshot, receive updates,
    and recover after network interruption.
13. Critical events are recoverable through the outbox mechanism.
14. The system can onboard a second tenant without a separate
    application deployment.
15. Security tests verify tenant isolation across API, database, cache,
    storage, reports, and WebSocket channels.

------------------------------------------------------------------------

## 23. Recommended next design artifacts

This TDD is the product-level technical baseline. Before implementation,
create the following detailed artifacts:

1.  **Database Design Specification:** complete column-level schema,
    Prisma models, SQL constraints, indexes, RLS policies, and migration
    strategy.
2.  **Domain State Machines:** allowed transitions for CareEpisode,
    QueueEntry, Appointment, Consultation, and DisplayDevice.
3.  **API Contract:** OpenAPI specification with request/response
    schemas, error codes, permissions, and idempotency behavior.
4.  **Functional Specification:** user stories, use cases, acceptance
    criteria, and role-based workflows.
5.  **Security Design:** threat model, data classification, identity
    matching policy, and access-control matrix.
6.  **Deployment Design:** AWS network topology, ECS services, RDS/Redis
    sizing assumptions, CI/CD, backup, and recovery.
7.  **Test Strategy:** traceability from requirements to unit,
    integration, security, concurrency, and E2E tests.

**Implementation recommendation:** do not start by generating all
modules and tables at once. First validate the domain model and tenant
security foundation, then implement a vertical slice: tenant setup →
patient identity → local patient → emergency episode → triage → queue →
call → display.
