# CVI Phase Status & Team Coordination

> Update this file in your PR whenever you start or finish a phase so both teammates (and their Antigravity agents) stay aligned.

## Phase Tracker

| Phase | Scope | Owner | Branch | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 0** | Monorepo, PostgreSQL/SQLite models, Auth & Privacy, i18n, Jaipur Ward Seed | Initial Setup | `main` | **Done** |
| **Phase 1** | Mobile Citizen Shell (5 home screens), IndexedDB offline drafts/sync, GPS & scanner fallbacks | Track A (Phase 1) | `feat/phase1-citizen-offline` | **Done** |
| **Phase 2** | 5s Problem Scanner + 4-step Voice Flow (ASR, TTS complaint-only, urgent safety alerts, receipt) | Track A (Phase 2) | `feat/phase2-voice-scanner` | **Done** |
| **Phase 3** | Authenticity check, face/plate blurring, duplicate merging (retain IDs), R/O/G density | Track B (Phase 3) | `feat/phase3-authenticity-triage` | **Done** |
| **Phase 4** | Dual Interactive Civic Map (Citizen approx/voice vs. Authority exact/heatmap/clusters) | Track B (Phase 4) | `feat/phase4-civic-map` | **Done** |
| **Phase 5** | Authority Dashboard, Visual Analytics, `Submitted -> Resolved` workflow, resolution photos | Track B (Phase 5) | `feat/phase5-authority-dashboard` | **Done** |
| **Phase 6** | Automated Resolution-Feedback Calls + Seasonal/Weather Predictive Failure Engine | Track B (Phase 6) | `feat/phase6-calls-prediction` | **Done** |
| **Phase 7** | Citizen Rewards Profile (points, history, milestones), accessibility & E2E verification | Track A (Phase 7) | `feat/phase7-rewards-qa` | **Done** |

## Current Active API Endpoints (Do Not Break)
- `GET /health`
- `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `PATCH /api/v1/auth/preferences`
- `GET /api/v1/i18n/languages`, `GET /api/v1/i18n/bundle/{lang_code}`
- `GET /api/v1/wards`, `GET /api/v1/wards/nearest`, `GET /api/v1/complaints` (role-aware PII/GPS masking), `POST /api/v1/complaints`, `POST /api/v1/complaints/sync` (idempotent offline draft sync), `GET /api/v1/complaints/{complaint_id}`, `POST /api/v1/scanner/analyze`, `POST /api/v1/voice/transcribe`, `POST /api/v1/voice/tts-preview`, `POST /api/v1/voice/submit`, `GET /api/v1/alerts/predictive`, `GET /api/v1/rewards/me`, `GET /api/v1/rewards/profile`, `GET /api/v1/analytics/summary`, `GET /api/v1/triage/density`, `GET /api/v1/authority/triage`, `POST /api/v1/authority/triage/{complaint_id}`, `POST /api/v1/authority/privacy-blur`, `GET /api/v1/authority/clusters`, `POST /api/v1/authority/clusters/merge`, `POST /api/v1/authority/clusters/unmerge`, `GET /api/v1/map/layers`, `GET /api/v1/map/voice-summary`, `GET /api/v1/map/reverse-geocode`, `GET /api/v1/authority/dashboard`, `PATCH /api/v1/authority/complaints/{complaint_id}/status`, `POST /api/v1/authority/complaints/{complaint_id}/resolution-photo`, `GET /api/v1/authority/predictions`, `POST /api/v1/authority/predictions/run`, `GET /api/v1/authority/feedback-calls`, `POST /api/v1/authority/complaints/{complaint_id}/feedback-call`, `GET /api/v1/feedback-calls/me`, `POST /api/v1/feedback-calls/{call_id}/respond`

## Suggested Two-Person Parallel Split
- **Track A (Citizen & Voice/Offline):** Phases 1, 2, 7 (`apps/web/src/app/(citizen)/`, `apps/api/app/routers/voice.py`)
- **Track B (Map, Authority & Prediction):** Phases 3, 4, 5, 6 (`apps/web/src/app/authority/`, `apps/api/app/routers/authority.py`, `apps/api/app/services/predictor.py`)
