from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import get_current_user, require_roles
from app.db.models import Complaint, ComplaintMedia, ResolutionFeedbackCall, User, Ward
from app.db.session import get_db
from app.services.authenticity_triage import (
    apply_privacy_blur,
    compute_rog_density,
    evaluate_authenticity,
    list_duplicate_clusters,
    merge_complaints_into_cluster,
    triage_existing_complaint,
    unmerge_complaint_from_cluster,
)
from app.services.authority_workflow import (
    attach_resolution_photo,
    build_authority_dashboard,
    transition_complaint_status,
)
from app.services.feedback_calls import (
    record_feedback_call_response,
    schedule_resolution_feedback_call,
    serialize_feedback_call,
)
from app.services.predictor import run_predictive_failure_engine

router = APIRouter(prefix="/api/v1", tags=["phase3-authenticity-triage"])


class PrivacyBlurPreviewRequest(BaseModel):
    media_data_url: str = Field(min_length=16, max_length=2_000_000)
    category: str = Field(default="damaged_road", max_length=48)
    redact_faces: bool = True
    redact_plates: bool = True


class TriageActionRequest(BaseModel):
    redact_faces: bool = True
    redact_plates: bool = True
    override_verdict: str | None = Field(default=None, pattern="^(verified|flagged)$")
    note: str | None = Field(default=None, max_length=300)


class ClusterMergeRequest(BaseModel):
    primary_id: str = Field(min_length=4, max_length=32)
    child_ids: list[str] = Field(min_length=1, max_length=25)
    note: str | None = Field(default=None, max_length=300)


class ClusterUnmergeRequest(BaseModel):
    complaint_id: str = Field(min_length=4, max_length=32)
    note: str | None = Field(default=None, max_length=300)


class StatusTransitionRequest(BaseModel):
    new_status: str = Field(
        pattern="^(Submitted|Under Review|Assigned|In Progress|Resolved|Reopened)$"
    )
    assigned_department: str | None = Field(default=None, max_length=80)
    note: str | None = Field(default=None, max_length=500)
    resolution_photo_data_url: str | None = Field(default=None, max_length=2_000_000)
    sync_cluster: bool = True


class ResolutionPhotoRequest(BaseModel):
    photo_data_url: str = Field(min_length=24, max_length=2_000_000)
    note: str | None = Field(default=None, max_length=300)


class PredictionRunRequest(BaseModel):
    season: str = Field(default="auto", pattern="^(auto|monsoon|pre_monsoon|summer_heat|winter_fog)$")
    rainfall_mm_override: float | None = Field(default=None, ge=0.0, le=300.0)
    temp_c_override: float | None = Field(default=None, ge=-5.0, le=55.0)
    persist: bool = True


class FeedbackCallRespondRequest(BaseModel):
    satisfied: bool
    rating: int | None = Field(default=None, ge=1, le=5)
    dtmf_or_voice_reply: str | None = Field(default=None, max_length=120)
    citizen_note: str | None = Field(default=None, max_length=300)


