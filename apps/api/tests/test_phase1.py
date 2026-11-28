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


def test_nearest_ward_lookup():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # Coordinates near Malviya Nagar (26.8549, 75.8243)
            resp = await client.get("/api/v1/wards/nearest", params={"lat": 26.855, "lng": 75.824})
            assert resp.status_code == 200
            data = resp.json()
            assert data["nearest_ward"]["id"] == "WARD-JPR-18"
            assert len(data["alternatives"]) >= 3

    asyncio.run(_run())


def test_offline_draft_sync_is_idempotent_and_handles_fallbacks():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            citizen_auth = await _login(client, "citizen@cvi.in", "citizen123")
            headers = {"Authorization": f"Bearer {citizen_auth['access_token']}"}

            draft_gps_fallback = f"draft-gps-{uuid.uuid4().hex[:8]}"
            draft_manual = f"draft-manual-{uuid.uuid4().hex[:8]}"

            payload = {
                "drafts": [
                    {
                        "client_draft_id": draft_gps_fallback,
                        "ward_id": "WARD-JPR-22",
                        "category": "water_leak",
                        "severity": "high",
                        "lat": None,
                        "lng": None,
                        "location_source": "gps_fallback",
                        "scanner_mode": "manual_category",
                        "landmarks_text": "Near Mansarovar Metro Pillar 42",
                        "language_code": "hi",
                        "regional_complaint_text": "मेट्रो पिलर 42 के पास पानी की पाइप लाइन फूट गई है।",
                    },
                    {
                        "client_draft_id": draft_manual,
                        "ward_id": "WARD-JPR-14",
                        "category": "broken_streetlight",
                        "severity": "moderate",
                        "lat": 26.9192,
                        "lng": 75.8269,
                        "location_source": "manual_pin",
                        "scanner_mode": "photo_upload",
                        "landmarks_text": "Badi Chaupar North Corner",
                        "language_code": "en",
                        "regional_complaint_text": "Two streetlights near Badi Chaupar are flickering and dark.",
                        "media_data_url": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
                    },
                ]
            }

            first_sync = await client.post("/api/v1/complaints/sync", json=payload, headers=headers)
            assert first_sync.status_code == 200
            first_data = first_sync.json()
            assert first_data["synced_count"] == 2
            assert first_data["deduplicated_count"] == 0
            assert first_data["results"][0]["sync_status"] == "synced"

            # Re-sending the exact same client_draft_ids must be idempotent
            retry_sync = await client.post("/api/v1/complaints/sync", json=payload, headers=headers)
            assert retry_sync.status_code == 200
            retry_data = retry_sync.json()
            assert retry_data["synced_count"] == 0
            assert retry_data["deduplicated_count"] == 2
            assert all(r["sync_status"] == "duplicate_skipped" for r in retry_data["results"])
            assert retry_data["results"][0]["complaint_id"] == first_data["results"][0]["complaint_id"]

            # Detail endpoint returns history & owner exact location, while another citizen gets approximate GPS
            created_id = first_data["results"][1]["complaint_id"]
            detail = await client.get(f"/api/v1/complaints/{created_id}", headers=headers)
            assert detail.status_code == 200
            c_detail = detail.json()["complaint"]
            assert c_detail["is_own_complaint"] is True
            assert c_detail["location_precision"] == "exact"
            assert c_detail["location_source"] == "manual_pin"
            assert c_detail["scanner_mode"] == "photo_upload"
            assert c_detail["media_count"] == 1
            assert len(c_detail["history"]) >= 1

            other_auth = await _login(client, "meera@cvi.in", "citizen123")
            other_headers = {"Authorization": f"Bearer {other_auth['access_token']}"}
            other_view = await client.get(f"/api/v1/complaints/{created_id}", headers=other_headers)
            assert other_view.status_code == 200
            other_c = other_view.json()["complaint"]
            assert other_c["is_own_complaint"] is False
            assert other_c["location_precision"] == "approximate"
            assert "english_translation" not in other_c
            assert "media" not in other_c

    asyncio.run(_run())
