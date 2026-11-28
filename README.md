# Civic Voice Intelligence (CVI)

AI-Powered Civic Reporting and Predictive Infrastructure Intelligence.

## Phase 0 Status (Implemented)
- **Monorepo Layout:** `apps/api` (FastAPI), `apps/web` (Next.js PWA), `infra/db` (PostgreSQL + PostGIS schema & Docker Compose).
- **Database & Seed Data:** Automatic local SQLite initialization (`cvi_dev.db`) or PostgreSQL + PostGIS (`infra/db/init.sql`), seeded with 4 Jaipur wards, infrastructure assets, 6 multilingual civic complaints, predictive risk alerts (Red/Orange/Green), and citizen reward ledger entries.
- **Role-Based Auth & Privacy:** JWT auth (`citizen` vs `authority`) with coordinate fuzzing and PII isolation on citizen queries, plus English translation & analytics access restricted to authorities.
- **Multilingual Dictionary:** Supports English (`en`), Hindi (`hi`), Rajasthani (`raj`), Hinglish (`hinglish`), Marathi (`mr`), and Tamil (`ta`) including the 4-step Voice Flow prompts.

## Quick Start (Local)

### 1. Start the Backend (`apps/api`)
```powershell
cd apps/api
.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```
API docs: http://localhost:8000/docs

### 2. Start the Frontend (`apps/web`)
```powershell
cd apps/web
npm run dev
```
App URL: http://localhost:3000

### 3. Demo Accounts
- **Citizen (Hindi):** `citizen@cvi.in` / `citizen123`
- **Citizen (Rajasthani):** `meera@cvi.in` / `citizen123`
- **Authority (JMC Engineer):** `officer@cvi.in` / `authority123`
