// Shared SDD constants (single source for validator, build and task update scripts).
// TDD reference data mirrors docs/TDD.md v0.2; permission catalog mirrors docs/domain/security-design.md.

const MILESTONES = [
  {
    "id": "M0",
    "number": 0,
    "title": "Build Readiness & SDD Approval",
    "tddPhase": "Pre-Phase 1 (build readiness gate)",
    "exitCriteria": "Manager approves SDD package; monorepo/tooling/CI/local Docker skeleton boots cleanly",
    "demo": "Run `npm run sdd:validate`, `docker compose up` local skeleton with Postgres/Redis/Keycloak/MinIO healthy, CI green on empty-module skeleton",
    "dependsOnMilestones": []
  },
  {
    "id": "M1",
    "number": 1,
    "title": "Foundation — Tenancy, Security & Reliability Core",
    "tddPhase": "Phase 1 — Foundation",
    "exitCriteria": "Authenticated tenant-scoped request and tested RLS",
    "demo": "Provision two tenants via platform API, log in with Keycloak OIDC, prove tenant-scoped request + RLS isolation + outbox publish/requeue + Redis-degraded readiness",
    "dependsOnMilestones": [
      "M0"
    ]
  },
  {
    "id": "M2",
    "number": 2,
    "title": "Organization — Hospitals, Users & Professionals",
    "tddPhase": "Phase 2 — Organization",
    "exitCriteria": "Tenant can configure its operational structure",
    "demo": "Tenant admin creates hospital → site → sector → room chain, invites users and assigns roles, registers professionals, specialties and sector assignments",
    "dependsOnMilestones": [
      "M1"
    ]
  },
  {
    "id": "M3",
    "number": 3,
    "title": "Patient Identity — Global Identity & Local Patients",
    "tddPhase": "Phase 3 — Patient identity",
    "exitCriteria": "New, matched, and ambiguous identity flows verified",
    "demo": "Register new patient, match existing identity (with cross-tenant flag behavior demonstrated on synthetic data), handle ambiguous case to steward review, search local patients safely",
    "dependsOnMilestones": [
      "M2"
    ]
  },
  {
    "id": "M4",
    "number": 4,
    "title": "Emergency Registration — Care Episodes",
    "tddPhase": "Phase 4 — Emergency registration",
    "exitCriteria": "Patient arrival creates one valid local episode",
    "demo": "Reception registers emergency arrival idempotently → episode `WAITING_FOR_TRIAGE`; duplicate open episode rejected; non-consult close/cancel/refer/observation transitions audited",
    "dependsOnMilestones": [
      "M3"
    ]
  },
  {
    "id": "M5",
    "number": 5,
    "title": "Triage — Protocols, Assessment & Reassessment",
    "tddPhase": "Phase 5 — Triage",
    "exitCriteria": "Authorized triage workflow with immutable history",
    "demo": "Governance approves protocol draft; clinician triages `WAITING_FOR_TRIAGE` → `WAITING_FOR_CARE` emitting `PatientTriaged`; reassess and amend without mutating prior rows; external triage origin per BD-04",
    "dependsOnMilestones": [
      "M4"
    ]
  },
  {
    "id": "M6",
    "number": 6,
    "title": "Queue — Configuration, Priority & Execution",
    "tddPhase": "Phase 6 — Queue",
    "exitCriteria": "Concurrency-safe queue workflow",
    "demo": "Configure queues + approved clinical priority rules; place episode; concurrent `call-next` never double-books and preserves priority order; recall/no-response/requeue/arrival/transfer audited and staff board updates",
    "dependsOnMilestones": [
      "M5"
    ]
  },
  {
    "id": "M7",
    "number": 7,
    "title": "Consultation — Rooms & Episode Completion",
    "tddPhase": "Phase 7 — Consultation",
    "exitCriteria": "End-to-end emergency episode can be completed",
    "demo": "Assign room (exclusion constraint prevents double-booking), start consultation → `IN_SERVICE`/`IN_CONSULTATION`, complete with disposition `DISCHARGED`/`REFERRED`/`UNDER_OBSERVATION` closing loop end-to-end",
    "dependsOnMilestones": [
      "M6"
    ]
  },
  {
    "id": "M8",
    "number": 8,
    "title": "Displays — Realtime Public Calling & Recovery",
    "tddPhase": "Phase 8 — Displays",
    "exitCriteria": "Displays update and recover after disconnection",
    "demo": "Enroll display device, load non-PHI snapshot, receive `PatientCalled`/`PatientRecalled`/`display.refresh` over Socket.IO <2 s, kill network/WS/Redis and watch snapshot reconciliation restore exact state; revoke disconnects device",
    "dependsOnMilestones": [
      "M7"
    ]
  },
  {
    "id": "M9",
    "number": 9,
    "title": "Scheduling — Appointments & Availability",
    "tddPhase": "Phase 9 — Scheduling",
    "exitCriteria": "Conflict-safe appointment workflow",
    "demo": "Define schedules/breaks/exceptions and appointment types; book/reschedule/cancel/check-in/no-show with conflict-safe exclusion constraints; prove check-in creates zero emergency queue side effects (ADR-015)",
    "dependsOnMilestones": [
      "M8"
    ]
  },
  {
    "id": "M10",
    "number": 10,
    "title": "Production Readiness — Reports, Observability, Cloud & Release",
    "tddPhase": "Phase 10 — Production readiness",
    "exitCriteria": "Security, load, backup, and operational acceptance",
    "demo": "Run 5 operational reports + private CSV export download; demonstrate dashboards/alerts/retention-legal-hold guard; Terraform plan/apply staging, full security matrix, k6 load (NFR-001/002), backup restore drill meeting BD-11, and all 18 E2E + 15 AC sign-off",
    "dependsOnMilestones": [
      "M9"
    ]
  }
];

