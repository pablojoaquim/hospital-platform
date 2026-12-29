# Runbook — Backup Restoration, Point-in-Time Recovery (PITR) & Restore Drill

Baseline: TDD §14.4, §15, §16; BD-11 (RPO ≤ 5 min, RTO ≤ 60 min defaults — **Open (default active)** pending manager confirmation), BD-12 (region `sa-east-1` residency), BD-13 (retention); `docs/domain/deployment-design.md`.

## Hard safety rules (read first)
1. **Never restore over the production writer instance.** PostgreSQL RDS PITR and snapshot restores **always create a new DB instance** in AWS. Production cutover is an explicit, separately approved traffic switch step; drills never switch production traffic.
2. **No production PHI in lower environments without manager + privacy approval (BD-02/BD-12/BD-13 and `test-strategy.md`):** routine scheduled restore drills run against **staging** (populated with realistic synthetic data) or into an **isolated, network-restricted VPC subnet group with no route to app tiers, internet, or hospital networks**, using short-lived test-only credentials, with strict access logging and **secure teardown immediately after verification**. Any real-data disaster recovery uses production-grade security controls (KMS encryption with same/prod CMK, RLS enabled — never run app as table owner or `BYPASSRLS`, security groups restricted to restored VPC app SGs).
3. Restored instances must have **deletion protection enabled** immediately after verification until drill sign-off complete (and during real DR until cutover declared stable), then explicitly deleted after drill report is archived (preventing stray cloud cost and untracked PHI copies — CMK-encrypted storage deleted per AWS key/data lifecycle).
4. Record every restore action (snapshot ID or target timestamp, actor, ticket ID, start/end timestamps) for chain of custody.

## What is backed up (Terraform, ADR-026 / `deployment-design.md`)
- **RDS PostgreSQL Multi-AZ:** automated daily snapshots + continuous WAL archiving (`backup_retention_period` default 35 days in prod, 7 days staging; KMS encryption at rest). Point-in-time recovery window = retention period (`LatestRestorableTime` typically ~5 min behind now → basis for RPO ≤ 5 min).
- **Cross-region / cross-account resilience:** default per TDD §14.4 requires documented cross-region strategy if required by BD-12 (residency law: cross-region copy **outside `sa-east-1`** requires manager + Legal approval per BD-12! Default: cross-region snapshot copy **disabled** until BD-12 approved; local Multi-AZ + PITR within `sa-east-1` active by default). Record BD-12 decision here once closed: `Cross-region copy target = <TBD by BD-12>`.
- **S3 report exports:** non-clinical operational CSV exports only (ADR-021) with 7-day lifecycle expiry and S3 versioning — ephemeral/reproducible from DB queries, not part of critical restore scope.
- **Terraform state:** remote S3 backend with versioning + DynamoDB lock table (recoverable independently of RDS).
- **Keycloak / Cognito:** local dev Keycloak realm exported in repo (`infra/local/keycloak-realm-export.json` synthetic config only — imported into environments via IaC); production AWS uses Cognito (managed user pool config in Terraform — users recreated/re-invited from IdP if user pool disaster ever occurred; application `users`/`memberships` live in PostgreSQL and restore with DB).

## Procedure A — Scheduled restore drill (staging / isolated VPC)

### Step 1 — Pre-drill preparation (T-1 day)
- Open drill ticket, assign roles: **Drill Lead** (runs commands), **Verifier** (independent checks), **Approver** (manager or designated ops lead).
- Choose recovery mode:
  - **Snapshot restore** (tests full snapshot recoverability, tests `RTO_actual`).
  - **PITR to specific timestamp** (tests `RPO_actual` — inject a known synthetic marker row at time `T_mark` in staging DB, note UTC timestamp to second, let 2 minutes elapse, pick `restore_time = T_mark + 60s`).
- Confirm isolated target DB subnet group (private isolated subnets — no NAT route to internet, no route from production app subnets; security group allows 5432 **only** from the drill verifier runner security group).
- Confirm parameter group for restored instance matches production settings (`rds.force_ssl=1`, `shared_preload_libraries` if any, timezone UTC, `idle_in_transaction_session_timeout` set at role level by bootstrap migration).

