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


def test_rewards_profile_milestones_and_privacy_leaderboard():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            citizen_auth = await _login(client, "citizen@cvi.in", "citizen123")
            citizen_headers = {"Authorization": f"Bearer {citizen_auth['access_token']}"}

            officer_auth = await _login(client, "officer@cvi.in", "authority123")
            officer_headers = {"Authorization": f"Bearer {officer_auth['access_token']}"}

            # Authority cannot access citizen rewards profile
            assert (await client.get("/api/v1/rewards/profile", headers=officer_headers)).status_code == 403

            # Legacy Phase 0 endpoint /rewards/me still works
            me_resp = await client.get("/api/v1/rewards/me", headers=citizen_headers)
            assert me_resp.status_code == 200
            assert me_resp.json()["total_points"] >= 140

            # Full Phase 7 rewards profile
            prof_resp = await client.get("/api/v1/rewards/profile", headers=citizen_headers)
            assert prof_resp.status_code == 200
            prof = prof_resp.json()
            assert prof["total_points"] >= 140
            assert prof["current_tier"]["id"] in {"civic_sentinel", "neighborhood_guardian", "ward_champion", "jaipur_civic_hero"}
            assert len(prof["milestones"]) == 5
            assert prof["stats"]["total_citizens"] >= 2
            assert prof["stats"]["rank"] >= 1

            # Privacy-safe leaderboard masks full names and leaks zero emails
            assert len(prof["leaderboard"]) >= 2
            for entry in prof["leaderboard"]:
                assert "@" not in entry["display_name"]
                assert "email" not in entry

    asyncio.run(_run())


