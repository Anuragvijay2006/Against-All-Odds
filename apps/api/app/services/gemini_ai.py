"""Live Gemini Vision & Multilingual AI service for CVI.

Uses Google Gemini REST API (generativelanguage.googleapis.com) via httpx when
USE_MOCK_AI=false and GEMINI_API_KEY is configured. Automatically falls back cleanly
when running offline, under pytest, or when synthetic stub media is passed.
"""

from __future__ import annotations

import base64
import json
import os
import re
from typing import Any

import httpx

from app.core.config import get_settings

GEMINI_ENDPOINT_TEMPLATE = (
    "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
)

ALLOWED_CATEGORIES = (
    "damaged_road",
    "drainage",
    "garbage",
    "water_leak",
    "broken_streetlight",
    "infrastructure_damage",
)
ALLOWED_SEVERITIES = ("low", "moderate", "high", "critical")

LANGUAGE_NAMES = {
    "en": "English",
    "hi": "Hindi (Devanagari)",
    "raj": "Rajasthani (Marwari/Mewari)",
    "hinglish": "Hinglish (Roman Hindi + English)",
    "mr": "Marathi (Devanagari)",
    "ta": "Tamil",
}


def is_live_gemini_enabled() -> bool:
    if os.getenv("PYTEST_CURRENT_TEST"):
        return False
    settings = get_settings()
    return (not settings.use_mock_ai) and bool(settings.gemini_api_key.strip())


def _parse_data_image_url(data_url: str) -> tuple[str, str] | None:
    """Validate and extract (mime_type, base64_data) for real binary raster images."""
    if not data_url or not data_url.startswith("data:image/"):
        return None
    if "," not in data_url:
        return None
    header, b64_payload = data_url.split(",", 1)
    match = re.match(r"^data:(image/(?:jpeg|jpg|png|webp|gif));base64$", header.strip(), re.I)
    if not match:
        return None
    mime_type = match.group(1).lower().replace("image/jpg", "image/jpeg")
    try:
        raw = base64.b64decode(b64_payload.strip(), validate=True)
    except Exception:
        return None
    # Skip tiny ASCII stub frames used in synthetic tests
    if len(raw) < 100 or not raw.startswith((b"\xff\xd8\xff", b"\x89PNG", b"GIF8", b"RIFF")):
        return None
    return mime_type, b64_payload.strip()


def _extract_json_block(text: str) -> dict[str, Any] | None:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        m = re.search(r"\{[\s\S]*\}", cleaned)
        if not m:
            return None
        try:
            parsed = json.loads(m.group(0))
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            return None


def _call_gemini(parts: list[dict[str, Any]], *, json_mode: bool = True, timeout_s: float = 22.0) -> dict[str, Any] | str | None:
    if not is_live_gemini_enabled():
        return None
    settings = get_settings()
    api_key = settings.gemini_api_key.strip()
    model_chain = [
        settings.gemini_model.strip() or "gemini-3.1-flash-lite-preview",
        "gemini-flash-lite-latest",
        "gemini-3.1-flash-lite-preview",
    ]
    # Deduplicate while preserving order
    seen: set[str] = set()
    models = [m for m in model_chain if not (m in seen or seen.add(m))]

    gen_config: dict[str, Any] = {"temperature": 0.2}
    if json_mode:
        gen_config["responseMimeType"] = "application/json"

    payload = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": gen_config,
    }

    for model in models:
        url = f"{GEMINI_ENDPOINT_TEMPLATE.format(model=model)}?key={api_key}"
        try:
            resp = httpx.post(url, json=payload, timeout=timeout_s)
            if resp.status_code != 200:
                continue
            data = resp.json()
            candidates = data.get("candidates") or []
            if not candidates:
                continue
            text_parts = candidates[0].get("content", {}).get("parts") or []
            raw_text = "".join(p.get("text", "") for p in text_parts).strip()
            if not raw_text:
                continue
            if json_mode:
                parsed = _extract_json_block(raw_text)
                if parsed is not None:
                    return parsed
            else:
                return raw_text
        except Exception:
            continue
    return None


