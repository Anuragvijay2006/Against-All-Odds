"""Phase 5 Authority Dashboard, Visual Analytics, Submitted -> Resolved Workflow, and Resolution Photos."""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import (
    Complaint,
    ComplaintHistory,
    ComplaintMedia,
    RewardLedger,
    User,
    Ward,
)
from app.services.authenticity_triage import apply_privacy_blur, compute_rog_density
from app.services.feedback_calls import schedule_resolution_feedback_call
from app.services.gemini_ai import gemini_verify_before_after_resolution
from app.services.rewards import award_citizen_points
from app.services.voice_scanner import SLA_HOURS_BY_SEVERITY

STATUS_SEQUENCE: tuple[str, ...] = (
    "Submitted",
    "Under Review",
    "Assigned",
    "In Progress",
    "Resolved",
    "Reopened",
)

ALLOWED_TRANSITIONS: dict[str, tuple[str, ...]] = {
    "Submitted": ("Under Review", "Assigned", "In Progress", "Resolved"),
    "Under Review": ("Assigned", "In Progress", "Resolved"),
    "Assigned": ("In Progress", "Under Review", "Resolved"),
    "In Progress": ("Resolved", "Assigned", "Under Review"),
    "Resolved": ("Reopened",),
    "Reopened": ("Under Review", "Assigned", "In Progress", "Resolved"),
}


def _ensure_aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def attach_resolution_photo(
    db: Session,
    *,
    complaint: Complaint,
    photo_data_url: str,
    actor: User,
    note: str | None = None,
) -> dict:
    """Attach a privacy-blurred after-repair resolution photo to a complaint."""
    cleaned = (photo_data_url or "").strip()
    if len(cleaned) < 24:
        raise ValueError("A valid resolution photo payload is required.")

    blur = apply_privacy_blur(cleaned, category=complaint.category)
    before_media = db.scalar(
        select(ComplaintMedia)
        .where(
            ComplaintMedia.complaint_id == complaint.id,
            ComplaintMedia.media_type == "scan_photo",
        )
        .order_by(ComplaintMedia.created_at.asc())
    )
    verification = gemini_verify_before_after_resolution(
        before_media.raw_url if before_media else None,
        cleaned,
        category=complaint.category,
        english_translation=complaint.english_translation,
    )

    media = ComplaintMedia(
        complaint_id=complaint.id,
        media_type="resolution_photo",
        raw_url=cleaned,
        blurred_url=blur.blurred_url,
        phash=blur.phash,
    )
    db.add(media)
    db.flush()

    history_note = note or f"Resolution proof photo attached (pHash {blur.phash}; privacy blur applied)."
    if verification is not None:
        match_pct = round(verification["match_score"] * 100)
        history_note = (
            f"AI Before-vs-After Verification ({match_pct}% match, "
            f"resolved={verification['is_issue_resolved']}): {verification['verification_summary']}"
        )

    db.add(
        ComplaintHistory(
            complaint_id=complaint.id,
            old_status=complaint.status,
            new_status=complaint.status,
            actor_id=actor.id,
            note=history_note,
        )
    )
    complaint.updated_at = datetime.now(timezone.utc)
    db.add(complaint)

    return {
        "media_id": media.id,
        "media_type": media.media_type,
        "url": media.blurred_url or media.raw_url,
        "privacy_blurred": True,
        "phash": media.phash,
        "faces_blurred": blur.faces_blurred,
        "plates_blurred": blur.plates_blurred,
        "resolution_verification": verification,
    }


def _award_resolution_bonus_once(
    db: Session,
    *,
    complaint: Complaint,
    points_delta: int,
    reason: str,
) -> int:
    existing = db.scalar(
        select(RewardLedger).where(
            RewardLedger.complaint_id == complaint.id,
            RewardLedger.reason == reason,
        )
    )
    if existing is not None:
        return 0
    citizen = db.get(User, complaint.citizen_id)
    if citizen is None or citizen.role != "citizen":
        return 0
    award_citizen_points(
        db=db,
        user=citizen,
        complaint_id=complaint.id,
        points_delta=points_delta,
        reason=reason,
    )
    return points_delta


