# Restore Drill Report — Template

Copy to `docs/drills/YYYY-MM-DD-restore-drill.md` after executing `docs/runbooks/backup-restoration.md` Procedure A.
**PHI / confidentiality rule:** this report may contain only non-PHI UUIDs (tenant/user/marker row IDs), counts, error codes, timings, AWS resource identifiers, and names of engineering roles (use role titles + corporate emails, never patient/staff-patient clinical identifiers). Delete drill resources **before** merging report.

## 1. Drill metadata
- **Drill ticket / reference code:**
- **Date (UTC):**
- **Environment:** Staging (isolated VPC drill subnets) / Other approved isolated scope
- **AWS region (must match BD-12 residency):** `sa-east-1` (confirm)
- **Recovery mode:** Snapshot restore (`snapshot_identifier` below) / PITR (`source-db-instance-identifier` + `restore-time`)
- **Drill Lead (role/email):** | **Verifier (role/email):** | **Approver (role/email):**
- **Manager approval reference (if real data touched — must be NO for routine drill unless separately approved):** No real production PHI used: YES / NO (if NO → mark **Not authorized to execute**)

## 2. Timing measurements & RPO/RTO
| Milestone | UTC timestamp |
|---|---|
| `T_start` (restore command issued) | |
| `T_db_available` (RDS status `available`) | |
| `T_hardened` (passwords rotated, SG/RLS verified) | |
| `T_ready` (all integrity + RLS + app smoke checks passed) | |
| Source `max(audit_logs.created_at)` immediately before drill | |
| Requested `restore-time` (PITR only) | |
| Restored `max(audit_logs.created_at)` | |

- **`RTO_actual`** = `T_ready − T_start` = ___ min ___ s (Target default BD-11: **≤ 60 min** — PASS / FAIL)
- **`RPO_actual`** (PITR / restore point accuracy):
  - Marker row created at `T_mark` = ___ (expected present): present? YES / NO
  - Marker row created at `T_after` = `T_mark + 90 s` > `restore-time` (expected absent): absent? YES / NO
  - Measured data-loss window (for PITR accuracy) = ___ min ___ s (Target default BD-11: **≤ 5 min** — PASS / FAIL)
- If target missed: root-cause analysis & corrective backlog task ID (must be added to `backlog/backlog.json`): ___

## 3. Snapshot / PITR identifiers & isolation settings
- Source DB instance identifier: | Source snapshot identifier / PITR window (`EarliestRestorableTime` → `LatestRestorableTime`): |
- Restored drill DB instance identifier: | Target DB subnet group (isolated): |
- Security group ingress rule for 5432 (CIDR / SG ID — must be drill verifier SG only): |
- Publicly accessible flag on restored instance (must be `false`): |
- Multi-AZ enabled: | KMS key used (ID alias only): |
- Deletion protection enabled immediately after `available` (yes/time): |

## 4. Integrity verification results (counts & booleans only)
| Check | Expected | Observed | PASS/FAIL |
|---|---|---|---|
| Row counts table set (paste count table from `database-design` tables — counts only) | Baseline at restore point | | |
| Marker `id` UUID present/absent assertions | Per §2 | | |
| Cross-entity composite FK orphan count (sum over all declared FKs via `pg_constraint` check script) | 0 | | |
| Terminal episodes (`DISCHARGED`/`REFERRED`/`CANCELLED`) with active queue entries | 0 | | |
| `IN_CONSULTATION` episodes without `IN_PROGRESS` consultation | 0 | | |
| Consultations with > 1 open room assignment | 0 (DB unique index present: yes/no) | | |
| `app_runtime` role attributes `rolsuper=false`, `rolbypassrls=false` | true | | |
| `app_identity_login` role attributes `rolsuper=false`, `rolbypassrls=false` | true | | |
| Tables with `FORCE ROW LEVEL SECURITY` missing on tenant-scoped tables | 0 | | |
| Cross-tenant RLS read `app_runtime` tenant A selecting tenant B rows | 0 rows returned | | |
| Cross-tenant RLS insert `app_runtime` tenant A inserting `tenant_id=B` | SQLSTATE `42501` rejected | | |
| Direct `app_runtime` `SELECT` on `global_patients` | `permission denied` (`42501`) | | |

## 5. Application smoke test on restored DB
- API image tag tested: | Redis target used (isolated drill Redis ID — never shared env): |
- `/health/ready` status code & `checks.postgres` / `checks.redis`: |
- Synthetic drill tenant ID (UUID only) created for write smoke test: |
- Synthetic workflow steps passed (`emergency registration` → `triage assessment` → `call-next` → `consultation start` → `consultation complete` → `episode closed`): YES / NO
- Outbox rows published for smoke workflow: | Audit rows written: |
- Restore drill p95 latency of smoke endpoints (informational, staging hardware noted): |

## 6. Sign-off & teardown (report may not be merged with unchecked teardown items)
- [ ] Verifier independently re-ran integrity & RLS queries and confirmed results above.
- [ ] Drill report reviewed and approved by Drill Approver.
- [ ] Deletion protection disabled on drill DB instance at UTC: ___
- [ ] Drill DB instance deleted (AWS CLI/console confirmation ID or event ID): ___ (Final snapshot skipped for synthetic-only drill: YES / NO — if NO, snapshot ID + deletion date: ___)
- [ ] Drill Secrets Manager secrets deleted: | Isolated drill Redis deleted: | Any ephemeral ECS tasks/services removed: |
- [ ] Zero leftover non-Terraform-managed RDS instances in AWS account verified by CLI listing (`aws rds describe-db-instances --query 'DBInstances[].DBInstanceIdentifier'`):

**Approver signature / date (UTC):**
