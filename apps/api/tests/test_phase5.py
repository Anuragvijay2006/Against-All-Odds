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


def test_authority_dashboard_analytics_and_guards():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            citizen_auth = await _login(client, "citizen@cvi.in", "citizen123")
            citizen_headers = {"Authorization": f"Bearer {citizen_auth['access_token']}"}

            officer_auth = await _login(client, "officer@cvi.in", "authority123")
            officer_headers = {"Authorization": f"Bearer {officer_auth['access_token']}"}

            # Citizen cannot access authority dashboard or workflow endpoints
            assert (await client.get("/api/v1/authority/dashboard", headers=citizen_headers)).status_code == 403
            assert (
                await client.patch(
                    "/api/v1/authority/complaints/CVI-2026-0104/status",
                    json={"new_status": "Under Review"},
                    headers=citizen_headers,
                )
            ).status_code == 403

            dash = await client.get("/api/v1/authority/dashboard", headers=officer_headers)
            assert dash.status_code == 200
            d_data = dash.json()
            assert d_data["kpis"]["total_complaints"] >= 6
            assert len(d_data["analytics"]["by_status"]) == 6
            assert len(d_data["analytics"]["by_ward"]) >= 4
            assert len(d_data["analytics"]["trend_series"]) == 7
            assert len(d_data["analytics"]["by_category"]) >= 1

    asyncio.run(_run())


def test_submitted_to_resolved_workflow_and_resolution_photos():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            citizen_auth = await _login(client, "citizen@cvi.in", "citizen123")
            citizen_headers = {"Authorization": f"Bearer {citizen_auth['access_token']}"}

            officer_auth = await _login(client, "officer@cvi.in", "authority123")
            officer_headers = {"Authorization": f"Bearer {officer_auth['access_token']}"}

            # Create two nearby complaints that cluster together (lead + retained child)
            c_lead = await client.post(
                "/api/v1/complaints",
                json={
                    "ward_id": "WARD-JPR-14",
                    "category": "water_leak",
                    "severity": "high",
                    "lat": 26.9199,
                    "lng": 75.8235,
                    "location_source": "gps",
                    "scanner_mode": "manual_category",
                    "landmarks_text": "Bapu Bazaar Gate 2",
                    "language_code": "en",
                    "regional_complaint_text": f"Main pipe burst near Bapu Bazaar Gate 2 ({uuid.uuid4().hex[:6]}).",
                },
                headers=citizen_headers,
            )
            assert c_lead.status_code == 201
            lead_id = c_lead.json()["complaint"]["id"]

            c_child = await client.post(
                "/api/v1/complaints",
                json={
                    "ward_id": "WARD-JPR-14",
                    "category": "water_leak",
                    "severity": "moderate",
                    "lat": 26.9200,
                    "lng": 75.8236,
                    "location_source": "gps",
                    "scanner_mode": "manual_category",
                    "landmarks_text": "Bapu Bazaar Gate 2 Corner",
                    "language_code": "en",
                    "regional_complaint_text": f"Water leak flooding Bapu Bazaar Gate 2 ({uuid.uuid4().hex[:6]}).",
                },
                headers=citizen_headers,
            )
            assert c_child.status_code == 201
            child_id = c_child.json()["complaint"]["id"]
            assert c_child.json()["complaint"]["parent_cluster_id"] == lead_id

            # Step through Submitted -> Under Review -> Assigned -> In Progress
            for next_st in ("Under Review", "Assigned", "In Progress"):
                step_resp = await client.patch(
                    f"/api/v1/authority/complaints/{lead_id}/status",
                    json={
                        "new_status": next_st,
                        "assigned_department": "PHED Water Supply",
                        "note": f"Moved to {next_st}",
                    },
                    headers=officer_headers,
                )
                assert step_resp.status_code == 200
                assert step_resp.json()["new_status"] == next_st

            # Attempting Resolved without a resolution photo must fail with 400
            no_photo = await client.patch(
                f"/api/v1/authority/complaints/{lead_id}/status",
                json={"new_status": "Resolved"},
                headers=officer_headers,
            )
            assert no_photo.status_code == 400

            # Resolving with resolution photo succeeds, awards citizen points, and syncs clustered child
            res_photo_payload = f"data:image/jpeg;base64,AFTER_REPAIR_PROOF_{uuid.uuid4().hex}"
            resolved_resp = await client.patch(
                f"/api/v1/authority/complaints/{lead_id}/status",
                json={
                    "new_status": "Resolved",
                    "note": "Joint sealed and valve pressure restored.",
                    "resolution_photo_data_url": res_photo_payload,
                    "sync_cluster": True,
                },
                headers=officer_headers,
            )
            assert resolved_resp.status_code == 200
            r_data = resolved_resp.json()
            assert r_data["new_status"] == "Resolved"
            assert r_data["resolved_at"] is not None
            assert r_data["citizen_points_awarded"] == 25
            assert r_data["resolution_photo"]["media_type"] == "resolution_photo"
            assert r_data["resolution_photo"]["privacy_blurred"] is True
            assert child_id in r_data["synced_cluster_ids"]

            # Citizen can see the resolution_photo in complaint detail & child ID is retained and Resolved
            lead_detail = await client.get(f"/api/v1/complaints/{lead_id}", headers=citizen_headers)
            assert lead_detail.status_code == 200
            lead_c = lead_detail.json()["complaint"]
            assert lead_c["status"] == "Resolved"
            assert any(m["media_type"] == "resolution_photo" for m in lead_c["media"])

            child_detail = await client.get(f"/api/v1/complaints/{child_id}", headers=citizen_headers)
            assert child_detail.status_code == 200
            assert child_detail.json()["complaint"]["status"] == "Resolved"

            # Reopen and re-resolve without duplicating citizen resolution points
            reopen_resp = await client.patch(
                f"/api/v1/authority/complaints/{lead_id}/status",
                json={"new_status": "Reopened", "note": "Minor seepage reported"},
                headers=officer_headers,
            )
            assert reopen_resp.status_code == 200
            assert reopen_resp.json()["new_status"] == "Reopened"
            assert reopen_resp.json()["resolved_at"] is None

            reresolve_resp = await client.patch(
                f"/api/v1/authority/complaints/{lead_id}/status",
                json={"new_status": "Resolved", "note": "Second seal verified"},
                headers=officer_headers,
            )
            assert reresolve_resp.status_code == 200
            assert reresolve_resp.json()["citizen_points_awarded"] == 0

    asyncio.run(_run())
