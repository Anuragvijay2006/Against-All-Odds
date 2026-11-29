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


def test_dual_map_layers_privacy_and_authority_overlays():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            citizen_auth = await _login(client, "citizen@cvi.in", "citizen123")
            citizen_headers = {"Authorization": f"Bearer {citizen_auth['access_token']}"}

            officer_auth = await _login(client, "officer@cvi.in", "authority123")
            officer_headers = {"Authorization": f"Bearer {officer_auth['access_token']}"}

            # Citizen view enforces ~120m approximate zones on neighbors & hides heatmap/clusters/assets
            c_resp = await client.get("/api/v1/map/layers", headers=citizen_headers)
            assert c_resp.status_code == 200
            c_data = c_resp.json()
            assert c_data["mode"] == "citizen"
            assert c_data["clusters"] == []
            assert c_data["heatmap_points"] == []
            assert c_data["assets"] == []

            own_pins = [p for p in c_data["pins"] if p["is_own_complaint"]]
            other_pins = [p for p in c_data["pins"] if not p["is_own_complaint"]]
            assert len(own_pins) > 0 and len(other_pins) > 0
            assert all(p["location_precision"] == "exact" and p["privacy_radius_meters"] == 0 for p in own_pins)
            assert all(
                p["location_precision"] == "approximate"
                and p["privacy_radius_meters"] == 120
                and "english_translation" not in p
                and "authenticity_score" not in p
                for p in other_pins
            )

            # Authority view returns exact GPS, heatmap points, merged clusters (with retained IDs), and assets
            a_resp = await client.get("/api/v1/map/layers", headers=officer_headers)
            assert a_resp.status_code == 200
            a_data = a_resp.json()
            assert a_data["mode"] == "authority"
            assert len(a_data["heatmap_points"]) > 0
            assert len(a_data["assets"]) >= 4
            assert len(a_data["clusters"]) >= 1
            assert all(p["location_precision"] == "exact" and "english_translation" in p for p in a_data["pins"])
            cluster_leads = {cl["primary_complaint_id"]: cl for cl in a_data["clusters"]}
            assert "CVI-2026-0101" in cluster_leads
            assert "CVI-2026-0106" in cluster_leads["CVI-2026-0101"]["retained_ids"]

    asyncio.run(_run())


def test_map_voice_summary_and_reverse_geocode():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            citizen_auth = await _login(client, "citizen@cvi.in", "citizen123")
            headers = {"Authorization": f"Bearer {citizen_auth['access_token']}"}

            voice_hi = await client.get(
                "/api/v1/map/voice-summary",
                params={"ward_id": "WARD-JPR-14", "language_code": "hi"},
                headers=headers,
            )
            assert voice_hi.status_code == 200
            v_data = voice_hi.json()
            assert v_data["speech_locale"] == "hi-IN"
            assert v_data["ward_id"] == "WARD-JPR-14"
            assert v_data["risk_level"] in {"red", "orange", "green"}
            assert "Johari Bazaar" in v_data["voice_summary_text"]

            voice_en = await client.get(
                "/api/v1/map/voice-summary",
                params={"ward_id": "WARD-JPR-18", "language_code": "en"},
                headers=headers,
            )
            assert voice_en.status_code == 200
            assert voice_en.json()["speech_locale"] == "en-IN"
            assert "Malviya Nagar" in voice_en.json()["voice_summary_text"]

            geo = await client.get(
                "/api/v1/map/reverse-geocode",
                params={"lat": 26.8545, "lng": 75.8052},
                headers=headers,
            )
            assert geo.status_code == 200
            g_data = geo.json()
            assert g_data["ward_id"] == "WARD-JPR-18"
            assert "Malviya Nagar" in g_data["suggested_landmark"]

    asyncio.run(_run())