def transition_complaint_status(
    db: Session,
    *,
    complaint: Complaint,
    officer: User,
    new_status: str,
    assigned_department: str | None = None,
    note: str | None = None,
    resolution_photo_data_url: str | None = None,
    sync_cluster: bool = True,
) -> dict:
    """Transition a complaint along Submitted -> Resolved (or Reopened) with resolution photo enforcement."""
    if new_status not in STATUS_SEQUENCE:
        raise ValueError(f"Unsupported status '{new_status}'.")

    old_status = complaint.status
    if new_status != old_status:
        allowed = ALLOWED_TRANSITIONS.get(old_status, ())
        if new_status not in allowed:
            raise ValueError(
                f"Cannot transition complaint from '{old_status}' to '{new_status}'. Allowed: {list(allowed)}."
            )

    attached_photo: dict | None = None
    if resolution_photo_data_url and resolution_photo_data_url.strip():
        attached_photo = attach_resolution_photo(
            db,
            complaint=complaint,
            photo_data_url=resolution_photo_data_url,
            actor=officer,
            note="Resolution photo uploaded during status update.",
        )

    if new_status == "Resolved":
        existing_res_photo = db.scalar(
            select(ComplaintMedia).where(
                ComplaintMedia.complaint_id == complaint.id,
                ComplaintMedia.media_type == "resolution_photo",
            )
        )
        if existing_res_photo is None:
            raise ValueError(
                "A resolution_photo is required before marking a complaint as Resolved."
            )

    now = datetime.now(timezone.utc)
    if assigned_department and assigned_department.strip():
        complaint.assigned_department = assigned_department.strip()

    complaint.status = new_status
    complaint.assigned_officer_id = officer.id
    complaint.updated_at = now

    if new_status == "Resolved":
        if complaint.resolved_at is None:
            complaint.resolved_at = now
    elif new_status == "Reopened":
        complaint.resolved_at = None

    db.add(complaint)

    transition_note = (note or "").strip() or f"Status updated from {old_status} to {new_status} by {officer.full_name}."
    db.add(
        ComplaintHistory(
            complaint_id=complaint.id,
            old_status=old_status,
            new_status=new_status,
            actor_id=officer.id,
            note=transition_note,
        )
    )

    points_awarded = 0
    feedback_call_id: str | None = None
    if new_status == "Resolved":
        points_awarded = _award_resolution_bonus_once(
            db,
            complaint=complaint,
            points_delta=25,
            reason="Reported civic issue resolved by municipal authority",
        )
        queued_call = schedule_resolution_feedback_call(
            db,
            complaint=complaint,
            actor=officer,
            force_new=False,
        )
        feedback_call_id = queued_call.id

    synced_cluster_ids: list[str] = []
    if new_status == "Resolved" and sync_cluster:
        children = db.scalars(
            select(Complaint).where(
                Complaint.parent_cluster_id == complaint.id,
                Complaint.status != "Resolved",
            )
        ).all()
        for child in children:
            child_old = child.status
            child.status = "Resolved"
            child.assigned_officer_id = officer.id
            child.updated_at = now
            if child.resolved_at is None:
                child.resolved_at = now
            db.add(child)
            db.add(
                ComplaintHistory(
                    complaint_id=child.id,
                    old_status=child_old,
                    new_status="Resolved",
                    actor_id=officer.id,
                    note=f"Resolved alongside cluster lead {complaint.id} (ID {child.id} retained).",
                )
            )
            _award_resolution_bonus_once(
                db,
                complaint=child,
                points_delta=15,
                reason="Clustered civic issue resolved by municipal authority",
            )
            synced_cluster_ids.append(child.id)

    db.commit()
    db.refresh(complaint)

    return {
        "complaint_id": complaint.id,
        "old_status": old_status,
        "new_status": complaint.status,
        "assigned_department": complaint.assigned_department,
        "resolved_at": complaint.resolved_at.isoformat() if complaint.resolved_at else None,
        "resolution_photo": attached_photo,
        "citizen_points_awarded": points_awarded,
        "feedback_call_id": feedback_call_id,
        "synced_cluster_ids": synced_cluster_ids,
        "allowed_next_statuses": list(ALLOWED_TRANSITIONS.get(complaint.status, ())),
    }


