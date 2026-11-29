import math
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.data.i18n import TRANSLATIONS
from app.db.models import (
    Complaint,
    ComplaintHistory,
    ComplaintMedia,
    User,
    Ward,
)
from app.db.session import get_db
from app.services.authenticity_triage import process_submission_triage
from app.services.rewards import award_citizen_points

router = APIRouter(prefix="/api/v1", tags=["citizen-offline"])

ALLOWED_CATEGORIES = {
    "damaged_road",
    "drainage",
    "garbage",
    "water_leak",
    "broken_streetlight",
    "infrastructure_damage",
}

ALLOWED_SEVERITIES = {"low", "moderate", "high", "critical"}
ALLOWED_LOCATION_SOURCES = {"gps", "manual_pin", "ward_centroid", "gps_fallback"}
ALLOWED_SCANNER_MODES = {
    "five_second_scan",
    "camera_scan",
    "photo_upload",
    "manual_category",
    "scanner_fallback",
}

DEPARTMENT_BY_CATEGORY = {
    "damaged_road": "Roads & Drainage",
    "infrastructure_damage": "Roads & Drainage",
    "drainage": "Sanitation & Drainage",
    "garbage": "Sanitation & Drainage",
    "water_leak": "PHED Water Supply",
    "broken_streetlight": "Electrical Maintenance",
}

BASE_PRIORITY_BY_SEVERITY = {
    "low": 38,
    "moderate": 62,
    "high": 82,
    "critical": 94,
}

CATEGORY_SAFETY_PRECAUTIONS = {
    "damaged_road": [
        "Avoid driving or walking through standing water over damaged pavement.",
        "Use side lanes and maintain safe braking distance after dark.",
    ],
    "drainage": [
        "Keep children and pets away from overflowing drain water.",
        "Do not step near uncovered or weakened drain grates.",
    ],
    "garbage": [
        "Avoid direct contact with accumulated waste and stagnant moisture.",
        "Watch out for stray animals near the waste pile.",
    ],
    "water_leak": [
        "Watch for slippery wet surfaces and localized road pooling.",
        "Avoid electrical poles or junction boxes near the leak.",
    ],
    "broken_streetlight": [
        "Do not touch exposed wiring or open pole junction panels.",
        "Use reflective visibility or a phone light when crossing after dusk.",
    ],
    "infrastructure_damage": [
        "URGENT: Stay at least 2 meters away from damaged slabs, manholes, or structures.",
        "Alert nearby pedestrians if safe to do so.",
    ],
}

CATEGORY_ENGLISH_SUMMARIES = {
    "damaged_road": "Road damage / pothole reported by citizen",
    "drainage": "Blocked or overflowing drainage reported by citizen",
    "garbage": "Uncollected garbage accumulation reported by citizen",
    "water_leak": "Water pipeline leak reported by citizen",
    "broken_streetlight": "Non-functional streetlight reported by citizen",
    "infrastructure_damage": "Public infrastructure hazard reported by citizen",
}


class ComplaintDraftInput(BaseModel):
    client_draft_id: str | None = Field(default=None, max_length=128)
    ward_id: str | None = Field(default=None, max_length=32)
    category: str = Field(default="damaged_road", max_length=48)
    severity: str = Field(default="moderate", max_length=24)
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    location_source: str = Field(default="gps", max_length=32)
    scanner_mode: str = Field(default="camera_scan", max_length=32)
    landmarks_text: str | None = Field(default=None, max_length=240)
    language_code: str = Field(default="hi", max_length=16)
    regional_complaint_text: str = Field(min_length=4, max_length=2000)
    raw_transcript: str | None = Field(default=None, max_length=2000)
    corrected_transcript: str | None = Field(default=None, max_length=2000)
    damage_origin_hypothesis: str | None = Field(default=None, max_length=500)
    media_data_url: str | None = Field(default=None, max_length=2_000_000)
    created_offline_at: str | None = Field(default=None, max_length=64)


class OfflineSyncRequest(BaseModel):
    drafts: list[ComplaintDraftInput] = Field(min_length=1, max_length=25)


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _fuzz_coordinate(lat: float, lng: float) -> tuple[float, float]:
    # Deterministic ~100m grid fuzzing for public/other-citizen privacy
    return round(lat + 0.0006, 3), round(lng + 0.0007, 3)


def _resolve_ward(
    db: Session,
    ward_id: str | None,
    lat: float | None,
    lng: float | None,
    fallback_ward_id: str | None,
) -> Ward:
    if ward_id:
        ward = db.get(Ward, ward_id)
        if ward is not None:
            return ward

    wards = db.scalars(select(Ward).order_by(Ward.id)).all()
    if not wards:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="No seeded wards available.",
        )

    if lat is not None and lng is not None:
        return min(wards, key=lambda w: _haversine_km(lat, lng, w.center_lat, w.center_lng))

    if fallback_ward_id:
        user_ward = db.get(Ward, fallback_ward_id)
        if user_ward is not None:
            return user_ward

    return wards[0]