const TDD_APIS = [
  "GET /api/v1/users/me",
  "GET /api/v1/users",
  "POST /api/v1/users",
  "PATCH /api/v1/users/{userId}",
  "GET /api/v1/roles",
  "POST /api/v1/roles",
  "PUT /api/v1/users/{userId}/roles",
  "GET /api/v1/tenants/current",
  "GET /api/v1/tenants/current/configuration",
  "PATCH /api/v1/tenants/current/configuration",
  "GET /api/v1/hospitals",
  "POST /api/v1/hospitals",
  "GET /api/v1/sites",
  "POST /api/v1/sites",
  "GET /api/v1/sectors",
  "POST /api/v1/sectors",
  "GET /api/v1/rooms",
  "POST /api/v1/rooms",
  "GET /api/v1/patients",
  "POST /api/v1/patients",
  "GET /api/v1/patients/{patientId}",
  "PATCH /api/v1/patients/{patientId}",
  "GET /api/v1/patients/{patientId}/episodes",
  "GET /api/v1/patients/{patientId}/appointments",
  "POST /api/v1/patient-identities/match",
  "POST /api/v1/patient-identities",
  "POST /api/v1/patient-identities/{id}/identifiers",
  "POST /api/v1/patient-identities/{id}/reconciliation-cases",
  "GET /api/v1/professionals",
  "POST /api/v1/professionals",
  "PATCH /api/v1/professionals/{id}",
  "GET /api/v1/specialties",
  "POST /api/v1/professional-assignments",
  "GET /api/v1/rooms/{id}/availability",
  "GET /api/v1/appointments/availability",
  "POST /api/v1/appointments",
  "GET /api/v1/appointments",
  "GET /api/v1/appointments/{id}",
  "POST /api/v1/appointments/{id}/cancel",
  "POST /api/v1/appointments/{id}/reschedule",
  "POST /api/v1/appointments/{id}/check-in",
  "POST /api/v1/emergency/registrations",
  "GET /api/v1/care-episodes",
  "GET /api/v1/care-episodes/{id}",
  "POST /api/v1/care-episodes/{id}/close",
  "POST /api/v1/care-episodes/{id}/refer",
  "POST /api/v1/care-episodes/{id}/observation",
  "GET /api/v1/triage/pending",
  "POST /api/v1/care-episodes/{id}/triage-assessments",
  "GET /api/v1/care-episodes/{id}/triage-assessments",
  "POST /api/v1/triage-assessments/{id}/amendments",
  "GET /api/v1/triage-protocols",
  "GET /api/v1/queues",
  "POST /api/v1/queues",
  "GET /api/v1/queues/{id}",
  "GET /api/v1/queues/{id}/entries",
  "POST /api/v1/queues/{id}/entries",
  "POST /api/v1/queues/{id}/call-next",
  "POST /api/v1/queue-entries/{id}/recall",
  "POST /api/v1/queue-entries/{id}/no-response",
  "POST /api/v1/queue-entries/{id}/arrived",
  "POST /api/v1/queue-entries/{id}/transfer",
  "POST /api/v1/queue-entries/{id}/complete",
  "POST /api/v1/consultations",
  "POST /api/v1/consultations/{id}/start",
  "POST /api/v1/consultations/{id}/complete",
  "POST /api/v1/consultations/{id}/room-assignments",
  "POST /api/v1/consultations/{id}/room-assignments/{assignmentId}/release",
  "POST /api/v1/display-devices/registration",
  "GET /api/v1/display-devices/{id}/snapshot",
  "POST /api/v1/display-devices/{id}/heartbeat",
  "POST /api/v1/display-devices/{id}/revoke",
  "GET /api/v1/reports/queue-performance",
  "GET /api/v1/reports/waiting-times",
  "GET /api/v1/reports/appointments",
  "GET /api/v1/reports/emergency-activity",
  "GET /api/v1/reports/triage-activity"
];

const EVENTS_14 = [
  "PatientRegistered",
  "CareEpisodeCreated",
  "PatientTriaged",
  "QueueEntryCreated",
  "PatientCalled",
  "PatientRecalled",
  "PatientArrived",
  "PatientTransferred",
  "ConsultationStarted",
  "ConsultationCompleted",
  "RoomStatusChanged",
  "CareEpisodeClosed",
  "AppointmentBooked",
  "AppointmentCancelled"
];

