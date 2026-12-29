# Architecture Decision Records (ADR) Index

Every ADR has its own file with Context, Alternatives, Decision, Consequences, and Date, per TDD §20.
Technical choices belong to the **Developer**; business/clinical/legal choices belong to the Manager in `docs/business-decisions.md`.

## TDD §20 ADRs (exact 15 records)
Note on statuses: ADR-003, 004, 010, 011, 012 were `Proposed` in the TDD v0.2 draft. They are technical choices ratified by the Developer (original TDD label preserved inside each file). ADR-014 is `Accepted` in TDD and its operational semantics are documented in its record and pending BD-04 clinical confirmation.

| ADR | Decision | Status | File |
|-----|----------|--------|------|
| ADR-001 | Modular Monolith for initial product | Accepted | [ADR-001.md](ADR-001.md) |
| ADR-002 | Node.js + TypeScript backend | Accepted | [ADR-002.md](ADR-002.md) |
| ADR-003 | Fastify framework | Accepted (ratified from TDD Proposed) | [ADR-003.md](ADR-003.md) |
| ADR-004 | React + TypeScript frontend | Accepted (ratified from TDD Proposed) | [ADR-004.md](ADR-004.md) |
| ADR-005 | PostgreSQL primary database | Accepted | [ADR-005.md](ADR-005.md) |
| ADR-006 | Shared database and schema for initial SaaS | Accepted | [ADR-006.md](ADR-006.md) |
| ADR-007 | Tenant isolation: app controls + composite FKs + RLS | Accepted | [ADR-007.md](ADR-007.md) |
| ADR-008 | Global patient identity with tenant-local patient records | Accepted | [ADR-008.md](ADR-008.md) |
| ADR-009 | Clinical records remain tenant-scoped | Accepted | [ADR-009.md](ADR-009.md) |
| ADR-010 | Socket.IO for real-time displays | Accepted (ratified from TDD Proposed) | [ADR-010.md](ADR-010.md) |
| ADR-011 | Transactional Outbox for reliable event publication | Accepted (ratified from TDD Proposed) | [ADR-011.md](ADR-011.md) |
| ADR-012 | AWS ECS Fargate reference deployment | Accepted (reference target) | [ADR-012.md](ADR-012.md) |
| ADR-013 | API, WebSocket, and Worker as separate processes | Accepted | [ADR-013.md](ADR-013.md) |
| ADR-014 | Support internal and external triage workflows | Accepted (semantics in BD-04) | [ADR-014.md](ADR-014.md) |
| ADR-015 | Appointments and emergency queues are separate domains | Accepted | [ADR-015.md](ADR-015.md) |

## Supplementary technical ADRs (close TDD §21.2 and engineering gaps)

| ADR | Decision | Closes TDD §21.2 item / gap | File |
|-----|----------|------------------------------|------|
| ADR-016 | Identity provider selection (OIDC: Keycloak local, Cognito target) | Identity provider selection | [ADR-016.md](ADR-016.md) |
| ADR-017 | Monorepo (pnpm workspaces) + module boundary lint rules | Monorepo versus separate repositories | [ADR-017.md](ADR-017.md) |
| ADR-018 | Frontend state management (TanStack Query + RHF + Zustand minimal) | Frontend state management | [ADR-018.md](ADR-018.md) |
| ADR-019 | Prisma/RLS transaction integration + global identity DB role boundary | Exact Prisma/RLS transaction integration | [ADR-019.md](ADR-019.md) |
| ADR-020 | Redis necessity and topology for MVP | Redis necessity and topology for MVP | [ADR-020.md](ADR-020.md) |
| ADR-021 | Object storage model (MVP non-clinical exports only) | Object storage document model (reconciled with §2.2) | [ADR-021.md](ADR-021.md) |
| ADR-022 | Event schema governance, versioning, publish allowlists | Event schema governance and versioning | [ADR-022.md](ADR-022.md) |
| ADR-023 | Appointment conflict enforcement (GiST exclusion constraints) | Appointment conflict enforcement strategy | [ADR-023.md](ADR-023.md) |
| ADR-024 | Search implementation (HMAC exact global match, local pg_trgm + B-tree) | Search implementation for patient identity | [ADR-024.md](ADR-024.md) |
| ADR-025 | AWS region recommendation (`sa-east-1`) and residency boundaries | AWS region and data residency | [ADR-025.md](ADR-025.md) |
| ADR-026 | IaC with Terraform + GitHub Actions OIDC + expand-contract ECS rollout | Infrastructure as Code tool and deployment strategy | [ADR-026.md](ADR-026.md) |
| ADR-027 | Prisma Migrate + custom SQL migrations, RLS/GRANT gates, bootstrap roles | Closes migration/RLS reproducibility gap | [ADR-027.md](ADR-027.md) |
| ADR-028 | Atomic `call-next` via per-queue advisory xact lock + ordered row lock | Closes §9.4 `SKIP LOCKED` priority inversion warning | [ADR-028.md](ADR-028.md) |
| ADR-029 | AES-256-GCM envelope field encryption + HMAC-SHA-256 lookup tokens | Closes §13.3 key-in-SQL / unsalted-hash risks | [ADR-029.md](ADR-029.md) |
| ADR-030 | Shared transactional `idempotency_keys` store | Closes §7.2 / NFR-005 cross-entity idempotency gap | [ADR-030.md](ADR-030.md) |