def _generate_complaint_id(db: Session) -> str:
    year = datetime.now(timezone.utc).year
    while True:
        suffix = uuid.uuid4().hex[:6].upper()
        candidate = f"CVI-{year}-{suffix}"
        if db.get(Complaint, candidate) is None:
            return candidate


def _build_english_translation(
    category: str,
    language_code: str,
    regional_text: str,
    landmarks_text: str | None,
) -> str:
    if language_code == "en":
        return regional_text.strip()
    summary = CATEGORY_ENGLISH_SUMMARIES.get(category, "Civic issue reported by citizen")
    landmark_part = f" near {landmarks_text.strip()}" if landmarks_text and landmarks_text.strip() else ""
    return f"{summary}{landmark_part} ({language_code}): {regional_text.strip()}"


def _serialize_complaint(
    complaint: Complaint,
    current_user: User,
    history: list[ComplaintHistory] | None = None,
    media_rows: list[ComplaintMedia] | None = None,
) -> dict:
    is_authority = current_user.role in {"authority", "admin"}
    is_owner = complaint.citizen_id == current_user.id

    payload: dict = {
        "id": complaint.id,
        "client_draft_id": complaint.client_draft_id if is_owner else None,
        "ward_id": complaint.ward_id,
        "parent_cluster_id": complaint.parent_cluster_id,
        "category": complaint.category,
        "severity": complaint.severity,
        "status": complaint.status,
        "landmarks_text": complaint.landmarks_text,
        "language_code": complaint.language_code,
        "regional_complaint_text": complaint.regional_complaint_text,
        "safety_precautions": complaint.safety_precautions,
        "location_source": complaint.location_source,
        "scanner_mode": complaint.scanner_mode,
        "is_own_complaint": is_owner,
        "created_at": complaint.created_at.isoformat(),
        "updated_at": complaint.updated_at.isoformat(),
    }

    if is_authority:
        payload.update(
            {
                "lat": complaint.exact_lat,
                "lng": complaint.exact_lng,
                "priority_score": complaint.priority_score,
                "raw_transcript": complaint.raw_transcript,
                "corrected_transcript": complaint.corrected_transcript,
                "english_translation": complaint.english_translation,
                "authenticity_score": complaint.authenticity_score,
                "authenticity_flags": complaint.authenticity_flags,
                "damage_origin_hypothesis": complaint.damage_origin_hypothesis,
                "assigned_department": complaint.assigned_department,
            }
        )
    else:
        payload.update(
            {
                "lat": complaint.exact_lat if is_owner else complaint.approx_lat,
                "lng": complaint.exact_lng if is_owner else complaint.approx_lng,
                "location_precision": "exact" if is_owner else "approximate",
                "assigned_department": complaint.assigned_department,
            }
        )

    if history is not None:
        payload["history"] = [
            {
                "id": h.id,
                "old_status": h.old_status,
                "new_status": h.new_status,
                "note": h.note,
                "created_at": h.created_at.isoformat(),
            }
            for h in history
        ]

    if media_rows is not None:
        payload["media_count"] = len(media_rows)
        if is_authority or is_owner:
            payload["media"] = [
                {
                    "id": m.id,
                    "media_type": m.media_type,
                    "url": m.blurred_url or m.raw_url,
                    "privacy_blurred": bool(m.blurred_url),
                    "phash": m.phash,
                    "created_at": m.created_at.isoformat(),
                }
                for m in media_rows
            ]

    return payload


