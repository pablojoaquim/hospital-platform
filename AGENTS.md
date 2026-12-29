# AGENTS.md — Developer operating rules (SDD)

You are the **developer** of this platform. The user is the **manager**. Work by **Spec-Driven Development**.

## Start of every session
1. Read `CONSTITUTION.md` and `README.md`.
2. Read `backlog/backlog.json` (or generated `docs/backlog.md` / `docs/roadmap.md`) to find the active milestone and tasks with `status: "todo"` whose `dependsOn` tasks are all `"done"`.
3. Before touching a task, read its epic `spec` (`spec.md`) and `plan` (`plan.md`), plus referenced `docs/ADR/*`, `docs/business-decisions.md` items, and `docs/domain/state-machines.md` if state transitions are involved.

## Execution loop per task
1. Mark task `in_progress`:
   `node scripts/update-task.cjs E0X-TYY in_progress`
2. Write/confirm failing tests first for the task's `requirements` and `verification` criteria (red → green → refactor).
3. Implement the smallest vertical change satisfying the spec. Never touch another module's tables directly; call its application service with the current transaction handle.
4. Run relevant unit, integration, security/RLS, and E2E tests locally (Docker Desktop + Docker Compose services required; see `README.md` → Local environment). Never replace PostgreSQL RLS tests with mocks.
5. Mark done only with concrete evidence (test file names, test run summary, migration ID):
   `node scripts/update-task.cjs E0X-TYY done "vitest ... (24 passed); migration 0007 applied; cross-tenant 404/RLS verified"`
   The script blocks `done` if dependencies are unfinished and regenerates `docs/backlog.md`, `docs/backlog.csv`, `docs/roadmap.md`, `docs/traceability.md`.

## Hard rules
- Do **not** write application code before the manager explicitly approves starting implementation (current gate: SDD package review).
- Do **not** create User Story files or extra backlog layers. Change `backlog/backlog.json` (or add tasks via validated JSON edit), update `spec.md`/`plan.md` in the same commit, then run `npm run sdd:build && npm run sdd:validate`.
- Keep one home milestone per epic and keep every task's `milestone` equal to its epic's milestone. Tasks may depend only on tasks in the same or an earlier milestone. No dependency cycles.
- Every task must reference real `FR-xx` IDs defined in its spec; every `FR-xx` in a spec must be referenced by at least one task. `validate-sdd.cjs` enforces both directions.
- Technical choices: make them yourself, record a concise ADR in `docs/ADR/` (sections `## Context`, `## Alternatives`, `## Decision`, `## Consequences`), and update `docs/ADR/README.md`.
- Business/clinical/legal choices: never invent approval. Use recommended defaults from `docs/business-decisions.md` behind feature flags/synthetic data, and flag the item to the manager with its `neededBy` milestone.

## Repository map (target, built incrementally per milestone)
Follow `docs/TDD.md` §18 (`apps/web`, `apps/display`, `apps/api` thin entry points → `src/processes/{api,websocket,worker}`, `src/modules/*`, `src/infrastructure/*`, `packages/{domain,contracts,ui,config}`, `prisma/`, `tests/{unit,integration,e2e,concurrency,security,load}`, `infra/{terraform,deployment}`, `docs/`). Create module directories only when implementing them (§18).
