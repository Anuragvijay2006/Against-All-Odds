import asyncio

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


def test_health_and_seed_loaded():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            health = await client.get("/health")
            assert health.status_code == 200
            assert health.json()["status"] == "ok"

            wards = await client.get("/api/v1/wards")
            assert wards.status_code == 200
            assert len(wards.json()["wards"]) >= 4

    asyncio.run(_run())


def test_multilingual_bundles():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            langs = (await client.get("/api/v1/i18n/languages")).json()["languages"]
            codes = {item["code"] for item in langs}
            assert {"en", "hi", "raj", "hinglish", "mr", "ta"}.issubset(codes)

            hi_bundle = (await client.get("/api/v1/i18n/bundle/hi")).json()
            assert "प्रॉब्लम स्कैनर" in hi_bundle["strings"]["home"]["problem_scanner"]

            raj_bundle = (await client.get("/api/v1/i18n/bundle/raj")).json()
            assert "थारो स्वागत" in raj_bundle["strings"]["voice_flow"]["welcome_scan"]

    asyncio.run(_run())


def test_role_based_privacy_and_analytics_guard():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            citizen_auth = await _login(client, "citizen@cvi.in", "citizen123")
            citizen_headers = {"Authorization": f"Bearer {citizen_auth['access_token']}"}

            # Citizen cannot access authority analytics
            denied = await client.get("/api/v1/analytics/summary", headers=citizen_headers)
            assert denied.status_code == 403

            # Citizen gets approximate coordinates for other citizens' complaints
            c_list = (await client.get("/api/v1/complaints", headers=citizen_headers)).json()["complaints"]
            other_complaints = [c for c in c_list if not c["is_own_complaint"]]
            assert len(other_complaints) > 0
            assert all(c["location_precision"] == "approximate" for c in other_complaints)
            assert all("english_translation" not in c for c in other_complaints)

            # Authority gets exact coordinates, English translations, and analytics
            officer_auth = await _login(client, "officer@cvi.in", "authority123")
            officer_headers = {"Authorization": f"Bearer {officer_auth['access_token']}"}

            a_list = (await client.get("/api/v1/complaints", headers=officer_headers)).json()["complaints"]
            assert all("english_translation" in c and "authenticity_score" in c for c in a_list)

            summary = await client.get("/api/v1/analytics/summary", headers=officer_headers)
            assert summary.status_code == 200
            assert summary.json()["total_complaints"] >= 6

    asyncio.run(_run())
