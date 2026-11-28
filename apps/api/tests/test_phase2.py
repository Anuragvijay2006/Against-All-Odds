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


def test_five_second_scanner_analysis_and_fallback():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            auth = await _login(client, "citizen@cvi.in", "citizen123")
            headers = {"Authorization": f"Bearer {auth['access_token']}"}

            # Valid 3-frame scan with infrastructure_damage hint triggers urgent safety alert
            scan_resp = await client.post(
                "/api/v1/scanner/analyze",
                json={
                    "frames": [
                        "data:image/jpeg;base64,FRAME_ONE_VALID_PAYLOAD",
                        "data:image/jpeg;base64,FRAME_TWO_VALID_PAYLOAD",
                        "data:image/jpeg;base64,FRAME_THREE_VALID_PAYLOAD",
                    ],
                    "hint_category": "infrastructure_damage",
                    "language_code": "hi",
                    "scan_duration_ms": 5000,
                },
                headers=headers,
            )
            assert scan_resp.status_code == 200
            data = scan_resp.json()
            assert data["detected_category"] == "infrastructure_damage"
            assert data["frames_analyzed"] == 3
            assert data["confidence"] >= 0.85
            assert data["safety_alert"]["is_urgent"] is True
            assert "अत्यावश्यक सुरक्षा चेतावनी" in data["safety_alert"]["prefix"]
            assert data["fallback_recommended"] is False

            # Empty scan recommends scanner fallback
            empty_scan = await client.post(
                "/api/v1/scanner/analyze",
                json={"frames": [], "language_code": "en"},
                headers=headers,
            )
            assert empty_scan.status_code == 200
            assert empty_scan.json()["fallback_recommended"] is True
            assert empty_scan.json()["fallback_prompt"] is not None

    asyncio.run(_run())


def test_four_step_voice_flow_tts_complaint_only_and_receipt():
    _setup_seed()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            auth = await _login(client, "citizen@cvi.in", "citizen123")
            headers = {"Authorization": f"Bearer {auth['access_token']}"}

            # Step 2-3: Transcribe with noisy ASR typo + urgent keyword
            trans_resp = await client.post(
                "/api/v1/voice/transcribe",
                json={
                    "raw_transcript": "संगानेरी गेट के पास नालि जाम है और मैनहोल टूटने का खतरा है",
                    "language_code": "hi",
                    "landmarks_text": "Sanganeri Gate",
                    "noise_level_db": 78.0,
                },
                headers=headers,
            )
            assert trans_resp.status_code == 200
            t_data = trans_resp.json()
            assert t_data["noise_detected"] is True
            assert t_data["noise_fallback_prompt"] is not None
            assert "सांगानेरी" in t_data["corrected_transcript"]
            assert "नाली" in t_data["corrected_transcript"]
            assert t_data["safety_alert"]["is_urgent"] is True
            assert t_data["tts_complaint_only_text"] == t_data["regional_complaint_text"]
            assert "मैंने समझा" in t_data["confirm_prompt"]

            # Step 3: Strict complaint-only TTS payload
            tts_resp = await client.post(
                "/api/v1/voice/tts-preview",
                json={
                    "complaint_text": t_data["tts_complaint_only_text"],
                    "language_code": "hi",
                },
                headers=headers,
            )
            assert tts_resp.status_code == 200
            tts_data = tts_resp.json()
            assert tts_data["tts_mode"] == "complaint_only"
            assert tts_data["speech_locale"] == "hi-IN"
            assert tts_data["complaint_only_text"] == t_data["tts_complaint_only_text"]

            # Step 4: Submit and verify receipt + reward increment + complaint persistence
            submit_resp = await client.post(
                "/api/v1/voice/submit",
                json={
                    "ward_id": "WARD-JPR-14",
                    "category": t_data["detected_category"],
                    "severity": t_data["severity"],
                    "lat": 26.9205,
                    "lng": 75.8262,
                    "location_source": "gps",
                    "scanner_mode": "five_second_scan",
                    "landmarks_text": "Sanganeri Gate",
                    "language_code": "hi",
                    "raw_transcript": t_data["raw_transcript"],
                    "corrected_transcript": t_data["corrected_transcript"],
                    "regional_complaint_text": t_data["regional_complaint_text"],
                    "frames": ["data:image/jpeg;base64,FRAME_ONE_VALID_PAYLOAD"],
                },
                headers=headers,
            )
            assert submit_resp.status_code == 201
            s_data = submit_resp.json()
            receipt = s_data["receipt"]
            assert receipt["receipt_number"].startswith("RCPT-CVI-")
            assert receipt["complaint_id"] == s_data["complaint"]["id"]
            assert receipt["points_awarded"] == 20
            assert receipt["safety_alert"]["is_urgent"] is True
            assert receipt["tts_complaint_only_text"] == t_data["regional_complaint_text"]

    asyncio.run(_run())
