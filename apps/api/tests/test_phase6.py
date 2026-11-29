import asyncio
import uuid

import httpx

from app.db.seed import seed_initial_data
from app.db.session import SessionLocal, init_db
from app.main import app


def _setup_seed() -> None:
    init_db()
    with SessionLocal() as db:
        seed_initial_data(db)


async def _login(client: httpx.AsyncClient, email: str, password: str) -> dict:
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    return resp.json()


def test_seasonal_weather_predictive_failure_engine():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            citizen_auth = await _login(client, "citizen@cvi.in", "citizen123")
            citizen_headers = {"Authorization": f"Bearer {citizen_auth['access_token']}"}

            officer_auth = await _login(client, "officer@cvi.in", "authority123")
            officer_headers = {"Authorization": f"Bearer {officer_auth['access_token']}"}

            # Citizen cannot run authority predictive engine
            assert (await client.get("/api/v1/authority/predictions", headers=citizen_headers)).status_code == 403
            assert (
                await client.post(
                    "/api/v1/authority/predictions/run",
                    json={"season": "monsoon"},
                    headers=citizen_headers,
                )
            ).status_code == 403

            # Run Monsoon Heavy Rain scenario and persist PredictiveAlerts
            monsoon_resp = await client.post(
                "/api/v1/authority/predictions/run",
                json={"season": "monsoon", "rainfall_mm_override": 65.0, "persist": True},
                headers=officer_headers,
            )
            assert monsoon_resp.status_code == 200
            m_data = monsoon_resp.json()
            assert m_data["weather_context"]["season"] == "monsoon"
            assert m_data["weather_context"]["rainfall_mm_24h"] == 65.0
            assert m_data["summary"]["total_wards"] >= 4
            assert m_data["summary"]["persisted"] is True
            assert all(len(f["failure_chain"]) >= 2 and f["recommended_preventive_action"] for f in m_data["forecasts"])

            # Persisted alerts appear on public predictive alerts endpoint
            alerts_resp = await client.get("/api/v1/alerts/predictive")
            assert alerts_resp.status_code == 200
            assert any("65mm/24h" in (a["weather_trigger"] or "") for a in alerts_resp.json()["alerts"])

            # Run Peak Summer Heatwave scenario
            summer_resp = await client.post(
                "/api/v1/authority/predictions/run",
                json={"season": "summer_heat", "temp_c_override": 45.0, "persist": True},
                headers=officer_headers,
            )
            assert summer_resp.status_code == 200
            assert summer_resp.json()["weather_context"]["season"] == "summer_heat"
            assert any("Water Main" in f["predicted_issue"] for f in summer_resp.json()["forecasts"])

    asyncio.run(_run())


def test_automated_resolution_feedback_calls_and_auto_reopen():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            citizen_auth = await _login(client, "citizen@cvi.in", "citizen123")
            citizen_headers = {"Authorization": f"Bearer {citizen_auth['access_token']}"}

            other_auth = await _login(client, "meera@cvi.in", "citizen123")
            other_headers = {"Authorization": f"Bearer {other_auth['access_token']}"}

            officer_auth = await _login(client, "officer@cvi.in", "authority123")
            officer_headers = {"Authorization": f"Bearer {officer_auth['access_token']}"}

            # 1. Create a citizen complaint and resolve it with a resolution photo
            create_resp = await client.post(
                "/api/v1/complaints",
                json={
                    "ward_id": "WARD-JPR-09",
                    "category": "garbage",
                    "severity": "high",
                    "lat": 26.9168,
                    "lng": 75.8091,
                    "location_source": "gps",
                    "scanner_mode": "manual_category",
                    "landmarks_text": "Ajmeri Gate Bus Stand",
                    "language_code": "hi",
                    "regional_complaint_text": f"अजमेरी गेट बस स्टैंड के पास कचरा ढेर ({uuid.uuid4().hex[:6]}).",
                },
                headers=citizen_headers,
            )
            assert create_resp.status_code == 201
            cid = create_resp.json()["complaint"]["id"]

            resolve_resp = await client.patch(
                f"/api/v1/authority/complaints/{cid}/status",
                json={
                    "new_status": "Resolved",
                    "resolution_photo_data_url": f"data:image/jpeg;base64,CLEANED_PROOF_{uuid.uuid4().hex}",
                },
                headers=officer_headers,
            )
            assert resolve_resp.status_code == 200
            call_id = resolve_resp.json()["feedback_call_id"]
            assert call_id is not None

            # 2. Citizen sees the queued localized feedback call; another citizen cannot hijack it
            my_calls = await client.get("/api/v1/feedback-calls/me", headers=citizen_headers)
            assert my_calls.status_code == 200
            matching = [c for c in my_calls.json()["calls"] if c["id"] == call_id]
            assert len(matching) == 1
            assert matching[0]["call_status"] == "queued"
            assert cid in matching[0]["prompt_script"]

            hijack = await client.post(
                f"/api/v1/feedback-calls/{call_id}/respond",
                json={"satisfied": True},
                headers=other_headers,
            )
            assert hijack.status_code == 403

            # 3. Dissatisfied citizen reply ("2") automatically reopens the complaint
            reopen_reply = await client.post(
                f"/api/v1/feedback-calls/{call_id}/respond",
                json={
                    "satisfied": False,
                    "rating": 1,
                    "dtmf_or_voice_reply": "2 (Not resolved)",
                    "citizen_note": "Waste pile still present behind stall.",
                },
                headers=citizen_headers,
            )
            assert reopen_reply.status_code == 200
            r_data = reopen_reply.json()
            assert r_data["auto_reopened"] is True
            assert r_data["complaint_status"] == "Reopened"
            assert r_data["call"]["call_status"] == "reopened_by_citizen"

            detail = await client.get(f"/api/v1/complaints/{cid}", headers=citizen_headers)
            assert detail.status_code == 200
            assert detail.json()["complaint"]["status"] == "Reopened"

            # 4. Authority re-resolves and triggers a fresh call -> satisfied response awards +10 pts
            re_resolve = await client.patch(
                f"/api/v1/authority/complaints/{cid}/status",
                json={"new_status": "Resolved", "note": "Cleared behind stall"},
                headers=officer_headers,
            )
            assert re_resolve.status_code == 200
            second_call_id = re_resolve.json()["feedback_call_id"]
            assert second_call_id != call_id

            confirm_reply = await client.post(
                f"/api/v1/feedback-calls/{second_call_id}/respond",
                json={"satisfied": True, "rating": 5, "dtmf_or_voice_reply": "1 (Fixed)"},
                headers=citizen_headers,
            )
            assert confirm_reply.status_code == 200
            c_data = confirm_reply.json()
            assert c_data["auto_reopened"] is False
            assert c_data["citizen_points_awarded"] == 10
            assert c_data["call"]["call_status"] == "completed"

            # Authority calls summary reflects completed & reopened calls
            auth_calls = await client.get("/api/v1/authority/feedback-calls", headers=officer_headers)
            assert auth_calls.status_code == 200
            assert auth_calls.json()["kpis"]["reopened_count"] >= 1
            assert auth_calls.json()["kpis"]["completed_calls"] >= 2

    asyncio.run(_run())
