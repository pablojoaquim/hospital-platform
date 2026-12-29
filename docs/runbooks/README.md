# Operational Runbooks (TDD §16, §23)

Baseline: `docs/TDD.md` §15–§16, `docs/domain/deployment-design.md`, `docs/domain/security-design.md`, BD-11.
These runbooks are written during SDD and **verified by game-day / drill execution in E16 (M10)** before production go-live. Any runbook whose drill has not been executed is marked **Untested in staging** in release sign-off.

## Runbook index

| Scenario (TDD §16) | Runbook | Owning task | Automated coverage |
|---|---|---|---|
| Database outage / primary failover / connection exhaustion | [database-outage.md](database-outage.md) | E17 database/chaos verification task (M10) | Container kill / RDS failover drill |
| Redis outage (pub/sub, cache, rate limits) | [redis-outage.md](redis-outage.md) | E17 resilience task | Integration test with Redis stopped |
| WebSocket / display disconnection & reconnect storm | [websocket-outage.md](websocket-outage.md) | E13 + E17 resilience tasks | Playwright WS kill + reconnect E2E (`E2E-16`) |
| Worker backlog / outbox dead-letter accumulation | [worker-backlog.md](worker-backlog.md) | E03 + E17 resilience tasks | Outbox fault-injection test |
| Compromised display credentials / device token leak | [compromised-display-credentials.md](compromised-display-credentials.md) | E13 security task | Revocation + socket disconnect security test |
| Tenant suspension (non-payment, security containment, legal order) | [tenant-suspension.md](tenant-suspension.md) | E02 + E17 security tasks | Cross-endpoint `403 TENANT_SUSPENDED` matrix test |
| Backup restoration / PITR / restore drill | [backup-restoration.md](backup-restoration.md) + [restore-drill-report-template.md](restore-drill-report-template.md) | E17 backup & restore drill task | Staging restore drill with measured RPO/RTO |

## Universal incident protocol (apply to every runbook)

1. **Declare & timestamp:** record incident start in UTC, incident ID (`INC-YYYY-MM-DD-NN`), incident lead, severity (`SEV-1` patient-flow halt across tenants or data breach; `SEV-2` single-tenant degradation or non-PHI display stale; `SEV-3` minor/degraded non-critical), and affected scope (which tenants/regions/processes).
2. **Protect evidence without spreading PHI:**
   - Export CloudWatch Logs Insights / Loki queries **by `requestId` / `correlationId` / trace ID and metric series only**.
   - Never copy patient names, MRNs, identifiers, free-text notes, or request/response bodies into tickets, chat, or drill reports. Our services redact PHI in logs (see `api-conventions.md`); if PHI is discovered in logs, treat as a **security/privacy incident** (`security-design.md` breach path) and restrict log bucket access.
   - Snapshot current metric dashboards and ECS task counts before restarting services (evidence of root cause).
3. **Contain first, fix second:** prefer toggling documented feature flags, draining unhealthy ECS tasks, scaling WS/API/worker services, or suspending a single compromised device/tenant over ad-hoc DB edits. **Never** edit `queue_entries`, `care_episodes`, or `appointments` directly with SQL in production to "fix flow" — use application endpoints (or support SQL only with migration-owner approval, full backup/PITR checkpoint, and dual sign-off, recorded in `audit_logs` incident note where applicable).
4. **Communicate:** hospital operational contact informed within 15 min on SEV-1 (per tenant support agreement); updates every 30 min; state facts and ETA confidence, never speculate on data loss before reconciliation checks.
5. **Recover & verify:** run the runbook's **Verification** checklist (health endpoints, synthetic queue smoke, outbox lag zero, snapshot parity) before declaring resolved.
6. **Reconcile after recovery:**
   - Compare `care_episodes` vs `queue_entries` active-status consistency (no episode `DISCHARGED`/`CANCELLED`/`REFERRED` with non-terminal queue entries).
   - Check `outbox_events` rows stuck in `PENDING`/`FAILED` past threshold and `dead_letter` count = expected.
   - Confirm displays reconnect and match authoritative snapshot (`NFR-006`).
7. **Post-incident review:** within 5 business days produce blameless postmortem (timeline UTC, root cause, contributing factors, customer impact, corrective tasks added to `backlog/backlog.json` with FR links or linked incident epic task, runbook update). Attach measured RTO/RPO where relevant.

## Environment quick reference

| Target | How to run commands | Health endpoints |
|---|---|---|
| Local Compose | `docker compose ps`, `docker compose logs --tail=200 <service>`, `docker compose restart <service>` (services: `postgres`, `redis`, `keycloak`, `minio`, `api`, `ws`, `worker`, `web`, `display`) | API `:3001/health/live` + `:3001/health/ready`; WS `:3002/health/live` + `:3002/health/ready`; Worker `:3003/health/live` + `:3003/health/ready` |
| Staging / Production AWS (`sa-east-1`, BD-12) | AWS CLI + ECS Exec (`aws ecs execute-command`, disabled by default in prod except break-glass role `ops-breakglass` with CloudTrail logging); DB access via SSM Session Manager port-forward through bastion/ECS task using short-lived IAM DB credentials or Secrets Manager credential fetched to memory — never printed | ALB target group health checks on container port `3000` (`/health/live` for liveness, `/health/ready` for ALB readiness; `/health/ready` returns HTTP 200 with `checks.redis: "degraded"` on Redis-only failure per ADR-020 — so ALB never mass-drains tasks during Redis outage) |

**Important ADR-020 health contract (memorize before acting on alerts):**
- Postgres failure → `/health/ready` returns **503** → ALB removes task from rotation; ECS replacement tasks also fail until DB recovers. **Do not** reboot all ECS tasks in a loop during a DB outage (thundering herd on DB recovery). Instead raise desired count only after DB healthy, or temporarily pause new task launches.
- Redis failure → `/health/ready` returns **200** (`status: "ok"`, `checks.redis: "degraded"`). API continues serving REST via PostgreSQL; WS falls back to single-node adapter only if instance-local (in multi-instance prod WS cross-instance broadcast is degraded — see `websocket-outage.md` and `redis-outage.md`).
