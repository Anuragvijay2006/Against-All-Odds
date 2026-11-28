import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.data.i18n import TRANSLATIONS
from app.db.models import (
    Complaint,
    ComplaintHistory,
    ComplaintMedia,
    RewardLedger,
    User,
)
from app.db.session import get_db
from app.routers.citizen import (
    ALLOWED_CATEGORIES,
    ALLOWED_LOCATION_SOURCES,
    ALLOWED_SEVERITIES,
    BASE_PRIORITY_BY_SEVERITY,
    DEPARTMENT_BY_CATEGORY,
    _fuzz_coordinate,
    _generate_complaint_id,
    _resolve_ward,
    _serialize_complaint,
)
from app.services.voice_scanner import (
    SLA_HOURS_BY_SEVERITY,
    analyze_scanner_frames,
    build_safety_alert,
    compose_voice_complaint,
    get_speech_locale,
)

router = APIRouter(prefix="/api/v1", tags=["voice-scanner"])


class ScannerAnalyzeRequest(BaseModel):
    frames: list[str] = Field(default_factory=list, max_length=6)
    hint_category: str | None = Field(default=None, max_length=48)
    language_code: str = Field(default="hi", max_length=16)
    scan_duration_ms: int = Field(default=5000, ge=0, le=30000)


class VoiceTranscribeRequest(BaseModel):
    raw_transcript: str | None = Field(default=None, max_length=2000)
    audio_base64: str | None = Field(default=None, max_length=2_000_000)
    language_code: str = Field(default="hi", max_length=16)
    scanner_category: str | None = Field(default=None, max_length=48)
    scanner_severity: str | None = Field(default=None, max_length=24)
    landmarks_text: str | None = Field(default=None, max_length=240)
    noise_level_db: float | None = Field(default=None, ge=0.0, le=150.0)


class VoiceTtsRequest(BaseModel):
    complaint_text: str = Field(min_length=2, max_length=2000)
    language_code: str = Field(default="hi", max_length=16)


class VoiceSubmitRequest(BaseModel):
    client_draft_id: str | None = Field(default=None, max_length=128)
    ward_id: str | None = Field(default=None, max_length=32)
    category: str = Field(default="damaged_road", max_length=48)
    severity: str = Field(default="moderate", max_length=24)
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    location_source: str = Field(default="gps", max_length=32)
    scanner_mode: str = Field(default="five_second_scan", max_length=32)
    landmarks_text: str | None = Field(default=None, max_length=240)
    language_code: str = Field(default="hi", max_length=16)
    raw_transcript: str | None = Field(default=None, max_length=2000)
    corrected_transcript: str | None = Field(default=None, max_length=2000)
    regional_complaint_text: str = Field(min_length=4, max_length=2000)
    damage_origin_hypothesis: str | None = Field(default=None, max_length=500)
    frames: list[str] = Field(default_factory=list, max_length=5)
    raw_audio_ref: str | None = Field(default=None, max_length=256)


@router.post("/scanner/analyze")
def analyze_problem_scan(
    payload: ScannerAnalyzeRequest,
    _current_user: User = Depends(get_current_user),
) -> dict:
    """5-second Problem Scanner analysis with urgent safety alert generation."""
    return analyze_scanner_frames(
        frames=payload.frames,
        hint_category=payload.hint_category,
        language_code=payload.language_code,
        scan_duration_ms=payload.scan_duration_ms,
    )


@router.post("/voice/transcribe")
def transcribe_and_interpret(
    payload: VoiceTranscribeRequest,
    _current_user: User = Depends(get_current_user),
) -> dict:
    """Step 2-3 Voice Flow: ASR + noise correction + confirmation prompt + TTS complaint-only text."""
    return compose_voice_complaint(
        raw_transcript=payload.raw_transcript,
        audio_base64=payload.audio_base64,
        language_code=payload.language_code,
        scanner_category=payload.scanner_category,
        scanner_severity=payload.scanner_severity,
        landmarks_text=payload.landmarks_text,
        noise_level_db=payload.noise_level_db,
    )


@router.post("/voice/tts-preview")
def generate_complaint_only_tts(
    payload: VoiceTtsRequest,
    _current_user: User = Depends(get_current_user),
) -> dict:
    """Return strict complaint-only TTS payload (stripped of system metadata/routing jargon)."""
    lang = payload.language_code if payload.language_code in TRANSLATIONS else "hi"
    clean_text = " ".join(payload.complaint_text.split()).strip()
    return {
        "language_code": lang,
        "speech_locale": get_speech_locale(lang),
        "complaint_only_text": clean_text,
        "tts_mode": "complaint_only",
        "audio_provider": "browser_speech_synthesis",
    }