const AC_ITEMS = {
  "AC-01": "A platform administrator can provision a tenant.",
  "AC-02": "A tenant administrator can configure hospitals, sites, sectors, rooms, professionals, users, and queues.",
  "AC-03": "A patient can be registered using a new or existing global identity, subject to the approved matching policy.",
  "AC-04": "Each tenant receives its own local patient record.",
  "AC-05": "A tenant cannot retrieve another tenant's patient or clinical records.",
  "AC-06": "Reception can register an emergency arrival and create a care episode.",
  "AC-07": "Authorized clinical personnel can create and reassess triage assessments.",
  "AC-08": "Eligible episodes can be assigned to queues using approved rules.",
  "AC-09": "Concurrent call-next operations cannot reserve the same queue entry.",
  "AC-10": "Calls, recalls, arrivals, no-responses, and transfers are auditable.",
  "AC-11": "A professional can start and complete a consultation.",
  "AC-12": "A sector display can authenticate, load a snapshot, receive updates, and recover after network interruption.",
  "AC-13": "Critical events are recoverable through the outbox mechanism.",
  "AC-14": "The system can onboard a second tenant without a separate application deployment.",
  "AC-15": "Security tests verify tenant isolation across API, database, cache, storage, reports, and WebSocket channels."
};

const E2E_ITEMS = {
  "E2E-01": "Tenant onboarding.",
  "E2E-02": "Hospital and sector configuration.",
  "E2E-03": "User invitation and role assignment.",
  "E2E-04": "New patient registration.",
  "E2E-05": "Existing global identity match.",
  "E2E-06": "Ambiguous identity review.",
  "E2E-07": "Local patient record creation.",
  "E2E-08": "Emergency episode creation.",
  "E2E-09": "Triage assessment and reassessment.",
  "E2E-10": "Queue assignment.",
  "E2E-11": "Concurrent call-next attempts.",
  "E2E-12": "Patient arrival and consultation.",
  "E2E-13": "Queue transfer and re-entry.",
  "E2E-14": "Episode closure.",
  "E2E-15": "Appointment booking and cancellation.",
  "E2E-16": "Display event delivery and reconnect.",
  "E2E-17": "Tenant B attempting to access Tenant A resources.",
  "E2E-18": "Unauthorized global identity lookup."
};

const NFR_ITEMS = {
  "NFR-001": "API responsiveness — target p95 below 500 ms for normal operations, excluding external dependencies",
  "NFR-002": "Display event latency — target normal delivery within 2 seconds",
  "NFR-003": "Horizontal scalability — API, WebSocket, and Worker can scale independently",
  "NFR-004": "Tenant isolation — no unauthorized cross-tenant access",
  "NFR-005": "Reliability — critical operations transactional and idempotent",
  "NFR-006": "Recoverability — display snapshot reconciliation after reconnect",
  "NFR-007": "Observability — structured logs, metrics, correlation IDs",
  "NFR-008": "Maintainability — automated tests, modular boundaries, documented migrations",
  "NFR-009": "Accessibility — staff UI and displays designed for accessible use",
  "NFR-010": "Data protection — encryption, least privilege, audit, retention controls"
};

const PERMISSION_CATALOG = [
  "auth: user",
  "auth: public",
  "auth: device",
  "user.manage",
  "role.manage",
  "tenant.configuration.update",
  "organization.read",
  "organization.manage",
  "user.read",
  "role.read",
  "professional.read",
  "professional.manage",
  "patient.read",
  "patient.create",
  "patient.update",
  "patient.identity.match",
  "identity.review",
  "identity.merge.execute",
  "triage.protocol.read",
  "triage.protocol.manage",
  "triage.protocol.approve",
  "triage.assess",
  "triage.amend",
  "triage.read",
  "episode.read",
  "episode.register",
  "episode.close",
  "episode.refer",
  "episode.disposition",
  "queue.read",
  "queue.call",
  "queue.operate",
  "queue.transfer",
  "queue.transfer.override",
  "queue.entry.manage",
  "queue.configuration.manage",
  "consultation.read",
  "consultation.start",
  "consultation.complete",
  "consultation.override",
  "room.read",
  "appointment.read",
  "appointment.manage",
  "report.read",
  "report.export",
  "audit.read",
  "outbox.manage",
  "display.device.manage",
  "schedule.read",
  "schedule.manage",
  "platform.tenant.manage",
  "outbox.platform.metrics.read",
  "identity.review.global"
];

const ADR_IDS = Array.from({ length: 30 }, (_, i) => 'ADR-' + String(i + 1).padStart(3, '0'));
const BD_IDS = Array.from({ length: 13 }, (_, i) => 'BD-' + String(i + 1).padStart(2, '0'));

const API_PREFIX = '/api/v1';

module.exports = { MILESTONES, TDD_APIS, EVENTS_14, AC_ITEMS, E2E_ITEMS, NFR_ITEMS, PERMISSION_CATALOG, ADR_IDS, BD_IDS, API_PREFIX };
