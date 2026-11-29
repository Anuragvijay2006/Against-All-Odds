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


def test_privacy_blur_and_authenticity_reuse_detection():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            citizen_auth = await _login(client, "citizen@cvi.in", "citizen123")
            citizen_headers = {"Authorization": f"Bearer {citizen_auth['access_token']}"}

            officer_auth = await _login(client, "officer@cvi.in", "authority123")
            officer_headers = {"Authorization": f"Bearer {officer_auth['access_token']}"}

            # 1. Citizen cannot access authority triage queue
            forbidden = await client.get("/api/v1/authority/triage", headers=citizen_headers)
            assert forbidden.status_code == 403

            # 2. Standalone privacy blur preview returns pHash and SVG blurred_url
            unique_frame = f"data:image/jpeg;base64,PHASE3_UNIQUE_SCAN_{uuid.uuid4().hex}"
            blur_resp = await client.post(
                "/api/v1/authority/privacy-blur",
                json={
                    "media_data_url": unique_frame,
                    "category": "damaged_road",
                    "redact_faces": True,
                    "redact_plates": True,
                },
                headers=citizen_headers,
            )
            assert blur_resp.status_code == 200
            blur_data = blur_resp.json()
            assert len(blur_data["phash"]) == 16
            assert blur_data["blurred_url"].startswith("data:image/svg+xml;base64,")
            assert blur_data["faces_blurred"] >= 1
            assert blur_data["plates_blurred"] >= 1

            # 3. Submit original report in Ward 14 with unique frame -> verified & blurred
            first_resp = await client.post(
                "/api/v1/complaints",
                json={
                    "ward_id": "WARD-JPR-14",
                    "category": "damaged_road",
                    "severity": "high",
                    "lat": 26.9182,
                    "lng": 75.8295,
                    "location_source": "gps",
                    "scanner_mode": "five_second_scan",
                    "landmarks_text": "Tripolia Gate East",
                    "language_code": "en",
                    "regional_complaint_text": "Deep asphalt crack near Tripolia Gate East lane.",
                    "media_data_url": unique_frame,
                },
                headers=citizen_headers,
            )
            assert first_resp.status_code == 201
            first_id = first_resp.json()["complaint"]["id"]

            detail_resp = await client.get(f"/api/v1/complaints/{first_id}", headers=citizen_headers)
            assert detail_resp.status_code == 200
            media_items = detail_resp.json()["complaint"]["media"]
            assert len(media_items) == 1
            assert media_items[0]["privacy_blurred"] is True
            assert media_items[0]["url"].startswith("data:image/svg+xml;base64,")
            assert len(media_items[0]["phash"]) == 16

            # 4. Re-using exact same frame in a distant ward (Ward 22) flags reused_or_recycled_media
            reused_resp = await client.post(
                "/api/v1/complaints",
                json={
                    "ward_id": "WARD-JPR-22",
                    "category": "garbage",
                    "severity": "moderate",
                    "lat": 26.8712,
                    "lng": 75.7591,
                    "location_source": "gps",
                    "scanner_mode": "photo_upload",
                    "landmarks_text": "Mansarovar Plaza Gate",
                    "language_code": "en",
                    "regional_complaint_text": "Garbage pile uploaded using recycled photo from another ward.",
                    "media_data_url": unique_frame,
                },
                headers=citizen_headers,
            )
            assert reused_resp.status_code == 201
            reused_id = reused_resp.json()["complaint"]["id"]

            triage_resp = await client.get("/api/v1/authority/triage", headers=officer_headers)
            assert triage_resp.status_code == 200
            items_by_id = {item["id"]: item for item in triage_resp.json()["items"]}
            assert "reused_or_recycled_media" in items_by_id[reused_id]["authenticity_flags"]
            assert items_by_id[reused_id]["authenticity_score"] < 0.65

            # 5. Officer can override/verify or flag a complaint via POST /authority/triage/{id}
            override_resp = await client.post(
                f"/api/v1/authority/triage/{reused_id}",
                json={"override_verdict": "flagged", "note": "Confirmed cross-ward recycled image"},
                headers=officer_headers,
            )
            assert override_resp.status_code == 200
            assert override_resp.json()["verdict"] == "flagged"
            assert override_resp.json()["authenticity_score"] <= 0.35

    asyncio.run(_run())