def gemini_analyze_scanner_frames(
    frames: list[str],
    language_code: str,
    hint_category: str | None = None,
) -> dict[str, Any] | None:
    """Analyze real camera/uploaded frames with Gemini Vision."""
    if not is_live_gemini_enabled():
        return None
    parts: list[dict[str, Any]] = []
    image_count = 0
    for f in frames[:3]:
        parsed = _parse_data_image_url(f)
        if parsed:
            mime, b64 = parsed
            parts.append({"inlineData": {"mimeType": mime, "data": b64}})
            image_count += 1
    if image_count == 0:
        return None

    lang_name = LANGUAGE_NAMES.get(language_code, "English")
    hint_line = f"User hint category (verify against image, override if clearly wrong): {hint_category}." if hint_category else ""
    prompt = (
        "You are Civic Voice Intelligence's urban infrastructure vision inspector in Jaipur, India. "
        f"Inspect the attached photo(s). {hint_line}\n"
        f"Return strict JSON with keys:\n"
        f"- detected_category: one of {list(ALLOWED_CATEGORIES)}\n"
        f"- severity: one of {list(ALLOWED_SEVERITIES)}\n"
        f"- confidence: float 0.0 to 1.0\n"
        f"- is_civic_issue: boolean (false if photo is unrelated like an indoor wall, selfie, blank screen, etc.)\n"
        f"- detected_state: concise 3-8 word condition phrase in {lang_name}\n"
        f"- damage_origin_hypothesis: 1-sentence engineering cause in English\n"
        f"- visual_summary: 1-sentence description in English of what is visible in the photo\n"
        f"- safety_precautions: array of 2 concise safety tips in English"
    )
    parts.insert(0, {"text": prompt})
    result = _call_gemini(parts, json_mode=True)
    if not isinstance(result, dict):
        return None

    cat = result.get("detected_category")
    sev = result.get("severity")
    if cat not in ALLOWED_CATEGORIES:
        return None
    if sev not in ALLOWED_SEVERITIES:
        sev = "moderate"
    return {
        "detected_category": cat,
        "severity": sev,
        "confidence": round(max(0.15, min(0.99, float(result.get("confidence", 0.86)))), 2),
        "is_civic_issue": bool(result.get("is_civic_issue", True)),
        "detected_state": str(result.get("detected_state") or "visually detected").strip(),
        "damage_origin_hypothesis": str(result.get("damage_origin_hypothesis") or "").strip() or None,
        "visual_summary": str(result.get("visual_summary") or "").strip(),
        "safety_precautions": [str(x) for x in (result.get("safety_precautions") or [])[:3] if str(x).strip()],
        "ai_provider": "gemini_vision",
    }


def gemini_verify_complaint_photo(
    image_data_url: str,
    *,
    category: str,
    regional_text: str,
    english_translation: str,
) -> dict[str, Any] | None:
    """Verify whether a citizen's uploaded photo actually matches the complained civic issue."""
    if not is_live_gemini_enabled():
        return None
    parsed = _parse_data_image_url(image_data_url)
    if not parsed:
        return None
    mime, b64 = parsed
    prompt = (
        "You are an independent municipal civic audit verifier. Compare the attached citizen photo against the complaint claim.\n"
        f"Claimed category: {category}\n"
        f"Complaint text: {english_translation or regional_text}\n\n"
        "Return strict JSON with keys:\n"
        "- matches_complaint: boolean (true if the image genuinely shows the claimed civic issue or closely related urban damage; false if unrelated, indoor object, blank, or clearly different issue)\n"
        "- match_score: float 0.0 to 1.0\n"
        "- detected_category: one of ['damaged_road','drainage','garbage','water_leak','broken_streetlight','infrastructure_damage','unrelated']\n"
        "- visual_observation: 1 concise sentence describing what the photo actually shows\n"
        "- contains_faces_or_plates: boolean"
    )
    res = _call_gemini(
        [{"text": prompt}, {"inlineData": {"mimeType": mime, "data": b64}}],
        json_mode=True,
    )
    if not isinstance(res, dict):
        return None
    return {
        "matches_complaint": bool(res.get("matches_complaint", True)),
        "match_score": round(max(0.0, min(1.0, float(res.get("match_score", 0.85)))), 2),
        "detected_category": str(res.get("detected_category", category)),
        "visual_observation": str(res.get("visual_observation", "")).strip(),
        "contains_faces_or_plates": bool(res.get("contains_faces_or_plates", False)),
        "ai_provider": "gemini_vision",
    }


