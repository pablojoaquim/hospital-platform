# Runbook — Compromised Display Credentials / Suspicious Device Activity

Baseline: TDD §12, §13.4–13.5, §16; ADR-021/ADR-029, `docs/domain/state-machines.md` §5, `docs/domain/security-design.md`.

## What a display credential can and cannot access (blast radius)
- Device tokens are 32-byte random values; only peppered HMAC-SHA-256 is stored (`display_devices.credential_hash`, ADR-029). Plaintext is shown **once** at `POST /display-devices/registration` and never logged or stored in DB/Redis.
- Scope of a leaked device token is **narrow by design**:
  - `GET /api/v1/display-devices/{ownId}/snapshot` and `POST /api/v1/display-devices/{ownId}/heartbeat` **only** (`{id}` mismatch → `404`; other endpoints → `401`/`403` because device tokens are not JWTs and never pass staff auth guard).
  - Socket.IO handshake with `auth.deviceToken` joins **only** room `tenant:{tenantId}:sector:{sectorId}` of that device; client `join`/`subscribe` messages rejected with `FORBIDDEN_SUBSCRIPTION` and logged.
  - Snapshot & push payloads contain **only** non-PHI `{ ticketNumber, roomLabel, sectorId, callNumber, calledAt, sectorDisplayName }` — **no patient names, MRNs, DOBs, or clinical classifications**. So a display token leak exposes only the same public ticket numbers visible on the hospital's physical waiting-room screen, not medical records.
- **Never** treat a display token leak as equivalent to a staff JWT compromise. Still contain immediately per hospital policy (an attacker displaying spoofed calls or scraping ticket numbers disrupts patient flow).

## Indicators of compromise (IoC)
- `display_auth_failures_total{deviceId}` spike (old token replayed after rotation, brute-force token guessing — note 256-bit entropy makes guessing infeasible, so failures indicate misconfiguration or replay).
- Multiple concurrent source IPs for the same `deviceId` heartbeat / WS handshake (`ws_device_concurrent_ip_count` > 1 or unusual geolocation for a fixed kiosk).
- `display_forbidden_subscription_total` > 0 from a device (`FORBIDDEN_SUBSCRIPTION` attempts — explicit security event `security.display.forbidden_subscription`).
- Suspicious `/display-devices/registration` brute force against enrollment codes (`display_enrollment_rate_limited_total` spike, enrollment codes locked after 5 failed attempts per ADR-029).
- Kiosk physically lost/stolen or browser profile inspected by unauthorized person.

## Immediate containment (minutes)
1. **Revoke (stolen/lost, credential exfiltration, persistent suspicious activity) — terminal:**
   - Staff with `display.device.manage` (`TENANT_ADMIN` by default) calls `POST /api/v1/display-devices/{id}/revoke` (with `Idempotency-Key`), **or** platform support assists tenant admin via admin UI (platform support never uses `PLATFORM_ADMIN` to read clinical data — device management belongs to tenant admin).
   - Effect (state machine): `status='REVOKED'`, `revoked_at=now()`, token immediately rejected on HTTP and WS (`status='ACTIVE'` check + `resolve_display_device_by_token_hash` filters status in service), live sockets disconnected via Redis `ws:control` `{type:'revoke-device', deviceId}` **plus** 30 s per-socket DB status revalidation timer and reconnect re-check (works even during Redis outage — worst case disconnect ≤ 30 s).
   - If hospital has many devices to revoke at once (e.g., sector-wide incident), call revoke per device in parallel batches of 20 (audited per device) — or temporarily suspend the sector's display queue visibility only via sector operational procedure (never disable global auth).
2. **Suspend (temporary precaution pending investigation):** `POST /api/v1/display-devices/{id}/suspend`. Token rejected while `SUSPENDED`; reversible via `/reactivate` if cleared.
3. **If exposure is suspected without confirmed leak — rotate:** `POST /api/v1/display-devices/{id}/rotate-credential`. Sets `status='PENDING'`, clears `credential_hash`, disconnects sockets, issues new one-time enrollment code (15 min expiry, plaintext returned once). Physically re-enroll the kiosk (`POST /display-devices/registration` → new token stored in memory/kiosk secure storage only — never persist token in URL, localStorage on shared kiosk, or screen photo).
4. **If sector's non-PHI ticket display feed must be hidden urgently** (e.g., patient-privacy screen positioning concern, active harassment scraping screen): power off or disconnect kiosk network / close kiosk browser; queue workflow in staff UI continues unaffected (staff boards read REST from API, not WS).

## Investigation (preserve evidence safely)
- Query CloudWatch logs by `deviceId` and `requestId` (non-PHI fields only): source IPs, user agents, timestamps of `snapshot`, `heartbeat`, WS `connect`, `FORBIDDEN_SUBSCRIPTION` events.
- Review `audit_logs` for actor `user_id` performing `display.device.*` actions (`created`, `suspended`, `revoked`, `rotate_credential`) and `action='display.device.revealed_code'` admin code retrieval views — detect insider token issuance abuse.
- Check `security_audit` metric for `FORBIDDEN_SUBSCRIPTION` payloads (log only event name and socket/device ID — never log arbitrary client payload contents if attacker puts PHI strings in them).

## Recovery & verification
- [ ] Confirm token rejected: `curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer <old-token-from-secure-evidence-store>" https://<api-domain>/api/v1/display-devices/<deviceId>/snapshot` → `401` (or `403` — verify non-200 and non-leak; spec asserts `401 UNAUTHENTICATED` for invalid/inactive device token, `404` for valid token with wrong path `{id}`). Never store old token in shell history — run from a secure script/env var and clear variable after.
- [ ] Confirm all WS sockets for `deviceId` closed within ≤ 30 s (`ws_connected_devices_by_device{deviceId} == 0` or close log for socket IDs).
- [ ] If replacement kiosk enrolled: new `deviceId` (or rotated credential on same row — rotate keeps `deviceId`, re-registration after rotate keeps `deviceId` with **new** token hash) has `status='ACTIVE'`, fresh heartbeat within 30 s, snapshot parity verified.
- [ ] Revoked devices remain `REVOKED` (terminal — verify `POST /display-devices/{id}/reactivate` on a `REVOKED` device returns `409 INVALID_STATE_TRANSITION`).
- [ ] Close security incident record referencing `audit_logs` IDs (no token plaintext or hashes in incident ticket; hashes okay in restricted evidence S3 bucket only if forensics requires).