### Step 2 — Record baseline metrics in source before restore (for comparison)
Run from read-only admin session (never print row contents — **counts and aggregate hashes of non-PHI structural IDs only**):
```sql
SELECT 'tenants' AS t, count(*) FROM tenants
UNION ALL SELECT 'users', count(*) FROM users
UNION ALL SELECT 'tenant_patients', count(*) FROM tenant_patients
UNION ALL SELECT 'care_episodes', count(*) FROM care_episodes
UNION ALL SELECT 'triage_assessments', count(*) FROM triage_assessments
UNION ALL SELECT 'queue_entries', count(*) FROM queue_entries
UNION ALL SELECT 'queue_calls', count(*) FROM queue_calls
UNION ALL SELECT 'consultations', count(*) FROM consultations
UNION ALL SELECT 'appointments', count(*) FROM appointments
UNION ALL SELECT 'outbox_events', count(*) FROM outbox_events
UNION ALL SELECT 'audit_logs', count(*) FROM audit_logs
ORDER BY 1;
```
Also record `SELECT now() AS source_clock_utc, max(created_at) AS latest_audit_at FROM audit_logs;` and for `T_mark` marker test record marker `id` UUID (non-PHI synthetic row ID).

### Step 3 — Start restore (record `T_start` = UTC now)
**Snapshot restore:**
```bash
aws rds restore-db-instance-from-db-snapshot \
  --region sa-east-1 \
  --db-instance-identifier hmp-drill-restore-<yyyymmdd> \
  --db-snapshot-identifier <snapshot-id> \
  --db-subnet-group-name <isolated-db-subnet-group> \
  --vpc-security-group-ids <sg-drill-db> \
  --no-publicly-accessible \
  --multi-az \
  --storage-type gp3 \
  --enable-deletion-protection \
  --tags Key=Purpose,Value=RestoreDrill Key=Ticket,Value=<INC-or-DRILL-ID>
```
**PITR restore:**
```bash
aws rds restore-db-instance-to-point-in-time \
  --region sa-east-1 \
  --source-db-instance-identifier <source-db-id> \
  --target-db-instance-identifier hmp-pitr-drill-<yyyymmdd> \
  --restore-time <UTC-ISO8601-timestamp> \
  --db-subnet-group-name <isolated-db-subnet-group> \
  --vpc-security-group-ids <sg-drill-db> \
  --no-publicly-accessible \
  --multi-az \
  --enable-deletion-protection \
  --tags Key=Purpose,Value=RestoreDrill Key=Ticket,Value=<DRILL-ID>
```
Poll `aws rds describe-db-instances --db-instance-identifier <target> --query 'DBInstances[0].DBInstanceStatus'` until `available` (record `T_db_available`).

### Step 4 — Post-restore database hardening (mandatory before connecting app)
AWS restores retain original roles, password hashes, grants, RLS policies, and extensions:
1. Rotate master password to a fresh drill-only secret in Secrets Manager (`aws rds modify-db-instance ... --master-user-password` via Secrets Manager rotation or direct CLI, never echo password to terminal logs — pass via AWS CLI `--master-user-password` from Secrets Manager JSON in memory or `--apply-immediately` + rotate secret immediately).
2. **Keep `app_runtime` and `app_identity_login` credentials**: rotate `app_runtime` and `app_identity_login` passwords on restored instance so restored DB cannot be accessed using old app credentials from another environment:
   ```sql
   -- Run as master/migration_owner via psql using SSL (PGPASSWORD passed via env from Secrets Manager, never argv)
   ALTER ROLE app_runtime WITH PASSWORD :'new_app_pw';
   ALTER ROLE app_identity_login WITH PASSWORD :'new_identity_pw';
   ```
   Store new passwords in an isolated drill Secrets Manager secret deleted at teardown.
3. Verify role attributes (`\du` or `SELECT rolname, rolsuper, rolbypassrls, rolcanlogin FROM pg_roles WHERE rolname LIKE 'app%';`): `app_runtime` must have `rolsuper=f, rolbypassrls=f`; `app_identity_login` `rolsuper=f, rolbypassrls=f`; `migration_owner` `NOLOGIN` in app pools (used only for migrations). Confirm `FORCE ROW LEVEL SECURITY` still active (`SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relrowsecurity=false AND relname IN (<tenant tables>)` returns 0 rows for tenant tables).

