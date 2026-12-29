# Archived v1 backlog artifacts (read-only history)

These five files belong to the **pre-SDD backlog** and are kept for audit traceability only. **Do not import tasks, user story IDs, or schedule estimates from them.**

| Archived file | Why superseded | Replaced by |
|---------------|----------------|-------------|
| `product-backlog-epics-and-tasks.md` | 19 epics / 201 tasks with orphan tasks, cross-epic UI/test duplication, mis-phased outbox & audit, and technical `[DECISION]` items put on the manager | `backlog/backlog.json` → generated `docs/backlog.md` & `docs/backlog.csv` |
| `user-stories.md` | Extra 109-story tier with 32 cross-epic links (e.g., `US-091` pointing to admin UI instead of consultation UI), 19 orphan tasks, and unbacked S3 promises | Role workflows + `FR-xx` requirements inside `specs/<NN>-<slug>/spec.md` |
| `implementation-plan.md` | Mixed sprint units with week durations, assumed an 11-person team, story ID ranges scattered across phases, conflicting `A–H` slices vs `P0–P10` phases | Generated `docs/roadmap.md` (Milestones M0–M10 → Epics → demo checkpoints, one home milestone per epic) |
| `product-backlog.csv` | 329 mixed rows (stories + tasks + epics), stale after restructure | Generated `docs/backlog.csv` — one row per task, UTF-8 BOM for Excel |
| `backlog-explorer.html` | Interactive viewer of the superseded 3-tier model (19 epics / 109 stories / 201 tasks) | Clean Markdown checklists (`docs/backlog.md`), roadmap (`docs/roadmap.md`), and CSV for any external tracker |

Authoritative documents going forward: `CONSTITUTION.md`, `AGENTS.md`, `docs/TDD.md` (unchanged v0.2 baseline), `docs/ADR/`, `docs/business-decisions.md`, `docs/domain/`, `specs/`, and `backlog/backlog.json`.