def test_end_to_end_civic_lifecycle_phase0_to_phase7():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # Phase 0: Register a fresh citizen (starts with 25 welcome points)
            unique_email = f"e2e_{uuid.uuid4().hex[:8]}@cvi.in"
            reg = await client.post(
                "/api/v1/auth/register",
                json={
                    "email": unique_email,
                    "full_name": "Kiran Chauhan",
                    "password": "password123",
                    "role": "citizen",
                    "preferred_language": "hi",
                    "ward_id": "WARD-JPR-22",
                },
            )
            assert reg.status_code == 201
            citizen_token = reg.json()["access_token"]
            citizen_headers = {"Authorization": f"Bearer {citizen_token}"}
            assert reg.json()["user"]["reward_points"] == 25

            officer_auth = await _login(client, "officer@cvi.in", "authority123")
            officer_headers = {"Authorization": f"Bearer {officer_auth['access_token']}"}

            # Phase 2: 5s Problem Scanner + 4-step Voice Flow + Receipt (+20 pts -> 45)
            scan = await client.post(
                "/api/v1/scanner/analyze",
                json={
                    "frames": [f"data:image/jpeg;base64,E2E_SCAN_FRAME_{uuid.uuid4().hex}"],
                    "hint_category": "drainage",
                    "language_code": "hi",
                },
                headers=citizen_headers,
            )
            assert scan.status_code == 200
            assert scan.json()["detected_category"] == "drainage"

            trans = await client.post(
                "/api/v1/voice/transcribe",
                json={
                    "raw_transcript": "मानसरोवर सेक्टर 5 में नालि जाम है",
                    "language_code": "hi",
                    "scanner_category": "drainage",
                    "landmarks_text": "Mansarovar Sector 5 Park",
                },
                headers=citizen_headers,
            )
            assert trans.status_code == 200
            t_data = trans.json()

            voice_submit = await client.post(
                "/api/v1/voice/submit",
                json={
                    "ward_id": "WARD-JPR-22",
                    "category": t_data["detected_category"],
                    "severity": t_data["severity"],
                    "lat": 26.8662,
                    "lng": 75.7552,
                    "location_source": "gps",
                    "scanner_mode": "five_second_scan",
                    "landmarks_text": "Mansarovar Sector 5 Park",
                    "language_code": "hi",
                    "raw_transcript": t_data["raw_transcript"],
                    "corrected_transcript": t_data["corrected_transcript"],
                    "regional_complaint_text": t_data["regional_complaint_text"],
                    "frames": [f"data:image/jpeg;base64,E2E_VOICE_FRAME_{uuid.uuid4().hex}"],
                },
                headers=citizen_headers,
            )
            assert voice_submit.status_code == 201
            lead_id = voice_submit.json()["complaint"]["id"]
            assert voice_submit.json()["receipt"]["points_awarded"] == 20

            # Phase 1 & 3: Offline draft sync near same coordinate auto-clusters while retaining ID (+15 pts -> 60)
            sync_resp = await client.post(
                "/api/v1/complaints/sync",
                json={
                    "drafts": [
                        {
                            "client_draft_id": f"e2e-draft-{uuid.uuid4().hex[:8]}",
                            "ward_id": "WARD-JPR-22",
                            "category": "drainage",
                            "severity": "moderate",
                            "lat": 26.8663,
                            "lng": 75.7553,
                            "location_source": "gps",
                            "scanner_mode": "photo_upload",
                            "landmarks_text": "Mansarovar Sector 5 Gate",
                            "language_code": "hi",
                            "regional_complaint_text": "सेक्टर 5 गेट पर भी नाली ओवरफ्लो हो रही है।",
                            "media_data_url": f"data:image/jpeg;base64,E2E_DRAFT_MEDIA_{uuid.uuid4().hex}",
                        }
                    ]
                },
                headers=citizen_headers,
            )
            assert sync_resp.status_code == 200
            child_id = sync_resp.json()["results"][0]["complaint_id"]
            assert sync_resp.json()["reward_points"] == 60

            child_detail = await client.get(f"/api/v1/complaints/{child_id}", headers=citizen_headers)
            assert child_detail.status_code == 200
            assert child_detail.json()["complaint"]["parent_cluster_id"] == lead_id
            assert child_detail.json()["complaint"]["media"][0]["privacy_blurred"] is True

            # Phase 4: Dual Interactive Map layers verify cluster & privacy separation
            auth_map = await client.get(
                "/api/v1/map/layers",
                params={"ward_id": "WARD-JPR-22"},
                headers=officer_headers,
            )
            assert auth_map.status_code == 200
            clusters = {c["primary_complaint_id"]: c for c in auth_map.json()["clusters"]}
            assert lead_id in clusters
            assert child_id in clusters[lead_id]["retained_ids"]

            # Phase 5: Authority resolves lead with resolution photo -> syncs child (+25 + 15 = 40 pts -> 100 pts, unlocks Civic Sentinel)
            for st in ("Under Review", "Assigned", "In Progress"):
                r = await client.patch(
                    f"/api/v1/authority/complaints/{lead_id}/status",
                    json={"new_status": st},
                    headers=officer_headers,
                )
                assert r.status_code == 200

            resolved = await client.patch(
                f"/api/v1/authority/complaints/{lead_id}/status",
                json={
                    "new_status": "Resolved",
                    "resolution_photo_data_url": f"data:image/jpeg;base64,E2E_RESOLVED_{uuid.uuid4().hex}",
                    "sync_cluster": True,
                },
                headers=officer_headers,
            )
            assert resolved.status_code == 200
            call_id = resolved.json()["feedback_call_id"]
            assert child_id in resolved.json()["synced_cluster_ids"]

            # Phase 6: Run predictive engine & confirm automated resolution-feedback call (+10 pts -> 110)
            pred = await client.post(
                "/api/v1/authority/predictions/run",
                json={"season": "monsoon", "persist": True},
                headers=officer_headers,
            )
            assert pred.status_code == 200

            confirm = await client.post(
                f"/api/v1/feedback-calls/{call_id}/respond",
                json={"satisfied": True, "rating": 5},
                headers=citizen_headers,
            )
            assert confirm.status_code == 200
            assert confirm.json()["citizen_points_awarded"] == 10

            # Phase 7: Verify citizen rewards profile reflects full lifecycle & Civic Sentinel milestone
            profile = await client.get("/api/v1/rewards/profile", headers=citizen_headers)
            assert profile.status_code == 200
            p_data = profile.json()
            assert p_data["total_points"] == 110
            assert p_data["current_tier"]["id"] == "civic_sentinel"
            assert p_data["next_milestone"]["id"] == "neighborhood_guardian"
            assert p_data["stats"]["resolved_reports"] >= 2
            assert any(h["milestone_unlocked"] == "Civic Sentinel" for h in p_data["history"])

    asyncio.run(_run())