def _persist_draft(
    db: Session,
    current_user: User,
    draft: ComplaintDraftInput,
) -> tuple[Complaint, bool]:
    if draft.client_draft_id:
        existing = db.scalar(
            select(Complaint).where(
                Complaint.citizen_id == current_user.id,
                Complaint.client_draft_id == draft.client_draft_id,
            )
        )
        if existing is not None:
            return existing, True

    category = draft.category if draft.category in ALLOWED_CATEGORIES else "infrastructure_damage"
    severity = draft.severity if draft.severity in ALLOWED_SEVERITIES else "moderate"
    location_source = (
        draft.location_source if draft.location_source in ALLOWED_LOCATION_SOURCES else "gps_fallback"
    )
    scanner_mode = (
        draft.scanner_mode if draft.scanner_mode in ALLOWED_SCANNER_MODES else "scanner_fallback"
    )
    lang_code = draft.language_code if draft.language_code in TRANSLATIONS else current_user.preferred_language

    ward = _resolve_ward(db, draft.ward_id, draft.lat, draft.lng, current_user.ward_id)

    if draft.lat is not None and draft.lng is not None:
        exact_lat, exact_lng = draft.lat, draft.lng
    else:
        exact_lat, exact_lng = ward.center_lat, ward.center_lng
        location_source = "ward_centroid"

    approx_lat, approx_lng = _fuzz_coordinate(exact_lat, exact_lng)
    complaint_id = _generate_complaint_id(db)

    precautions = list(CATEGORY_SAFETY_PRECAUTIONS.get(category, []))
    if severity in {"high", "critical"} and precautions and not precautions[0].startswith("URGENT"):
        precautions[0] = f"URGENT: {precautions[0]}"

    regional_text = draft.regional_complaint_text.strip()
    english_text = _build_english_translation(category, lang_code, regional_text, draft.landmarks_text)

    complaint = Complaint(
        id=complaint_id,
        citizen_id=current_user.id,
        client_draft_id=draft.client_draft_id,
        ward_id=ward.id,
        category=category,
        severity=severity,
        status="Submitted",
        priority_score=BASE_PRIORITY_BY_SEVERITY.get(severity, 60),
        exact_lat=exact_lat,
        exact_lng=exact_lng,
        approx_lat=approx_lat,
        approx_lng=approx_lng,
        location_source=location_source,
        scanner_mode=scanner_mode,
        landmarks_text=draft.landmarks_text.strip() if draft.landmarks_text else ward.name,
        language_code=lang_code,
        raw_transcript=draft.raw_transcript.strip() if draft.raw_transcript else regional_text,
        corrected_transcript=draft.corrected_transcript.strip() if draft.corrected_transcript else regional_text,
        regional_complaint_text=regional_text,
        english_translation=english_text,
        authenticity_score=0.92 if draft.media_data_url else 0.85,
        authenticity_flags=[] if draft.media_data_url else ["manual_fallback_no_photo"],
        damage_origin_hypothesis=draft.damage_origin_hypothesis or "Pending Phase 3 AI origin triage.",
        safety_precautions=precautions,
        assigned_department=DEPARTMENT_BY_CATEGORY.get(category, "General Civic Maintenance"),
    )
    db.add(complaint)
    db.flush()

    sync_note = (
        f"Synced from offline draft ({scanner_mode}, {location_source})"
        if draft.client_draft_id
        else f"Submitted via citizen shell ({scanner_mode}, {location_source})"
    )
    db.add(
        ComplaintHistory(
            complaint_id=complaint.id,
            old_status=None,
            new_status="Submitted",
            actor_id=current_user.id,
            note=sync_note,
        )
    )

    process_submission_triage(
        db,
        complaint=complaint,
        ward=ward,
        media_urls=[draft.media_data_url] if draft.media_data_url else [],
        actor_id=current_user.id,
    )

    if current_user.role == "citizen":
        award_citizen_points(
            db=db,
            user=current_user,
            complaint_id=complaint.id,
            points_delta=15,
            reason="Citizen report submitted via mobile shell",
        )

    return complaint, False


@router.get("/wards/nearest")
def get_nearest_ward(
    lat: float = Query(ge=-90.0, le=90.0),
    lng: float = Query(ge=-180.0, le=180.0),
    db: Session = Depends(get_db),
) -> dict:
    wards = db.scalars(select(Ward).order_by(Ward.id)).all()
    if not wards:
        raise HTTPException(status_code=404, detail="No wards configured.")

    ranked = sorted(
        (
            {
                "id": w.id,
                "name": w.name,
                "city": w.city,
                "state": w.state,
                "center_lat": w.center_lat,
                "center_lng": w.center_lng,
                "distance_km": round(_haversine_km(lat, lng, w.center_lat, w.center_lng), 2),
            }
            for w in wards
        ),
        key=lambda item: item["distance_km"],
    )
    return {"nearest_ward": ranked[0], "alternatives": ranked[1:]}


@router.post("/complaints", status_code=status.HTTP_201_CREATED)
def submit_complaint(
    payload: ComplaintDraftInput,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    complaint, deduplicated = _persist_draft(db, current_user, payload)
    db.commit()
    db.refresh(complaint)
    return {
        "deduplicated": deduplicated,
        "complaint": _serialize_complaint(complaint, current_user),
    }


@router.post("/complaints/sync")
def sync_offline_drafts(
    payload: OfflineSyncRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    results = []
    created_count = 0
    deduplicated_count = 0

    for draft in payload.drafts:
        complaint, deduplicated = _persist_draft(db, current_user, draft)
        if deduplicated:
            deduplicated_count += 1
        else:
            created_count += 1
        results.append(
            {
                "client_draft_id": draft.client_draft_id,
                "complaint_id": complaint.id,
                "status": complaint.status,
                "sync_status": "duplicate_skipped" if deduplicated else "synced",
                "ward_id": complaint.ward_id,
                "assigned_department": complaint.assigned_department,
                "created_at": complaint.created_at.isoformat(),
            }
        )

    db.commit()
    db.refresh(current_user)
    return {
        "synced_count": created_count,
        "deduplicated_count": deduplicated_count,
        "total_processed": len(results),
        "reward_points": current_user.reward_points,
        "results": results,
    }


@router.get("/complaints/{complaint_id}")
def get_complaint_detail(
    complaint_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    complaint = db.get(Complaint, complaint_id)
    if complaint is None:
        raise HTTPException(status_code=404, detail="Complaint not found.")

    history = db.scalars(
        select(ComplaintHistory)
        .where(ComplaintHistory.complaint_id == complaint.id)
        .order_by(ComplaintHistory.created_at.asc())
    ).all()
    media_rows = db.scalars(
        select(ComplaintMedia)
        .where(ComplaintMedia.complaint_id == complaint.id)
        .order_by(ComplaintMedia.created_at.asc())
    ).all()
    return {"complaint": _serialize_complaint(complaint, current_user, history=history, media_rows=media_rows)}
