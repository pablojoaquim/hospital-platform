# Runbook — Tenant Suspension & Reactivation

Baseline: TDD §5.2, §13.1, §16; `docs/domain/database-design.md` (`set_tenant_status`, RLS `tenants` policy), `docs/domain/security-design.md`, `docs/runbooks/backup-restoration.md`.

## When to suspend a tenant
1. **Security containment (urgent SEV-1/SEV-2):** confirmed compromised `TENANT_ADMIN` credentials actively exfiltrating tenant data, malicious insider bulk-exporting patients, ransomware/rogue integration script hammering tenant APIs.
2. **Legal / regulatory / contractual hold (BD-12 / hospital agreement):** court order, regulatory suspension, or non-payment after formal commercial grace period authorized by manager (never suspend autonomously on payment inference — suspension for commercial reasons requires **explicit manager confirmation**).
3. **Note — partial containment preferred first:**
   - Single compromised user → `PATCH /api/v1/users/{userId}` status `SUSPENDED` (`user.manage`); existing JWT still verifies signature until expiry (≤15 min access token lifetime, ADR-016) — **belt-and-braces:** DB membership check `user_tenant_memberships.status='ACTIVE'` on every `withTenantTx` request and `users.status='ACTIVE'` check mean suspending a membership or user blocks API calls **immediately without waiting for JWT expiry**.
   - Whole-tenant suspension is for tenant-wide compromise or legal/commercial directive.

## What suspension does (exact system semantics)
- Sets `tenants.status = 'SUSPENDED'` via `set_tenant_status(p_tenant_id, 'SUSPENDED')` (writes `audit_logs` for target tenant).
- Every request opening `withTenantTx` checks `tenants.status = 'ACTIVE'` → returns **`403 TENANT_SUSPENDED`** (JSON envelope `{ error: { code: 'TENANT_SUSPENDED', message, requestId } }`) on all tenant APIs including device snapshots and staff preview. Exception: `GET /api/v1/users/me` still succeeds (returns memberships with tenant `status` so SPA can show a clean "Organization suspended — contact administrator" screen rather than crash loop), and platform admin routes `/api/v1/platform/*` remain accessible to `PLATFORM_ADMIN`.
- Existing staff JWTs become useless for tenant data immediately because status is checked inside transaction per request (no cache).
- Active display sockets: on next heartbeat (`POST /display-devices/{id}/heartbeat` → `403 TENANT_SUSPENDED`) or WS revalidation tick, server disconnects sockets of suspended tenant and displays show non-PHI "Service temporarily unavailable — follow hospital staff instructions" offline screen (never show stale ticket calls as live!). WS handshake middleware also checks `tenants.status='ACTIVE'`.
- Background worker / outbox events for suspended tenant: outbox publisher **skips delivery to external/WS destinations for non-`ACTIVE` tenants** (`ws:display` suppressed) and leaves tenant business consumers paused (rows remain `PENDING`, not dead-lettered, via `tenant_suspended` defer reason). No new notifications/displays pushed during suspension.
- **Data preservation:** suspension **never deletes** any row (`ON DELETE RESTRICT`, no cascade, no TTL drop). Clinical history, queue history, triage assessments, audit logs remain intact and protected by RLS.

## How to suspend (step-by-step)
### Local Compose (testing)
1. Connect as migration/admin role via `docker compose exec postgres psql -U postgres -d hospital` and call `SELECT set_tenant_status('<tenant-uuid>', 'SUSPENDED');` (or call platform endpoint as `PLATFORM_ADMIN`).

### Staging / Production AWS (`PLATFORM_ADMIN` with `platform.tenant.manage`)
1. Record authorization reference (manager ticket / security incident ID / legal reference code — non-PHI) in incident log.
2. Call `POST /api/v1/platform/tenants/{tenantId}/suspend` with `{ "reasonCode": "SECURITY_CONTAINMENT" | "LEGAL_HOLD" | "COMMERCIAL" | "CONTRACT_END", "referenceCode": "<ticket-ref>" }` and `Idempotency-Key: <uuid>` using `PLATFORM_ADMIN` staff token.
   - If platform API itself is unreachable during outage, use break-glass SSM port-forward DB session as `migration_owner` and execute `SELECT set_tenant_status('<tenant-uuid>', 'SUSPENDED');` — function itself writes `audit_logs` row with `actor` marked `BREAK_GLASS` (`app.user_id` unset → set `set_config('app.actor_label', ...)` or metadata source tag). Follow up with post-hoc ticket linkage.
3. Verify containment within 60 seconds:
   - Employee token from that tenant calling `GET /api/v1/tenants/current` → `403 TENANT_SUSPENDED`.
   - Device token calling `GET /api/v1/display-devices/{id}/snapshot` → `403 TENANT_SUSPENDED`.
   - `GET /api/v1/users/me` with that user's token → HTTP 200 with membership `tenant.status = 'SUSPENDED'`.
   - Confirm `ws:display` traffic for that tenant dropped to zero (`ws_publish_total{tenant_status!="ACTIVE"}` — or verify Redis pub/sub messages carry no suspended tenant IDs).
4. Notify hospital designated operational/security contact via out-of-band channel (phone/known contact, not only the compromised tenant email if security incident).

## Reactivation (restoring service)
1. Preconditions:
   - Security incident closed or containment verified (credentials rotated in Keycloak/Cognito for affected users, sessions revoked via IdP `revoke-token` / Keycloak logout all sessions for user — because JWTs are stateless until expiry, also confirm compromised user `identity_provider_subject` memberships checked and password/MFA reset completed).
   - For `LEGAL_HOLD` / `COMMERCIAL`: documented manager + legal sign-off in ticket.
2. Call `POST /api/v1/platform/tenants/{tenantId}/activate` (`{ "reasonCode": "CONTAINMENT_CLEARED" | "LEGAL_CLEARED" | "COMMERCIAL_CLEARED", "referenceCode": "<ticket-ref>" }`, `Idempotency-Key`) or `SELECT set_tenant_status('<tenant-uuid>', 'ACTIVE')` break-glass.
3. Resume outbox publishing: rows deferred with `tenant_suspended` automatically picked up on next poll (`next_attempt_at` bumped periodically during defer so backlog clears immediately on activation — if deferred rows have stale `internal.display.refresh`, displays refetch authoritative snapshot on WS reconnect anyway, NFR-006).
4. Post-reactivation verification:
   - Staff from Tenant A logs in, sees only Tenant A data (`X-Tenant-Id` verified against `ACTIVE` membership).
   - Displays reconnect (`ws_connected_devices` returns to expected), fetch fresh snapshot, and `activeCalls` matches `queue_entries` `CALLED`/`RECALLED` count for the sector.
   - Backlog of deferred outbox rows drains without cross-tenant leakage (spot-check `outbox_events` delivered rows all have expected `tenant_id` — RLS and per-tenant publish guarantee this).
   - Confirm PITR/backup continued normally during suspension (RDS backups and WAL archiving run regardless of tenant status; verify `aws rds describe-db-instances` `LatestRestorableTime` advanced to within 5 min of now — RPO commitment per BD-11).

## Long-term closure / offboarding (`CLOSED` status)
- `CLOSED` is terminal and is **never** set via routine API (`set_tenant_status` only transitions to `ACTIVE`/`SUSPENDED` per `database-design.md`). Offboarding/export requires explicit contract & retention plan (BD-13), legal hold clearance (`legal_holds.active = false`), formal tenant data export to approved destination (encrypted, checksum-verified, chain-of-custody documented), and manager-approved deletion schedule documented in a separate ADR/runbook amendment. Not performed ad-hoc.
