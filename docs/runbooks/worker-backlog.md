# Runbook — Worker Backlog / Outbox Dead-Letter Accumulation

Baseline: TDD §10.1–10.3, §14.4, §16; ADR-003 (outbox), ADR-020, ADR-022; `docs/domain/database-design.md` (`outbox_events`).

## Architecture recap
- Domain writes insert `outbox_events` (`tenant_id NOT NULL`, `event_type`, `event_version=1`, `payload` Zod-validated, `status` internal delivery tracking: `PENDING`, `PROCESSING` lease, `PUBLISHED`, `DEAD_LETTER`; `attempt_count`, `next_attempt_at`, `last_error` non-PHI short error code string) **inside the same DB transaction** as the business change.
- Worker process (`src/processes/worker`) claims batches atomically with `claim_pending_outbox_batch(p_batch_size int, p_lease_seconds int)` (`SECURITY DEFINER` function setting `FOR UPDATE SKIP LOCKED` **only for outbox work claiming** — never for queue priority selection — inside function; outbox order per aggregate is preserved by dispatch ordering and idempotent consumers, ADR-022), marks lease, dispatches to Redis (`ws:display` allowlist) / internal consumers, and completes via `complete_outbox_publish(p_id uuid)` or failure backoff update.
- `app_runtime` has `SELECT, INSERT, UPDATE` (never `DELETE`) on `outbox_events` (`database-design.md`). Requeue of dead letters is an `UPDATE` setting `status='PENDING'`, `next_attempt_at=now()`, audited in `audit_logs`.

## Detection signals
- Alerts: `outbox_oldest_pending_age_seconds` > 60 s (warn), > 300 s (page SEV-2); `outbox_dead_letter_count` increase > 0 (page on `PatientCalled` / `PatientRecalled` / `internal.display.refresh` types — display-impacting); Worker `/health/ready` 503; `processed_event_ids` conflict/retry rate spike.
- Inspect non-PHI status distribution (never dump `payload` to terminal/tickets in bulk — payloads for non-display events may contain internal IDs only, keep operational discipline anyway):
  - Via SQL read-only admin tunnel: `SELECT status, event_type, count(*), min(created_at) AS oldest, max(attempt_count) AS max_attempts FROM outbox_events WHERE status IN ('PENDING','DEAD_LETTER') GROUP BY status, event_type ORDER BY count(*) DESC;`
  - Or via API under `PLATFORM_ADMIN` aggregate metrics endpoint / tenant `outbox.manage` status view (returns counts and error codes only).

## Triage decision tree
1. **All `PENDING` rows growing, Worker tasks down or unhealthy:** check ECS service `worker` running count, task exit codes, logs (last error stack trace class only — verify no PHI leaked, redact before pasting). Roll back worker deployment if correlated with a release; otherwise restart/scale worker desired count (each worker polls PostgreSQL outbox so horizontal scaling is safe — `SKIP LOCKED` in claim function prevents double-claiming, and `processed_event_ids` PK `(tenant_id, consumer_name, event_id)` deduplicates side effects even under at-least-once delivery, ADR-022).
2. **Only specific `event_type` failing (high `attempt_count`, `last_error_code`):**
   - `last_error` like `ZOD_VALIDATION_ERROR` or `SCHEMA_VERSION_UNSUPPORTED`: **contract bug or incompatible consumer version during rolling deploy.** Stop requeuing repeatedly (poison message loop). Fix forward by deploying compatible schema/consumer code (expand-contract rule: producers/consumers must accept current and previous minor additive fields per ADR-022) or ship mapping fix before requeue. Do not delete `DEAD_LETTER` rows.
   - `last_error` `REDIS_PUBLISH_FAILED` / timeout: see `redis-outage.md` — rows will self-heal once Redis recovers (if still `PENDING`) or via audited requeue (if already `DEAD_LETTER`).
   - `last_error` `INTERNAL_CONSUMER_ERROR`: check downstream consumer DB error (lock timeout, FK violation from out-of-order cross-aggregate consumer — consumers must tolerate ordering differences by state upsert or defer with retry, ADR-022).
3. **Poison-pill single tenant or single aggregate loop:** pause only offending consumer handler via feature flag / config (`DISABLED_OUTBOX_HANDLERS=comma,separated,consumerNames`) so unaffected `event_type`s keep flowing (e.g. keep `ws:display` delivery flowing even if a non-critical internal notification consumer fails).

## Audited recovery steps (never raw `DELETE` or unlogged `UPDATE`)
1. Resolve root cause **first** (code fix deployed, Redis healthy, schema fixed).
2. Requeue dead letters via API with `Idempotency-Key`:
   - Tenant operator (`outbox.manage` permission inside `withTenantTx` — sees and requeues only own `tenant_id` rows under forced RLS): `POST /api/v1/outbox-events/{id}/requeue` with `Idempotency-Key` header.
   - Platform support assists by reading `GET /api/v1/platform/metrics/outbox` (aggregate counts by `status` and `eventType` only via `outbox.platform.metrics.read`, never per-event payloads or cross-tenant IDs) and guiding the tenant's `TENANT_ADMIN` to perform the tenant-scoped requeue. Platform admins never requeue or view tenant event payloads cross-tenant.
   Requeue executes `UPDATE outbox_events SET status='PENDING', attempt_count=0, dead_lettered_at=null, next_attempt_at=now(), last_error=null, claimed_until=null WHERE id=$1 AND tenant_id=$2 AND status='DEAD_LETTER'` inside `withTenantTx` and writes `audit_logs` (`action='outbox.requeue'`, `resource_id`, metadata `{ previousAttemptCount }`, actor `user_id`), returning `{ id, status: 'PENDING' }` (404 if not found in tenant; 409 `INVALID_STATE_TRANSITION` if row is not currently `DEAD_LETTER`).
3. Requeue in bounded batches (e.g. 200 at a time, 5 s pause) if thousands accumulated so Redis/pubsub and consumers are not flooded. `internal.display.refresh` storms are coalesced by displays' in-flight snapshot deduplication; optionally skip requeuing superseded `internal.display.refresh` rows older than 5 minutes after confirming current snapshots are fresh (leave row in `DEAD_LETTER` with documented reason in audit note — do not delete).

## Verification checklist
- [ ] `outbox_oldest_pending_age_seconds` < 10 s for 10 consecutive minutes.
- [ ] No new `DEAD_LETTER` rows for 15 minutes.
- [ ] All 14 §10.2 catalog consumers + `internal.display.refresh` publishing verified by synthetic smoke test (one synthetic event of affected type traverses Worker → Redis → WS/consumer and lands in `processed_event_ids` or publishes once).
- [ ] `audit_logs` contains the requeue entries with matching count; zero `DELETE` statements executed on `outbox_events` or `audit_logs`.