### Step 5 — Integrity, RLS, and application smoke verification
Run automated script `tests/drill/restore-verification` (E17 task) from verifier runner inside isolated subnets with `DATABASE_URL` pointed at restored instance as `app_runtime` (using Prisma) and migration role for non-PHI metadata checks:
1. **Row counts & checksums** (all tables in Step 2): for snapshot restore, counts must equal snapshot-time baseline; for PITR, must equal expected state at `restore_time` (marker at `T_mark` present if `T_mark < restore_time`; a synthetic second marker written at `T_mark + 90s` after `restore_time` must be **absent** — proves PITR precision!).
2. **Referential integrity orphan checks = 0** on critical composite FK chains (`care_episodes` → `tenant_patients`/`sites`/`sectors`, `triage_assessments` → `care_episodes`, `queue_entries` → `care_episodes`/`queues`, `consultations` → `care_episodes`, `room_assignments` → `consultations`/`rooms`, `appointments` → `tenant_patients`). Note: PostgreSQL guarantees declared FK consistency on crash recovery automatically; this verifies business-completeness assumptions after PITR cutover across cross-row workflows.
3. **State machine consistency invariants (non-PHI counts only):**
   - Episodes in `DISCHARGED`/`REFERRED`/`CANCELLED` with active queue entries → must be **0**.
   - `IN_CONSULTATION` episodes without an `IN_PROGRESS` consultation → investigate (expected **0** unless consultation cancellation in flight — both happen in single tx so expected **0**).
   - `queue_entries` with >1 row per `(tenant_id, care_episode_id)` in active statuses → must be **0** (partial unique index enforced at DB level anyway — verify index exists).
   - Un-released `room_assignments` per consultation > 1 → **0**.
4. **Cross-tenant RLS test against restored DB (real `app_runtime` connection, Testcontainers not used here — direct staging-style test):**
   - Pick two distinct `tenant_id` UUIDs from `tenants` (UUIDs only, no names).
   - Under `withTenantTx(tenantA, systemDrillUserId)` attempt `SELECT count(*) FROM tenant_patients WHERE tenant_id = tenantB` → must be **0**; attempt insert with `tenant_id = tenantB` → must fail with RLS violation.
   - As `app_runtime` direct query `SELECT count(*) FROM global_patients` → must fail with `permission denied`.
5. **Application smoke test against restored instance** (ephemeral ECS task or isolated runner executing `api` container with env `DATABASE_URL` to restored DB, `REDIS_URL` to an **isolated drill Redis** — never shared staging/prod Redis where pub/sub or cache keys could cross-contaminate — `KEYCLOAK_ISSUER` to test IdP):
   - `/health/ready` → HTTP 200 (`checks.postgres: "ok"`, `checks.redis: "ok"`).
   - Synthetic login + create new synthetic episode + triage + call-next + consultation start/complete in a dedicated drill tenant on restored DB → succeeds and writes new `outbox_events` + `audit_logs` (proves app is not merely reading tables but can transact with full constraints/triggers/functions). Use isolated Redis so no real WS receives drill pub/sub messages.
6. **Record `T_ready`**: time when all checks above pass. Compute and record in [restore-drill-report-template.md](restore-drill-report-template.md):
   - `RTO_actual` = `T_ready - T_start` (for real disaster include detection time `T_detect → T_ready` as well).
   - `RPO_actual` = for PITR drill `restore_time - T_last_confirmed_committed_before_target` (measured as newest transaction timestamp present in restored DB vs target restore timestamp — also `target_restore_time - actual_max_committed_time` shows how close recovery got to requested point; for disaster RPO report `T_outage_start - max_committed_tx_timestamp_preserved`).

### Step 6 — Teardown (same day for drill)
1. After Verifier signs report and Drill Lead verifies report archived (committed to `docs/drills/YYYY-MM-DD-restore-drill.md` in repo — contains **only UUIDs, counts, timings, and pass/fail**, zero PHI):
   - Disable deletion protection on drill instance: `aws rds modify-db-instance --db-instance-identifier <drill-id> --no-deletion-protection --apply-immediately`.
   - Delete drill DB instance (`aws rds delete-db-instance --db-instance-identifier <drill-id> --skip-final-snapshot` for isolated synthetic-only drill; `--final-db-snapshot-identifier <...>` only if explicitly needed for investigation with same KMS controls and scheduled cleanup date tag).
   - Delete drill Secrets Manager secrets (`aws secretsmanager delete-secret --secret-id <drill-secret> --force-delete-without-recovery` after verifying no other resource uses it), stop any ephemeral ECS tasks / isolated Redis instance, verify CloudWatch alarm state cleared.