@router.get("/triage/density")
def get_rog_density(
    ward_id: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Role-aware Red/Orange/Green (R/O/G) ward and hotspot density."""
    is_authority = current_user.role in {"authority", "admin"}
    return compute_rog_density(db, is_authority=is_authority, ward_id=ward_id)


@router.post("/authority/privacy-blur")
def preview_privacy_blur(
    payload: PrivacyBlurPreviewRequest,
    _current_user: User = Depends(get_current_user),
) -> dict:
    """Apply face & license-plate privacy blur and return perceptual hash (pHash)."""
    result = apply_privacy_blur(
        payload.media_data_url,
        category=payload.category,
        redact_faces=payload.redact_faces,
        redact_plates=payload.redact_plates,
    )
    return {
        "phash": result.phash,
        "blurred_url": result.blurred_url,
        "faces_blurred": result.faces_blurred,
        "plates_blurred": result.plates_blurred,
        "flags": result.flags,
        "regions": [
            {
                "kind": r.kind,
                "x_pct": r.x_pct,
                "y_pct": r.y_pct,
                "w_pct": r.w_pct,
                "h_pct": r.h_pct,
                "confidence": r.confidence,
            }
            for r in result.regions
        ],
    }


@router.get("/authority/triage")
def list_authority_triage_queue(
    ward_id: str | None = Query(default=None),
    verdict: str | None = Query(default=None),
    _officer: User = Depends(require_roles("authority", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Full Phase 3 authority triage queue: authenticity audit, privacy-blurred media, clusters & R/O/G density."""
    stmt = select(Complaint).order_by(Complaint.priority_score.desc(), Complaint.created_at.desc())
    if ward_id:
        stmt = stmt.where(Complaint.ward_id == ward_id)
    complaints = db.scalars(stmt).all()

    wards_by_id = {w.id: w for w in db.scalars(select(Ward)).all()}
    media_rows = db.scalars(select(ComplaintMedia).order_by(ComplaintMedia.created_at.asc())).all()
    media_by_complaint: dict[str, list[ComplaintMedia]] = defaultdict(list)
    for m in media_rows:
        media_by_complaint[m.complaint_id].append(m)

    cluster_counts: dict[str, int] = defaultdict(int)
    for c in complaints:
        if c.parent_cluster_id:
            cluster_counts[c.parent_cluster_id] += 1

    items = []
    verdict_counts = {"verified": 0, "review_needed": 0, "flagged": 0}

    for c in complaints:
        ward = wards_by_id.get(c.ward_id)
        c_media = media_by_complaint.get(c.id, [])
        phashes = [m.phash for m in c_media if m.phash]

        if c.authenticity_score >= 0.75:
            c_verdict = "verified"
        elif c.authenticity_score >= 0.50:
            c_verdict = "review_needed"
        else:
            c_verdict = "flagged"

        verdict_counts[c_verdict] += 1
        if verdict and c_verdict != verdict:
            continue

        audit = (
            evaluate_authenticity(
                db,
                category=c.category,
                scanner_mode=c.scanner_mode,
                location_source=c.location_source,
                regional_text=c.regional_complaint_text,
                exact_lat=c.exact_lat,
                exact_lng=c.exact_lng,
                ward=ward,
                media_phashes=phashes,
                exclude_complaint_id=c.id,
                privacy_flags=c.authenticity_flags or [],
            )
            if ward is not None
            else {"checks": []}
        )

        items.append(
            {
                "id": c.id,
                "ward_id": c.ward_id,
                "parent_cluster_id": c.parent_cluster_id,
                "clustered_duplicates_count": cluster_counts.get(c.id, 0),
                "category": c.category,
                "severity": c.severity,
                "status": c.status,
                "priority_score": c.priority_score,
                "lat": c.exact_lat,
                "lng": c.exact_lng,
                "landmarks_text": c.landmarks_text,
                "scanner_mode": c.scanner_mode,
                "location_source": c.location_source,
                "regional_complaint_text": c.regional_complaint_text,
                "english_translation": c.english_translation,
                "authenticity_score": c.authenticity_score,
                "authenticity_verdict": c_verdict,
                "authenticity_flags": c.authenticity_flags,
                "authenticity_checks": audit["checks"],
                "assigned_department": c.assigned_department,
                "created_at": c.created_at.isoformat(),
                "media": [
                    {
                        "id": m.id,
                        "media_type": m.media_type,
                        "url": m.blurred_url or m.raw_url,
                        "privacy_blurred": bool(m.blurred_url),
                        "phash": m.phash,
                    }
                    for m in c_media
                ],
            }
        )

    density = compute_rog_density(db, is_authority=True, ward_id=ward_id)
    clusters = list_duplicate_clusters(db, ward_id=ward_id)

    return {
        "counts": {
            "total": len(complaints),
            "filtered": len(items),
            **verdict_counts,
            "active_clusters": len(clusters["active_clusters"]),
            "candidate_duplicates": len(clusters["candidate_pairs"]),
        },
        "density": density,
        "clusters": clusters,
        "items": items,
    }


@router.post("/authority/triage/{complaint_id}")
def run_complaint_triage(
    complaint_id: str,
    payload: TriageActionRequest,
    officer: User = Depends(require_roles("authority", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Re-run authenticity triage & face/plate privacy blur or apply officer verdict on a complaint."""
    complaint = db.get(Complaint, complaint_id)
    if complaint is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")

    try:
        return triage_existing_complaint(
            db,
            complaint=complaint,
            actor=officer,
            redact_faces=payload.redact_faces,
            redact_plates=payload.redact_plates,
            override_verdict=payload.override_verdict,
            override_note=payload.note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/authority/clusters")
def get_authority_clusters(
    ward_id: str | None = Query(default=None),
    _officer: User = Depends(require_roles("authority", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """List merged duplicate clusters (with retained IDs) and candidate duplicate pairs."""
    return list_duplicate_clusters(db, ward_id=ward_id)


@router.post("/authority/clusters/merge")
def merge_duplicate_cluster(
    payload: ClusterMergeRequest,
    officer: User = Depends(require_roles("authority", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Merge duplicate complaints under primary_id while retaining every complaint ID."""
    try:
        return merge_complaints_into_cluster(
            db,
            primary_id=payload.primary_id,
            child_ids=payload.child_ids,
            actor=officer,
            note=payload.note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/authority/clusters/unmerge")
def unmerge_duplicate_cluster(
    payload: ClusterUnmergeRequest,
    officer: User = Depends(require_roles("authority", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Detach a complaint from a duplicate cluster while retaining its ID."""
    try:
        return unmerge_complaint_from_cluster(
            db,
            complaint_id=payload.complaint_id,
            actor=officer,
            note=payload.note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/authority/dashboard")
def get_authority_dashboard(
    ward_id: str | None = Query(default=None),
    department: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    _officer: User = Depends(require_roles("authority", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Phase 5 Authority Dashboard: KPIs, visual analytics series, and workflow queue."""
    return build_authority_dashboard(
        db,
        ward_id=ward_id,
        department=department,
        status_filter=status_filter,
    )


@router.patch("/authority/complaints/{complaint_id}/status")
def update_complaint_workflow_status(
    complaint_id: str,
    payload: StatusTransitionRequest,
    officer: User = Depends(require_roles("authority", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Advance complaint along Submitted -> Resolved (requiring resolution_photo) or Reopened."""
    complaint = db.get(Complaint, complaint_id)
    if complaint is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")

    try:
        return transition_complaint_status(
            db,
            complaint=complaint,
            officer=officer,
            new_status=payload.new_status,
            assigned_department=payload.assigned_department,
            note=payload.note,
            resolution_photo_data_url=payload.resolution_photo_data_url,
            sync_cluster=payload.sync_cluster,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/authority/complaints/{complaint_id}/resolution-photo")
def upload_resolution_photo(
    complaint_id: str,
    payload: ResolutionPhotoRequest,
    officer: User = Depends(require_roles("authority", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Attach an after-repair resolution photo (with privacy blur & pHash) to a complaint."""
    complaint = db.get(Complaint, complaint_id)
    if complaint is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")

    try:
        res = attach_resolution_photo(
            db,
            complaint=complaint,
            photo_data_url=payload.photo_data_url,
            actor=officer,
            note=payload.note,
        )
        db.commit()
        return {"complaint_id": complaint.id, **res}
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/authority/predictions")
def get_predictive_engine_overview(
    season: str = Query(default="auto"),
    _officer: User = Depends(require_roles("authority", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Phase 6 Seasonal/Weather Predictive Failure Engine overview (non-mutating preview)."""
    return run_predictive_failure_engine(db, season=season, persist=False)


@router.post("/authority/predictions/run")
def execute_predictive_failure_engine(
    payload: PredictionRunRequest,
    _officer: User = Depends(require_roles("authority", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Run Seasonal/Weather Predictive Failure Engine and persist updated PredictiveAlert records."""
    return run_predictive_failure_engine(
        db,
        season=payload.season,
        rainfall_mm_override=payload.rainfall_mm_override,
        temp_c_override=payload.temp_c_override,
        persist=payload.persist,
    )


@router.get("/authority/feedback-calls")
def list_authority_feedback_calls(
    _officer: User = Depends(require_roles("authority", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """List automated resolution-feedback verification calls and satisfaction/reopen metrics."""
    calls = db.scalars(
        select(ResolutionFeedbackCall).order_by(ResolutionFeedbackCall.created_at.desc())
    ).all()
    complaints_by_id = {c.id: c for c in db.scalars(select(Complaint)).all()}

    completed = [c for c in calls if c.call_status in {"completed", "reopened_by_citizen"}]
    satisfied_count = sum(1 for c in completed if c.citizen_satisfied is True)
    queued_count = sum(1 for c in calls if c.call_status == "queued")
    reopened_count = sum(1 for c in calls if c.auto_reopened)

    called_complaint_ids = {c.complaint_id for c in calls}
    resolved_without_call = [
        c.id
        for c in complaints_by_id.values()
        if c.status == "Resolved" and c.id not in called_complaint_ids
    ]

    return {
        "kpis": {
            "total_calls": len(calls),
            "queued_calls": queued_count,
            "completed_calls": len(completed),
            "reopened_count": reopened_count,
            "satisfaction_rate": (
                round((satisfied_count / len(completed)) * 100, 1) if completed else 0.0
            ),
        },
        "resolved_without_call_ids": resolved_without_call,
        "calls": [serialize_feedback_call(call, complaints_by_id.get(call.complaint_id)) for call in calls],
    }


@router.post("/authority/complaints/{complaint_id}/feedback-call", status_code=status.HTTP_201_CREATED)
def trigger_resolution_feedback_call(
    complaint_id: str,
    officer: User = Depends(require_roles("authority", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Trigger an automated resolution-feedback call for a Resolved complaint."""
    complaint = db.get(Complaint, complaint_id)
    if complaint is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")

    try:
        call = schedule_resolution_feedback_call(
            db,
            complaint=complaint,
            actor=officer,
            force_new=True,
        )
        db.commit()
        db.refresh(call)
        return {"call": serialize_feedback_call(call, complaint)}
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/feedback-calls/me")
def list_my_feedback_calls(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """List automated resolution-feedback calls addressed to the signed-in citizen."""
    calls = db.scalars(
        select(ResolutionFeedbackCall)
        .where(ResolutionFeedbackCall.citizen_id == current_user.id)
        .order_by(ResolutionFeedbackCall.created_at.desc())
    ).all()
    complaints_by_id = {
        c.id: c
        for c in db.scalars(select(Complaint).where(Complaint.citizen_id == current_user.id)).all()
    }
    return {
        "calls": [serialize_feedback_call(call, complaints_by_id.get(call.complaint_id)) for call in calls],
    }


@router.post("/feedback-calls/{call_id}/respond")
def submit_feedback_call_response(
    call_id: str,
    payload: FeedbackCallRespondRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Record citizen DTMF/voice confirmation or trigger automatic Reopened workflow."""
    call = db.get(ResolutionFeedbackCall, call_id)
    if call is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Feedback call not found.")

    try:
        return record_feedback_call_response(
            db,
            call=call,
            respondent=current_user,
            satisfied=payload.satisfied,
            rating=payload.rating,
            dtmf_or_voice_reply=payload.dtmf_or_voice_reply,
            citizen_note=payload.citizen_note,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
