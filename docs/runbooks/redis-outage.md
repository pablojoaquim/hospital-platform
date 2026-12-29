# Runbook — Redis Outage

Baseline: TDD §5.4, §10, §16; ADR-020, ADR-022; `docs/domain/deployment-design.md`.

## Architectural truth (what Redis does and does NOT hold)
Per ADR-020, **Redis is never the source of truth**:
- Used for: Redis pub/sub fan-out from Worker to WS instances (`ws:display` channel) and Socket.IO Redis adapter (multi-instance room broadcast + `ws:control` device disconnect fan-out), plus distributed token-bucket rate limits (with per-instance in-memory fallback).
- **Never stored in Redis:** queue membership, priorities, tickets, consultations, display active-call truth, outbox delivery state. All authoritative state lives in PostgreSQL and displays reconcile via HTTP snapshot `GET /display-devices/{id}/snapshot` on reconnect and periodic refresh.

## Symptoms & detection
- Alert `redis_up == 0` or `elasticache_engine_cpu` / failover events; `/health/ready` returns **HTTP 200** with `status: "ok"` and `checks.redis: "degraded"` (by design — ALB keeps tasks in service).
- Metrics: `redis_pubsub_publish_errors_total` rising, WS `ws_cross_instance_broadcast_failures_total` > 0, Socket.IO adapter disconnect warnings.
- Observable impact with 1 WS task: displays stay connected to that task; with **>1 WS tasks** (multi-instance), Worker publishes to Redis once, and if Redis is down **no** WS instance receives pub/sub fan-out → cross-process display push paused (displays connected directly via Socket.IO adapter also miss cross-node broadcasts). Local fallback timers still bound staleness (see below).

## Immediate actions
1. Confirm whether Redis is down or network-isolated:
   - AWS: `aws elasticache describe-cache-clusters --cache-cluster-id <id> --show-cache-node-info`; check ElastiCache events (node replacement, failover).
   - Local: `docker compose ps redis`, `docker compose restart redis`.
2. **Do NOT restart API, WS, or Worker tasks.** Restarting them adds reconnect storms and drops healthy sockets without fixing Redis. Let apps' built-in Redis reconnect backoff (`retryStrategy` exponential 100 ms → 5 s cap, jittered) reconnect automatically once Redis is healthy.
3. **Protect display freshness while Redis is degraded (mitigation in code, ADR-020 + state-machines):**
   - Worker still delivers outbox events to PostgreSQL `processed_event_ids`? **No — publish to Redis fails → outbox worker does NOT mark row published.** Rows stay `PENDING` with exponential backoff (`attempt_count` increments up to cap before `DEAD_LETTER` — verify threshold so a 10-minute Redis outage does **not** permanently dead-letter display events; config `OUTBOX_MAX_ATTEMPTS` default 25 with max backoff 60 s covers >15 min outage before DLQ).
   - Displays have a **safety-net snapshot poll every 15 s** (`apps/display` polling fallback active whenever `socket.connected === false` OR no `display.refresh` / call event received in the last 20 s — and configurable always-on 15 s heartbeat-sync check). Verify displays are polling and showing current `activeCalls` even without push.
4. Rate-limit behavior during Redis outage: token buckets fall back to per-instance in-memory buckets (never fail open unlimited on `/patient-identities/match` or `/display-devices/registration`). Expect stricter aggregate limits across N instances (limit becomes `N × per-instance-limit` in the permissive direction) — monitor match endpoint volume via `patient_identity_audit` counts and `429` metric; if enumeration spike suspected during Redis outage, temporarily reduce API HPA max count or apply ALB/WAF rate-based rule (AWS WAF rate limit on `/api/v1/patient-identities/match` source IP — already configured in Terraform).
5. If ElastiCache Multi-AZ node replacement stalls > 10 min and Redis unavailable: force failover `aws elasticache test-failover --replication-group-id <rg> --node-group-id 0001` (non-data-critical: Redis has no persistent source-of-truth data; AOF/RDB loss of rate-limit counters is acceptable).

## Recovery & verification
1. Redis cluster status `available` (`green`); `INFO replication` shows replica connected (`master_link_status:up`).
2. Within 60 s (or trigger by restarting **Worker only**, not API/WS): `outbox_pending_count` drains back to baseline without manual SQL updates. Confirm `outbox_dead_letter` count did not increase during the outage; if any rows reached `DEAD_LETTER` solely due to Redis publish failure, requeue them via the audited tenant-scoped `POST /api/v1/outbox-events/{id}/requeue` endpoint (`outbox.manage` permission under `withTenantTx`), never raw SQL `DELETE`.
3. Trigger a synthetic display refresh in test sector and confirm push latency (`display_delivery_latency_seconds`) returns `< 2 s` p95 (NFR-002) on ≥ 2 different WS instances.
4. Confirm `checks.redis: "ok"` on all tasks' `/health/ready`.
5. Record incident timeline; no patient-flow data repair should be needed because PostgreSQL is authoritative.