def build_authority_dashboard(
    db: Session,
    *,
    ward_id: str | None = None,
    department: str | None = None,
    status_filter: str | None = None,
) -> dict:
    """Compute Phase 5 visual analytics KPIs, chart series, and complaint workflow queue."""
    all_complaints = db.scalars(
        select(Complaint).order_by(Complaint.priority_score.desc(), Complaint.created_at.desc())
    ).all()
    wards = {w.id: w for w in db.scalars(select(Ward).order_by(Ward.id)).all()}

    media_rows = db.scalars(select(ComplaintMedia).order_by(ComplaintMedia.created_at.asc())).all()
    media_by_complaint: dict[str, list[ComplaintMedia]] = defaultdict(list)
    for m in media_rows:
        media_by_complaint[m.complaint_id].append(m)

    history_rows = db.scalars(select(ComplaintHistory).order_by(ComplaintHistory.created_at.asc())).all()
    history_by_complaint: dict[str, list[ComplaintHistory]] = defaultdict(list)
    for h in history_rows:
        history_by_complaint[h.complaint_id].append(h)

    cluster_member_counts: Counter[str] = Counter()
    for c in all_complaints:
        if c.parent_cluster_id:
            cluster_member_counts[c.parent_cluster_id] += 1

    # Filter complaints for dashboard view
    filtered = [
        c
        for c in all_complaints
        if (not ward_id or ward_id == "ALL" or c.ward_id == ward_id)
        and (not department or department == "ALL" or (c.assigned_department or "") == department)
        and (not status_filter or status_filter == "ALL" or c.status == status_filter)
    ]

    now = datetime.now(timezone.utc)
    total = len(filtered)
    resolved_items = [c for c in filtered if c.status == "Resolved"]
    open_items = [c for c in filtered if c.status != "Resolved"]
    in_progress_count = sum(1 for c in filtered if c.status in {"Assigned", "In Progress"})

    resolution_durations_hrs: list[float] = []
    for c in resolved_items:
        if c.resolved_at:
            delta = (_ensure_aware(c.resolved_at) - _ensure_aware(c.created_at)).total_seconds() / 3600.0
            resolution_durations_hrs.append(max(0.5, delta))
    avg_resolution_hours = (
        round(sum(resolution_durations_hrs) / len(resolution_durations_hrs), 1)
        if resolution_durations_hrs
        else 0.0
    )

    sla_breach_count = 0
    for c in open_items:
        sla_h = SLA_HOURS_BY_SEVERITY.get(c.severity, 48)
        age_h = (now - _ensure_aware(c.created_at)).total_seconds() / 3600.0
        if age_h > sla_h:
            sla_breach_count += 1

    resolution_photos_count = sum(
        1
        for c in filtered
        for m in media_by_complaint.get(c.id, [])
        if m.media_type == "resolution_photo"
    )

    # Analytics series
    status_counter = Counter(c.status for c in filtered)
    by_status = [
        {"status": st, "count": status_counter.get(st, 0)}
        for st in STATUS_SEQUENCE
    ]

    cat_total = Counter(c.category for c in filtered)
    cat_resolved = Counter(c.category for c in resolved_items)
    by_category = [
        {
            "category": cat,
            "total": count,
            "resolved": cat_resolved.get(cat, 0),
            "open": count - cat_resolved.get(cat, 0),
        }
        for cat, count in cat_total.most_common()
    ]

    sev_counter = Counter(c.severity for c in filtered)
    by_severity = [
        {"severity": sev, "count": sev_counter.get(sev, 0)}
        for sev in ("critical", "high", "moderate", "low")
    ]

    dept_groups: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "open": 0, "resolved": 0})
    for c in filtered:
        dept_name = c.assigned_department or "General Civic Maintenance"
        dept_groups[dept_name]["total"] += 1
        if c.status == "Resolved":
            dept_groups[dept_name]["resolved"] += 1
        else:
            dept_groups[dept_name]["open"] += 1
    by_department = [
        {"department": dept, **stats}
        for dept, stats in sorted(dept_groups.items(), key=lambda kv: kv[1]["total"], reverse=True)
    ]

    density = compute_rog_density(
        db,
        is_authority=True,
        ward_id=ward_id if ward_id and ward_id != "ALL" else None,
    )
    density_by_ward = {w["ward_id"]: w for w in density["wards"]}
    by_ward = []
    for wid, w_obj in wards.items():
        if ward_id and ward_id != "ALL" and wid != ward_id:
            continue
        w_list = [c for c in filtered if c.ward_id == wid]
        w_res = sum(1 for c in w_list if c.status == "Resolved")
        w_tot = len(w_list)
        w_density = density_by_ward.get(wid, {})
        by_ward.append(
            {
                "ward_id": wid,
                "ward_name": w_obj.name,
                "total": w_tot,
                "resolved": w_res,
                "open": w_tot - w_res,
                "resolution_rate": round((w_res / w_tot) * 100, 1) if w_tot else 0.0,
                "density_level": w_density.get("density_level", "green"),
                "density_score": w_density.get("density_score", 0),
            }
        )

    # 7-day trend series
    today = now.date()
    trend_series = []
    for offset in range(6, -1, -1):
        day = today - timedelta(days=offset)
        submitted_day = sum(1 for c in filtered if _ensure_aware(c.created_at).date() == day)
        resolved_day = sum(
            1
            for c in filtered
            if c.resolved_at is not None and _ensure_aware(c.resolved_at).date() == day
        )
        trend_series.append(
            {
                "date": day.isoformat(),
                "label": day.strftime("%b %d"),
                "submitted": submitted_day,
                "resolved": resolved_day,
            }
        )

    departments_list = sorted(
        {c.assigned_department for c in all_complaints if c.assigned_department}
        | {
            "Roads & Drainage",
            "Sanitation & Drainage",
            "PHED Water Supply",
            "Electrical Maintenance",
        }
    )

    items = []
    for c in filtered:
        c_media = media_by_complaint.get(c.id, [])
        c_hist = history_by_complaint.get(c.id, [])
        sla_h = SLA_HOURS_BY_SEVERITY.get(c.severity, 48)
        age_h = round((now - _ensure_aware(c.created_at)).total_seconds() / 3600.0, 1)
        has_res_photo = any(m.media_type == "resolution_photo" for m in c_media)
        items.append(
            {
                "id": c.id,
                "ward_id": c.ward_id,
                "ward_name": wards[c.ward_id].name if c.ward_id in wards else c.ward_id,
                "parent_cluster_id": c.parent_cluster_id,
                "clustered_duplicates_count": cluster_member_counts.get(c.id, 0),
                "category": c.category,
                "severity": c.severity,
                "status": c.status,
                "priority_score": c.priority_score,
                "assigned_department": c.assigned_department,
                "lat": c.exact_lat,
                "lng": c.exact_lng,
                "landmarks_text": c.landmarks_text,
                "regional_complaint_text": c.regional_complaint_text,
                "english_translation": c.english_translation,
                "authenticity_score": c.authenticity_score,
                "sla_hours": sla_h,
                "age_hours": age_h,
                "is_sla_breached": c.status != "Resolved" and age_h > sla_h,
                "has_resolution_photo": has_res_photo,
                "allowed_next_statuses": list(ALLOWED_TRANSITIONS.get(c.status, ())),
                "created_at": c.created_at.isoformat(),
                "updated_at": c.updated_at.isoformat(),
                "resolved_at": c.resolved_at.isoformat() if c.resolved_at else None,
                "media": [
                    {
                        "id": m.id,
                        "media_type": m.media_type,
                        "url": m.blurred_url or m.raw_url,
                        "privacy_blurred": bool(m.blurred_url),
                        "phash": m.phash,
                        "created_at": m.created_at.isoformat(),
                    }
                    for m in c_media
                ],
                "history": [
                    {
                        "id": h.id,
                        "old_status": h.old_status,
                        "new_status": h.new_status,
                        "note": h.note,
                        "created_at": h.created_at.isoformat(),
                    }
                    for h in c_hist
                ],
            }
        )

    return {
        "kpis": {
            "total_complaints": total,
            "open_complaints": len(open_items),
            "in_progress_count": in_progress_count,
            "resolved_count": len(resolved_items),
            "resolution_rate": round((len(resolved_items) / total) * 100, 1) if total else 0.0,
            "avg_resolution_hours": avg_resolution_hours,
            "sla_breach_count": sla_breach_count,
            "resolution_photos_count": resolution_photos_count,
            "clustered_duplicates_saved": sum(cluster_member_counts.values()),
        },
        "analytics": {
            "by_status": by_status,
            "by_category": by_category,
            "by_severity": by_severity,
            "by_ward": by_ward,
            "by_department": by_department,
            "trend_series": trend_series,
        },
        "filters": {
            "departments": departments_list,
            "statuses": list(STATUS_SEQUENCE),
        },
        "items": items,
    }