def test_duplicate_merging_retains_ids_and_rog_density():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            citizen_auth = await _login(client, "citizen@cvi.in", "citizen123")
            citizen_headers = {"Authorization": f"Bearer {citizen_auth['access_token']}"}

            officer_auth = await _login(client, "officer@cvi.in", "authority123")
            officer_headers = {"Authorization": f"Bearer {officer_auth['access_token']}"}

            # Create two nearby streetlight complaints in Ward 09 (<50m apart)
            c1 = await client.post(
                "/api/v1/complaints",
                json={
                    "ward_id": "WARD-JPR-09",
                    "category": "broken_streetlight",
                    "severity": "moderate",
                    "lat": 26.9125,
                    "lng": 75.8025,
                    "location_source": "gps",
                    "scanner_mode": "manual_category",
                    "landmarks_text": "MI Road Block C",
                    "language_code": "en",
                    "regional_complaint_text": "Streetlight feeder pole #12 is dark at MI Road Block C.",
                },
                headers=citizen_headers,
            )
            assert c1.status_code == 201
            c1_id = c1.json()["complaint"]["id"]

            c2 = await client.post(
                "/api/v1/complaints",
                json={
                    "ward_id": "WARD-JPR-09",
                    "category": "broken_streetlight",
                    "severity": "moderate",
                    "lat": 26.9126,
                    "lng": 75.8026,
                    "location_source": "gps",
                    "scanner_mode": "manual_category",
                    "landmarks_text": "MI Road Block C Corner",
                    "language_code": "en",
                    "regional_complaint_text": "Dark streetlight near MI Road Block C Corner.",
                },
                headers=citizen_headers,
            )
            assert c2.status_code == 201
            c2_data = c2.json()["complaint"]
            c2_id = c2_data["id"]

            # Auto-clustered while retaining child ID
            assert c2_id != c1_id
            assert c2_data["parent_cluster_id"] == c1_id

            # Retained child ID remains directly queryable
            c2_detail = await client.get(f"/api/v1/complaints/{c2_id}", headers=citizen_headers)
            assert c2_detail.status_code == 200
            assert c2_detail.json()["complaint"]["id"] == c2_id

            # Unmerge and re-merge via authority endpoints
            unmerge = await client.post(
                "/api/v1/authority/clusters/unmerge",
                json={"complaint_id": c2_id},
                headers=officer_headers,
            )
            assert unmerge.status_code == 200
            assert unmerge.json()["detached"] is True

            merge = await client.post(
                "/api/v1/authority/clusters/merge",
                json={"primary_id": c1_id, "child_ids": [c2_id]},
                headers=officer_headers,
            )
            assert merge.status_code == 200
            m_data = merge.json()
            assert m_data["primary_complaint_id"] == c1_id
            assert c1_id in m_data["retained_member_ids"]
            assert c2_id in m_data["retained_member_ids"]
            assert m_data["cluster_size"] >= 2

            clusters_resp = await client.get(
                "/api/v1/authority/clusters",
                params={"ward_id": "WARD-JPR-09"},
                headers=officer_headers,
            )
            assert clusters_resp.status_code == 200
            lead_ids = {c["primary_complaint_id"] for c in clusters_resp.json()["active_clusters"]}
            assert c1_id in lead_ids

            # Role-aware R/O/G density check
            citizen_density = await client.get("/api/v1/triage/density", headers=citizen_headers)
            assert citizen_density.status_code == 200
            c_density_data = citizen_density.json()
            assert c_density_data["summary"]["total_wards"] >= 4
            for w in c_density_data["wards"]:
                assert w["density_level"] in {"red", "orange", "green"}
                assert "flagged_count" not in w
                for hs in w["hotspots"]:
                    assert hs["location_precision"] == "approximate"
                    assert "retained_complaint_ids" not in hs

            officer_density = await client.get("/api/v1/triage/density", headers=officer_headers)
            assert officer_density.status_code == 200
            for w in officer_density.json()["wards"]:
                assert "flagged_count" in w
                assert "avg_authenticity_score" in w
                for hs in w["hotspots"]:
                    assert hs["location_precision"] == "exact"
                    assert "retained_complaint_ids" in hs

    asyncio.run(_run())
