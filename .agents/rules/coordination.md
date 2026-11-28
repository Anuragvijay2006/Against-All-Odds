---
trigger: always_on
---

# CVI Multi-Developer Coordination Rules

1. **Read Status First:** Before implementing any new phase or feature, read `docs/PHASE_STATUS.md` to verify what is already built and which teammate owns which branch.
2. **Branch Hygiene:** Never build new phases directly on `main`. Work on a feature branch (`feat/phaseX-...`) branched from an up-to-date `main`, and update `docs/PHASE_STATUS.md` in the same PR.
3. **Preserve Existing Contracts:** Do not rename or break existing `/api/v1` endpoints, role-based privacy rules (citizen approximate GPS vs. authority exact GPS), or `apps/api/tests/test_phase0.py`.
4. **Modular Additions:** Place new FastAPI endpoints in separate router files under `apps/api/app/routers/` (e.g., `voice.py`, `authority.py`, `map.py`) and register them cleanly in `apps/api/app/main.py` to minimize merge conflicts.
5. **Dual-Database & Mock-Safe Rule:** Keep local SQLite (`cvi_dev.db`) and `USE_MOCK_AI=true` working out of the box alongside PostgreSQL + PostGIS (`infra/db/init.sql`), and mirror any schema changes in both `apps/api/app/db/models.py` and `infra/db/init.sql`.
6. **Verify Before Commit:** Run `cd apps/api; .venv\Scripts\python -m pytest -v` and `cd apps/web; npm run build` before committing or opening a PR.
