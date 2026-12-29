# Runbook — WebSocket / Display Realtime Outage & Reconnect Storm

Baseline: TDD §10, §11.5, §12, §16, NFR-002, NFR-006; `docs/domain/state-machines.md` §5, `docs/domain/deployment-design.md`.

## Symptoms & detection
- WS `/health/live` failing or ALB target group unhealthy for WS service; spike in `ws_disconnects_total` by reason; `ws_connected_devices` dropping sharply while `display_heartbeat_stale_count` rises; `display_snapshot_fetch_errors_total` > 0.
- Socket.IO handshake failures: distinguish auth rejections (`connect_error` with message `UNAUTHORIZED`/`DEVICE_REVOKED` → see `compromised-display-credentials.md`) from transport/ALB/infra errors (`xhr poll error`, `websocket error`, timeout).

## Immediate triage
1. Check WS process health vs ALB vs network:
   - `aws elbv2 describe-target-health --target-group-arn <ws-tg-arn>`
   - CloudWatch ALB metrics: `UnHealthyHostCount`, `TargetConnectionErrorCount`, `HTTPCode_Target_5XX_Count` on WS target group (remember ALB health check path uses HTTP `/health/live` on WS container port `3000`).
2. Verify ALB stickiness / WebSocket upgrade headers (Terraform ALB listener forwards `Upgrade`/`Connection` natively for WebSockets; ensure idle timeout ≥ 120 s vs Socket.IO `pingInterval` 25 s + `pingTimeout` 20 s — idle timeout must exceed ping interval, configured 120 s in `deployment-design.md`).
3. If a bad deployment caused crash loop: roll back WS ECS service to previous task definition (`aws ecs update-service --cluster <c> --service ws --task-definition <previous>:<rev>`; circuit breaker also auto-rolls back failed deployments per ADR-026).
4. **Do NOT take down the API (`apps/api`) to fix WS.** Displays fetch snapshots over HTTP from API; keeping API healthy lets displays continue operating in degraded pull mode.

## Reconnect storm procedure (thundering herd after WS recovery)
When WS recovers, hundreds of kiosk displays reconnect simultaneously and each immediately calls `GET /display-devices/{id}/snapshot`. Code protections (E13):
- Client Socket.IO `reconnectionDelay: 1000`, `reconnectionDelayMax: 15000`, `randomizationFactor: 0.5` (full jitter).
- Snapshot refetch on every `connect` (authoritative reconciliation, NFR-006) + client-side in-flight deduplication (never stack overlapping snapshot requests).
- Server per-IP / per-device connection rate limit at WS handshake and HTTP snapshot rate limit (burst tolerance so 500 legitimate displays on hospital NAT IP can reconnect within 30 s — WAF per-IP limit for display endpoints must be exempted or set high enough for hospital kiosk NAT; verify WAF rules before raising per-IP limits globally).
1. If API CPU saturates during reconnect: temporarily scale `api` service desired count (`aws ecs update-service --desired-count`) and confirm HPA is not capped too low.
2. Watch `http_request_duration_seconds{route="/api/v1/display-devices/{id}/snapshot"}` p95 < 500 ms (NFR-001) and `ws_connected_devices` climb smoothly to expected baseline.
3. If reconnect storm persists and overloads API, enable maintenance flag `DISPLAY_SNAPSHOT_STAGGER_MS=5000` (server config causing WS server to stagger `display.refresh` emissions per sector by deterministic hash offset 0–5000 ms during high load; emergency: scale `api` to ≥ 2× normal desired count temporarily).

## Verification checklist
- [ ] `ws_connected_devices` back to ≥ 95% of expected active (`status='ACTIVE'`) enrolled display count (account for genuinely powered-off kiosks via `last_seen_at` older than 5 min before incident).
- [ ] Zero sockets joined to rooms other than `tenant:{tenantId}:sector:{sectorId}` for own sector (server-side invariant — verified in E13 security tests; spot check WS metric `ws_forbidden_subscription_total` is 0).
- [ ] Display-to-snapshot parity test on 3 sample sectors (synthetic or operational check without reading PHI): sector `activeCalls` on a connected display equals authoritative SQL count of `queue_entries` in `CALLED`/`RECALLED` for that `(tenant_id, sector_id)` (non-PHI ticket numbers only in comparison screenshot/log, avoid staff patient names).
- [ ] Event-to-display latency p95 < 2 s over 10 min window (NFR-002).