2. Confirm teardown checklist ticked in drill report before closing ticket.

## Procedure B — Real disaster recovery cutover (production — SEV-1)
1. **Declare disaster & freeze writes:** manager + incident commander decision to initiate DR (do not initiate PITR for transient single-query slowness). Stop API/worker writes cleanly: scale `worker` to 0 first (halts outbox publishing), set maintenance mode / scale `api` to 0 after allowing in-flight requests to drain up to 60 s (or revoke ALB routing to API and WS write endpoints), suspend Keycloak/Cognito app client flows if user-pool corruption suspected (usually leave IdP running).
2. **Snapshot current broken instance first (if accessible)** for forensic comparison (`aws rds create-db-snapshot`) — never skip this when recovering from logical corruption or human error, because PITR to T-1 may overwrite the only way to reconstruct rows created between T-1 and outage.
3. **Choose target recovery timestamp** with manager + hospital representative awareness: for logical corruption caused by a bad migration/deploy, choose timestamp immediately before the damaging transaction (`T_corrupt - 1 min`) verified from `audit_logs` timestamps of first bad transaction ID. **Communicate shared-database tradeoff:** restoring whole RDS cluster to T-1 rolls back **all tenants** to that point (cross-tenant data loss of interval T-1→outage unless forward-replayed; single-tenant logical recovery instead restores to side instance and extracts only affected rows under legal/manager-approved procedure — never overwrite other tenants' newer data silently!).
4. Run Procedure A Steps 3–5 on the restored instance (to isolated subnet group first, verify integrity).
5. **Security hardening of restored instance** (Step 4 password rotations only if environment boundary changes — for real prod replacement instance, keep app credentials consistent with Secrets Manager or update Secrets Manager atomically and roll ECS services).
6. **Cutover traffic (dual approval: Incident Commander + Manager):**
   - Update application Secrets Manager `DATABASE_HOST` (and if changed, credentials) to restored endpoint DNS; confirm Prisma `connection_limit` pools reconnect cleanly.
   - Scale `worker` and `api` and `ws` back to normal desired count (stagger: API first → verify `/health/ready` → Worker → WS).
   - **Reconcile missing interval transactions:** identify writes accepted between `restore_time` and outage from external traces (ALB logs contain route templates + timestamps only, WAF logs, client retry queues, hospital registration paper backup logs during downtime). Re-enter missed registrations/episodes through normal application APIs (generates fresh audit trail linking incident reference code — never replay raw SQL inserts bypassing domain invariants or duplicate `idempotency_keys`). Document each manually re-entered episode count (counts only, IDs in restricted incident appendix).
   - Force all displays to reconnect/refetch snapshot (restart WS service or publish per-sector `internal.display.refresh` — displays refetch authoritative `activeCalls` from restored DB, NFR-006).
7. Keep pre-disaster source DB instance (if it survived) isolated with `deletion protection` enabled for minimum 14 days (or per Legal hold) before decommission approval by manager. Update PITR monitoring alerts immediately after cutover (new RDS instance ARN/identifier must be attached to CloudWatch alarms, backup retention policy, Terraform state import!). **Important:** import the new DB instance into Terraform state (`terraform import aws_db_instance.postgres <new-id>` or rename resource address in state per runbook plan, verified with `terraform plan` showing zero unexpected replacement) so next `terraform apply` never destroys the restored production DB. In practice with Terraform-managed RDS: perform restore via Terraform (`restore_to_point_in_time` / `snapshot_identifier` arguments with `lifecycle` review) or execute CLI restore followed immediately by Terraform state import by platform engineer before any further `terraform apply` — document exact method used.

## Recovery gaps & limitations to disclose honestly to manager
- Restoring RDS restores database state only: in-flight requests during outage window that had not committed are lost (clients see 5xx). Committed DB transactions before `restore_time` are durable.
- Data committed **after** PITR target timestamp is **not** in restored DB — hence mandatory reconciliation of interval writes using ALB/audit trail + hospital paper fallback logs (Procedure B Step 6). This is inherent to single shared PostgreSQL PITR and is why meeting RPO ≤ 5 min with tight monitoring matters.
- IdP (Cognito/Keycloak) is outside RDS backup scope — user authentication continuity depends on IdP availability (Cognito managed service SLA; local Keycloak is dev-only).
