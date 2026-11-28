from collections import Counter

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import get_current_user, require_roles
from app.db.models import Complaint, PredictiveAlert, RewardLedger, User, Ward
from app.db.session import get_db

router = APIRouter(prefix="/api/v1", tags=["civic-seed"])


@router.get("/wards")
def list_wards(db: Session = Depends(get_db)) -> dict:
    wards = db.scalars(select(Ward).order_by(Ward.id)).all()
    return {
        "wards": [
            {
                "id": w.id,
                "name": w.name,
                "city": w.city,
                "state": w.state,
                "center_lat": w.center_lat,
                "center_lng": w.center_lng,
                "population": w.population,
            }
            for w in wards
        ]
    }


@router.get("/complaints")
def list_complaints(
    ward_id: str | None = Query(default=None),
    category: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Role-aware complaint list.

    - Citizens receive approximated coordinates and no reporter PII on other citizens' reports.
    - Authorities receive exact GPS, English translations, authenticity flags, and assignments.
    """
    stmt = select(Complaint).order_by(Complaint.created_at.desc())
    if ward_id:
        stmt = stmt.where(Complaint.ward_id == ward_id)
    if category:
        stmt = stmt.where(Complaint.category == category)
    if status_filter:
        stmt = stmt.where(Complaint.status == status_filter)

    rows = db.scalars(stmt).all()
    is_authority = current_user.role in {"authority", "admin"}

    items = []
    for c in rows:
        is_owner = c.citizen_id == current_user.id
        base = {
            "id": c.id,
            "ward_id": c.ward_id,
            "parent_cluster_id": c.parent_cluster_id,
            "category": c.category,
            "severity": c.severity,
            "status": c.status,
            "landmarks_text": c.landmarks_text,
            "language_code": c.language_code,
            "regional_complaint_text": c.regional_complaint_text,
            "safety_precautions": c.safety_precautions,
            "is_own_complaint": is_owner,
            "created_at": c.created_at.isoformat(),
            "updated_at": c.updated_at.isoformat(),
        }
        if is_authority:
            base.update(
                {
                    "lat": c.exact_lat,
                    "lng": c.exact_lng,
                    "priority_score": c.priority_score,
                    "raw_transcript": c.raw_transcript,
                    "corrected_transcript": c.corrected_transcript,
                    "english_translation": c.english_translation,
                    "authenticity_score": c.authenticity_score,
                    "authenticity_flags": c.authenticity_flags,
                    "damage_origin_hypothesis": c.damage_origin_hypothesis,
                    "assigned_department": c.assigned_department,
                }
            )
        else:
            # Privacy boundary: exact location only for the citizen's own reports; fuzzed otherwise.
            base.update(
                {
                    "lat": c.exact_lat if is_owner else c.approx_lat,
                    "lng": c.exact_lng if is_owner else c.approx_lng,
                    "location_precision": "exact" if is_owner else "approximate",
                }
            )
        items.append(base)

    return {"role": current_user.role, "count": len(items), "complaints": items}


@router.get("/alerts/predictive")
def list_predictive_alerts(db: Session = Depends(get_db)) -> dict:
    alerts = db.scalars(select(PredictiveAlert)).all()
    return {
        "alerts": [
            {
                "id": a.id,
                "ward_id": a.ward_id,
                "risk_level": a.risk_level,
                "predicted_issue": a.predicted_issue,
                "failure_chain": a.failure_chain,
                "weather_trigger": a.weather_trigger,
                "confidence": a.confidence,
                "valid_until": a.valid_until.isoformat(),
            }
            for a in alerts
        ]
    }


@router.get("/rewards/me")
def get_my_rewards(
    current_user: User = Depends(require_roles("citizen")),
    db: Session = Depends(get_db),
) -> dict:
    entries = db.scalars(
        select(RewardLedger)
        .where(RewardLedger.citizen_id == current_user.id)
        .order_by(RewardLedger.created_at.desc())
    ).all()
    return {
        "total_points": current_user.reward_points,
        "next_milestone": {"name": "Neighborhood Guardian", "target_points": 250},
        "history": [
            {
                "id": e.id,
                "complaint_id": e.complaint_id,
                "points_delta": e.points_delta,
                "reason": e.reason,
                "milestone_unlocked": e.milestone_unlocked,
                "created_at": e.created_at.isoformat(),
            }
            for e in entries
        ],
    }


@router.get("/analytics/summary")
def authority_analytics_summary(
    _officer: User = Depends(require_roles("authority", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    complaints = db.scalars(select(Complaint)).all()
    status_counts = Counter(c.status for c in complaints)
    category_counts = Counter(c.category for c in complaints)
    severity_counts = Counter(c.severity for c in complaints)
    resolved = status_counts.get("Resolved", 0)
    total = len(complaints)

    return {
        "total_complaints": total,
        "resolved_count": resolved,
        "resolution_rate": round((resolved / total) * 100, 1) if total else 0.0,
        "by_status": dict(status_counts),
        "by_category": dict(category_counts),
        "by_severity": dict(severity_counts),
    }
