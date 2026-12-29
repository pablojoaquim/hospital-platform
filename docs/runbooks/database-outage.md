# Runbook — Database Outage (PostgreSQL / RDS)

Baseline: TDD §14.4, §15, §16; ADR-005, ADR-019, ADR-020, ADR-027; `docs/domain/database-design.md`, `docs/domain/deployment-design.md`.

## Symptoms & detection
- Alerts: `postgres_up == 0`, `rds_free_storage_space` critical, `rds_cpu_utilization` > 90% for 10 min, `db_connections_in_use` near `max_connections` (80% warn, 95% page), `api_http_5xx_rate` spike, `/health/ready` returning 503 with `checks.postgres: "error"` and `checks.redis` unaffected.
- API behavior: requests fail fast with `503 SERVICE_UNAVAILABLE` / `503 DATABASE_UNAVAILABLE` (`retryAfterSeconds` header set); open transactions roll back; because all multi-step business mutations run inside a **single `withTenantTx` transaction**, an outage mid-transaction never leaves half-written business state + missing outbox row (ADR-005, NFR-005).

## Immediate triage (first 5 minutes)
1. Distinguish **connectivity**, **failover in progress**, **connection saturation**, **lock pile-up**, **storage full**, or **data corruption**.
   - AWS: `aws rds describe-db-instances --db-instance-identifier <id> --query 'DBInstances[].{Status:DBInstanceStatus, AZ:AvailabilityZone, MultiAZ:MultiAZ}'`
   - CloudWatch Events / RDS events: check `RDS-EVENT-0031` (Multi-AZ failover started), `RDS-EVENT-0034` (failover completed), storage-full events.
   - Local: `docker compose ps postgres` and `docker compose logs --tail=200 postgres`.
2. **Do NOT mass-restart API/WS/Worker tasks.** ECS circuit breaker + ALB health checks handle task replacement. Pause non-essential batch jobs and report CSV export jobs (`report.export`) to relieve DB pressure.

## Scenario A — Multi-AZ failover in progress (typical 60–120 s)
1. Wait for RDS status `available`. Prisma pools reconnect automatically; advisory locks (`call-next` `pg_advisory_xact_lock`, ADR-028) and row locks are transaction-scoped and released on dead-session termination.
2. If stuck > 5 min: force reboot with failover `aws rds reboot-db-instance --db-instance-identifier <writer> --force-failover` (only after confirming Multi-AZ standby healthy).
3. Run **Verification** below. Expected transient impact: in-flight requests during failover window receive 5xx and clients retry safely (reads via TanStack Query retry; mutating retries safe via `Idempotency-Key` on POST endpoints per ADR-030 and row locks + state guards on action POSTs — note state-changing POSTs without idempotency key return `409 INVALID_STATE_TRANSITION` if already applied rather than double-applying, except `call-next` which always picks a fresh `WAITING` entry: warn operators after outage to refresh board before re-clicking `call-next`).

## Scenario B — Connection exhaustion / pool pile-up
1. Check `pg_stat_activity` via read-only admin connection (RDS master user or `migration_owner` via SSM tunnel, never `app_runtime` — `app_runtime` has `NOBYPASSRLS` and no superuser):
   - Group by `state`, `application_name`, `wait_event_type`, `wait_event`, `usename`.
   - Look for `idle in transaction` sessions older than 15 s: `app_runtime` has `idle_in_transaction_session_timeout = '15s'` (ADR-027 bootstrap) — confirm role config active (`SHOW idle_in_transaction_session_timeout` after `SET ROLE app_runtime`). If non-zero override exists on a session, terminate blockers: `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE state = 'idle in transaction' AND now() - xact_start > interval '30 seconds';`
   - Check lock waits (`pg_locks` blocked vs blocking PIDs) — typically `pg_advisory_xact_lock` held by a long transaction > 10 s (`statement_timeout` / Prisma tx `timeout: 10_000` should abort).
2. Temporarily scale **down** API/WS desired count by ~30% (or enable load-shedding env `MAX_CONCURRENT_REQUESTS` reduction) if connection storm continues after blocker removal — reducing clients is faster and safer than increasing `max_connections`.
3. Pool budget reference (`deployment-design.md`): `api` max pool = `connection_limit=10` runtime + `2` identity (`app_identity_login`) per task; `worker` = 8; `ws` = 6. Formula check: `sum(task_count * pool_max) < max_connections * 0.8`. Never raise `connection_limit` ad-hoc without recomputing fleet budget.

## Scenario C — Storage full / I/O saturation
1. Do **not** run `VACUUM FULL` (takes `ACCESS EXCLUSIVE` lock). Run standard `VACUUM (ANALYZE)` on hot tables only after disk freed.
2. Immediate space relief (safe, non-PHI-destructive): clear old ECS container logs / enlarge RDS storage (`aws rds modify-db-instance --allocated-storage <larger> --apply-immediately` — storage autoscaling preferred), archive aged non-clinical report CSV exports in S3 (7-day lifecycle already expires them, ADR-021), requeue/clear processed outbox rows only via documented retention (BD-13 approval required for destructive retention — never delete outbox/audit rows ad-hoc).
3. If disk reached 100% and Postgres panicked: follow RDS storage-full recovery (RDS automatically provisions free space on Multi-AZ in modern Postgres versions; verify via AWS Support / RDS events).

## Scenario D — Primary unrecoverable (PITR restore to new instance)
Follow [backup-restoration.md](backup-restoration.md). Expect RPO ≤ 5 min and RTO ≤ 60 min targets (BD-11 defaults — confirm with manager).

## Verification checklist (mandatory before declaring resolved)
- [ ] `GET /health/ready` on API, WS, Worker returns HTTP 200 and `checks.postgres: "ok"` from **every** running task (check ≥ 3 samples per service via ALB).
- [ ] `SELECT count(*) FROM pg_stat_activity WHERE usename IN ('app_runtime','app_identity_login')` stable and below 70% of pool budget.
- [ ] Zero `idle in transaction` sessions older than 20 s.
- [ ] Outbox publishing resumed: `outbox_pending_count` returns to baseline and no new `outbox_dead_letter` growth over 5 min (see `worker-backlog.md`).
- [ ] Synthetic smoke test (dedicated synthetic tenant `tenant-smoke-test`, synthetic patient — never real patient data): login → create synthetic episode → triage → call-next → complete consultation → verify outbox rows published and display snapshot updated.
- [ ] Queue/episode consistency invariant check: zero episodes in terminal states (`DISCHARGED`,`REFERRED`,`CANCELLED`) having queue entries in active statuses (`SELECT count(*) ...` must be 0).
- [ ] Record actual `RPO_actual` (last committed transaction `commit_ts` before outage vs outage start) and `RTO_actual` in incident report.