@router.post("/voice/submit", status_code=status.HTTP_201_CREATED)
def submit_voice_flow_complaint(
    payload: VoiceSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Step 4 Voice Flow: Submit verified complaint and issue official receipt + safety alert."""
    lang = payload.language_code if payload.language_code in TRANSLATIONS else current_user.preferred_language
    category = payload.category if payload.category in ALLOWED_CATEGORIES else "infrastructure_damage"
    severity = payload.severity if payload.severity in ALLOWED_SEVERITIES else "moderate"
    location_source = (
        payload.location_source if payload.location_source in ALLOWED_LOCATION_SOURCES else "gps_fallback"
    )

    ward = _resolve_ward(db, payload.ward_id, payload.lat, payload.lng, current_user.ward_id)
    if payload.lat is not None and payload.lng is not None:
        exact_lat, exact_lng = payload.lat, payload.lng
    else:
        exact_lat, exact_lng = ward.center_lat, ward.center_lng
        location_source = "ward_centroid"

    approx_lat, approx_lng = _fuzz_coordinate(exact_lat, exact_lng)
    complaint_id = _generate_complaint_id(db)

    composed = compose_voice_complaint(
        raw_transcript=payload.corrected_transcript or payload.regional_complaint_text,
        audio_base64=None,
        language_code=lang,
        scanner_category=category,
        scanner_severity=severity,
        landmarks_text=payload.landmarks_text,
    )
    safety = build_safety_alert(category, severity, lang)

    complaint = Complaint(
        id=complaint_id,
        citizen_id=current_user.id,
        client_draft_id=payload.client_draft_id,
        ward_id=ward.id,
        category=category,
        severity=severity,
        status="Submitted",
        priority_score=BASE_PRIORITY_BY_SEVERITY.get(severity, 62),
        exact_lat=exact_lat,
        exact_lng=exact_lng,
        approx_lat=approx_lat,
        approx_lng=approx_lng,
        location_source=location_source,
        scanner_mode=payload.scanner_mode[:32],
        landmarks_text=payload.landmarks_text.strip() if payload.landmarks_text else ward.name,
        language_code=lang,
        raw_transcript=(payload.raw_transcript or payload.regional_complaint_text).strip(),
        corrected_transcript=(payload.corrected_transcript or payload.regional_complaint_text).strip(),
        regional_complaint_text=payload.regional_complaint_text.strip(),
        english_translation=composed["english_translation"],
        authenticity_score=0.95 if payload.frames else 0.88,
        authenticity_flags=[] if payload.frames else ["voice_flow_no_scan_frame"],
        damage_origin_hypothesis=payload.damage_origin_hypothesis or composed["damage_origin_hypothesis"],
        safety_precautions=safety.precautions,
        assigned_department=DEPARTMENT_BY_CATEGORY.get(category, "General Civic Maintenance"),
    )
    db.add(complaint)
    db.flush()

    for frame in payload.frames[:3]:
        if frame and len(frame.strip()) >= 24:
            db.add(
                ComplaintMedia(
                    complaint_id=complaint.id,
                    media_type="scan_photo",
                    raw_url=frame,
                )
            )

    if payload.raw_audio_ref:
        db.add(
            ComplaintMedia(
                complaint_id=complaint.id,
                media_type="raw_audio",
                raw_url=payload.raw_audio_ref,
            )
        )

    db.add(
        ComplaintHistory(
            complaint_id=complaint.id,
            old_status=None,
            new_status="Submitted",
            actor_id=current_user.id,
            note=f"Submitted via 4-step Voice Flow + Scanner ({payload.scanner_mode}, {location_source})",
        )
    )

    points_awarded = 0
    if current_user.role == "citizen":
        points_awarded = 20 if payload.frames else 15
        current_user.reward_points += points_awarded
        db.add(current_user)
        db.add(
            RewardLedger(
                citizen_id=current_user.id,
                complaint_id=complaint.id,
                points_delta=points_awarded,
                reason="Verified 4-step Voice + Scanner complaint submitted",
                milestone_unlocked=None,
            )
        )

    db.commit()
    db.refresh(complaint)
    db.refresh(current_user)

    receipt_number = f"RCPT-{complaint.id}-{uuid.uuid4().hex[:4].upper()}"
    return {
        "receipt": {
            "receipt_number": receipt_number,
            "complaint_id": complaint.id,
            "submitted_at": complaint.created_at.isoformat(),
            "ward_id": ward.id,
            "ward_name": ward.name,
            "category": complaint.category,
            "severity": complaint.severity,
            "status": complaint.status,
            "priority_score": complaint.priority_score,
            "assigned_department": complaint.assigned_department,
            "estimated_sla_hours": SLA_HOURS_BY_SEVERITY.get(severity, 48),
            "tts_complaint_only_text": complaint.regional_complaint_text,
            "speech_locale": get_speech_locale(lang),
            "points_awarded": points_awarded,
            "total_reward_points": current_user.reward_points,
            "safety_alert": {
                "is_urgent": safety.is_urgent,
                "prefix": safety.prefix,
                "precautions": safety.precautions,
            },
        },
        "complaint": _serialize_complaint(complaint, current_user),
    }