def gemini_verify_before_after_resolution(
    before_data_url: str | None,
    after_data_url: str,
    *,
    category: str,
    english_translation: str,
) -> dict[str, Any] | None:
    """Compare citizen Before scan_photo with authority After resolution_photo via Gemini Vision."""
    if not is_live_gemini_enabled():
        return None
    after_parsed = _parse_data_image_url(after_data_url)
    if not after_parsed:
        return None
    after_mime, after_b64 = after_parsed

    parts: list[dict[str, Any]] = []
    before_parsed = _parse_data_image_url(before_data_url) if before_data_url else None
    if before_parsed:
        b_mime, b_b64 = before_parsed
        prompt = (
            "You are a municipal QA auditor verifying repair completion. "
            "Image 1 is the BEFORE photo uploaded by the citizen. Image 2 is the AFTER resolution photo uploaded by the authority.\n"
            f"Original complaint ({category}): {english_translation}\n\n"
            "Return strict JSON with keys:\n"
            "- is_same_location_context: boolean (true if Image 2 plausibly depicts the same street/drain/pole/site type)\n"
            "- is_issue_resolved: boolean (true if Image 2 shows the issue cleaned/repaired/fixed; false if unfixed or totally unrelated photo)\n"
            "- match_score: float 0.0 to 1.0\n"
            "- verification_summary: 1-2 sentence audit summary comparing Before vs After photos"
        )
        parts = [
            {"text": prompt},
            {"inlineData": {"mimeType": b_mime, "data": b_b64}},
            {"inlineData": {"mimeType": after_mime, "data": after_b64}},
        ]
    else:
        prompt = (
            "You are a municipal QA auditor verifying a repair photo uploaded by the authority (no Before photo was attached).\n"
            f"Original complaint ({category}): {english_translation}\n\n"
            "Return strict JSON with keys:\n"
            "- is_same_location_context: boolean\n"
            "- is_issue_resolved: boolean (true if photo shows repaired road/clean street/working light/fixed infrastructure)\n"
            "- match_score: float 0.0 to 1.0\n"
            "- verification_summary: 1 concise sentence audit summary of the after-repair photo"
        )
        parts = [{"text": prompt}, {"inlineData": {"mimeType": after_mime, "data": after_b64}}]

    res = _call_gemini(parts, json_mode=True)
    if not isinstance(res, dict):
        return None
    return {
        "has_before_photo": before_parsed is not None,
        "is_same_location_context": bool(res.get("is_same_location_context", True)),
        "is_issue_resolved": bool(res.get("is_issue_resolved", True)),
        "match_score": round(max(0.0, min(1.0, float(res.get("match_score", 0.85)))), 2),
        "verification_summary": str(res.get("verification_summary", "")).strip(),
        "ai_provider": "gemini_vision",
    }


def gemini_compose_voice_and_translation(
    raw_transcript: str,
    *,
    language_code: str,
    scanner_category: str | None = None,
    landmarks_text: str | None = None,
) -> dict[str, Any] | None:
    """Clean ASR transcript, classify civic issue, compose formal complaint & English translation."""
    if not is_live_gemini_enabled() or not raw_transcript.strip():
        return None
    lang_name = LANGUAGE_NAMES.get(language_code, "Hindi")
    prompt = (
        "You are Civic Voice Intelligence's multilingual civic intake assistant.\n"
        f"User language: {lang_name} ({language_code}).\n"
        f"Raw speech transcript: {raw_transcript}\n"
        f"Scanner category hint: {scanner_category or 'none'}\n"
        f"Nearby landmark: {landmarks_text or 'none'}\n\n"
        "Return strict JSON with keys:\n"
        f"- corrected_transcript: cleaned speech text in {lang_name}\n"
        f"- regional_complaint_text: polite, formal 1-2 sentence civic complaint strictly in {lang_name} (no system jargon)\n"
        "- english_translation: accurate English translation of the complaint\n"
        f"- detected_category: one of {list(ALLOWED_CATEGORIES)}\n"
        f"- severity: one of {list(ALLOWED_SEVERITIES)}\n"
        "- damage_origin_hypothesis: 1-sentence engineering cause in English"
    )
    res = _call_gemini([{"text": prompt}], json_mode=True)
    if not isinstance(res, dict):
        return None
    cat = res.get("detected_category")
    sev = res.get("severity")
    if cat not in ALLOWED_CATEGORIES:
        cat = scanner_category if scanner_category in ALLOWED_CATEGORIES else "damaged_road"
    if sev not in ALLOWED_SEVERITIES:
        sev = "moderate"
    return {
        "corrected_transcript": str(res.get("corrected_transcript") or raw_transcript).strip(),
        "regional_complaint_text": str(res.get("regional_complaint_text") or raw_transcript).strip(),
        "english_translation": str(res.get("english_translation") or raw_transcript).strip(),
        "detected_category": cat,
        "severity": sev,
        "damage_origin_hypothesis": str(res.get("damage_origin_hypothesis") or "").strip() or None,
    }


def gemini_generate_feedback_call_script(
    *,
    complaint_id: str,
    category: str,
    landmarks_text: str | None,
    language_code: str,
    english_translation: str,
) -> str | None:
    """Generate a warm, natural localized verification call prompt using Gemini."""
    if not is_live_gemini_enabled():
        return None
    lang_name = LANGUAGE_NAMES.get(language_code, "Hindi")
    prompt = (
        f"Write a short, polite 2-sentence automated verification call script in {lang_name} "
        f"for Civic Voice Intelligence calling the citizen about complaint {complaint_id} "
        f"({category} near {landmarks_text or 'their street'}: '{english_translation}'). "
        "Tell them the municipal team marked it Resolved and ask them to press 1 or say Yes if fixed, "
        "or press 2 or say No to reopen the complaint. Return ONLY the spoken script text."
    )
    res = _call_gemini([{"text": prompt}], json_mode=False)
    if isinstance(res, str) and len(res.strip()) >= 20:
        return res.strip()
    return None
