"""Phase 4 Dual Interactive Civic Map service.

Provides role-separated map layers:
- Citizen view: exact pins only for own reports, ~120m approximate privacy zones for neighbors,
  R/O/G ward overlays, and localized voice briefing (zero PII/exact neighbor GPS leakage).
- Authority view: exact GPS pins, weighted R/O/G heatmap points, duplicate clusters with
  retained IDs, and municipal infrastructure assets.
"""

from __future__ import annotations

from collections import Counter

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.data.i18n import TRANSLATIONS
from app.db.models import Complaint, InfrastructureAsset, User, Ward
from app.services.authenticity_triage import (
    SEVERITY_WEIGHTS,
    compute_rog_density,
    haversine_km,
    list_duplicate_clusters,
)
from app.services.voice_scanner import get_speech_locale


def build_map_layers(
    db: Session,
    *,
    current_user: User,
    ward_id: str | None = None,
    category: str | None = None,
    status_filter: str | None = None,
) -> dict:
    """Return role-aware interactive map layers for Citizen or Authority mode."""
    is_authority = current_user.role in {"authority", "admin"}

    stmt = select(Complaint).order_by(Complaint.priority_score.desc(), Complaint.created_at.desc())
    if ward_id and ward_id != "ALL":
        stmt = stmt.where(Complaint.ward_id == ward_id)
    if category and category != "ALL":
        stmt = stmt.where(Complaint.category == category)
    if status_filter and status_filter != "ALL":
        stmt = stmt.where(Complaint.status == status_filter)

    complaints = db.scalars(stmt).all()
    density = compute_rog_density(
        db,
        is_authority=is_authority,
        ward_id=ward_id if ward_id and ward_id != "ALL" else None,
    )

    pins: list[dict] = []
    heatmap_points: list[dict] = []

    for c in complaints:
        is_owner = c.citizen_id == current_user.id
        use_exact = is_authority or is_owner
        pin: dict = {
            "id": c.id,
            "ward_id": c.ward_id,
            "category": c.category,
            "severity": c.severity,
            "status": c.status,
            "lat": c.exact_lat if use_exact else c.approx_lat,
            "lng": c.exact_lng if use_exact else c.approx_lng,
            "location_precision": "exact" if use_exact else "approximate",
            "privacy_radius_meters": 0 if use_exact else 120,
            "landmarks_text": c.landmarks_text,
            "language_code": c.language_code,
            "regional_complaint_text": c.regional_complaint_text,
            "safety_precautions": c.safety_precautions,
            "is_own_complaint": is_owner,
            "created_at": c.created_at.isoformat(),
        }
        if is_authority:
            pin.update(
                {
                    "english_translation": c.english_translation,
                    "priority_score": c.priority_score,
                    "authenticity_score": c.authenticity_score,
                    "authenticity_flags": c.authenticity_flags,
                    "parent_cluster_id": c.parent_cluster_id,
                    "assigned_department": c.assigned_department,
                }
            )
            if c.status != "Resolved":
                weight = round(min(1.0, SEVERITY_WEIGHTS.get(c.severity, 6) / 22.0), 2)
                risk = "red" if c.severity in {"critical", "high"} else "orange" if c.severity == "moderate" else "green"
                heatmap_points.append(
                    {
                        "complaint_id": c.id,
                        "ward_id": c.ward_id,
                        "category": c.category,
                        "lat": c.exact_lat,
                        "lng": c.exact_lng,
                        "weight": weight,
                        "risk_level": risk,
                    }
                )
        pins.append(pin)

    clusters: list[dict] = []
    assets: list[dict] = []
    if is_authority:
        cluster_data = list_duplicate_clusters(
            db,
            ward_id=ward_id if ward_id and ward_id != "ALL" else None,
        )
        complaints_by_id = {c.id: c for c in complaints}
        for cl in cluster_data["active_clusters"]:
            lead = complaints_by_id.get(cl["primary_complaint_id"]) or db.get(
                Complaint, cl["primary_complaint_id"]
            )
            if lead is None:
                continue
            clusters.append(
                {
                    "primary_complaint_id": cl["primary_complaint_id"],
                    "ward_id": cl["ward_id"],
                    "category": cl["category"],
                    "severity": cl["severity"],
                    "status": cl["status"],
                    "priority_score": cl["priority_score"],
                    "cluster_size": cl["cluster_size"],
                    "retained_ids": cl["retained_ids"],
                    "lat": lead.exact_lat,
                    "lng": lead.exact_lng,
                    "landmarks_text": lead.landmarks_text,
                }
            )

        asset_stmt = select(InfrastructureAsset).order_by(InfrastructureAsset.id)
        if ward_id and ward_id != "ALL":
            asset_stmt = asset_stmt.where(InfrastructureAsset.ward_id == ward_id)
        assets = [
            {
                "id": a.id,
                "ward_id": a.ward_id,
                "asset_type": a.asset_type,
                "name": a.name,
                "condition_score": a.condition_score,
                "lat": a.lat,
                "lng": a.lng,
            }
            for a in db.scalars(asset_stmt).all()
        ]

    return {
        "mode": "authority" if is_authority else "citizen",
        "privacy_policy": (
            "Authority exact coordinates, heatmap, and duplicate clusters enabled."
            if is_authority
            else "Citizen privacy active: own reports exact; neighbors shown as ~120m approximate zones."
        ),
        "density": density,
        "pins": pins,
        "clusters": clusters,
        "heatmap_points": heatmap_points,
        "assets": assets,
    }


def build_map_voice_summary(
    db: Session,
    *,
    current_user: User,
    ward_id: str | None = None,
    language_code: str | None = None,
) -> dict:
    """Generate a localized voice-ready map briefing without leaking neighbor PII or exact GPS."""
    lang = language_code if language_code in TRANSLATIONS else current_user.preferred_language
    if lang not in TRANSLATIONS:
        lang = "hi"

    categories_dict = TRANSLATIONS[lang]["categories"]
    target_ward_id = ward_id if ward_id and ward_id != "ALL" else None
    density = compute_rog_density(db, is_authority=False, ward_id=target_ward_id)

    stmt = select(Complaint).where(Complaint.status != "Resolved")
    if target_ward_id:
        stmt = stmt.where(Complaint.ward_id == target_ward_id)
    active = db.scalars(stmt).all()

    urgent_count = sum(1 for c in active if c.severity in {"critical", "high"})
    cat_counts = Counter(c.category for c in active)
    top_cat_key = cat_counts.most_common(1)[0][0] if cat_counts else "damaged_road"
    top_cat_label = str(categories_dict.get(top_cat_key, top_cat_key))

    ward_label = (
        density["wards"][0]["ward_name"]
        if target_ward_id and density["wards"]
        else "Jaipur Pilot Wards"
    )
    risk_level = (
        density["wards"][0]["density_level"]
        if target_ward_id and density["wards"]
        else ("red" if density["summary"]["red_wards"] > 0 else "orange" if density["summary"]["orange_wards"] > 0 else "green")
    )

    risk_names = {
        "en": {"red": "high alert", "orange": "moderate alert", "green": "normal"},
        "hi": {"red": "रेड अलर्ट", "orange": "ऑरेंज अलर्ट", "green": "सामान्य"},
        "raj": {"red": "लाल चेतावनी", "orange": "संतरी चेतावनी", "green": "ठीक"},
        "hinglish": {"red": "Red alert", "orange": "Orange alert", "green": "Green normal"},
        "mr": {"red": "रेड अलर्ट", "orange": "ऑरेंज अलर्ट", "green": "सामान्य"},
        "ta": {"red": "சிவப்பு எச்சரிக்கை", "orange": "ஆரஞ்சு எச்சரிக்கை", "green": "சாதாரண நிலை"},
    }
    risk_text = risk_names.get(lang, risk_names["en"]).get(risk_level, risk_level)

    active_count = len(active)
    if lang == "hi":
        summary_text = (
            f"{ward_label} में अभी {active_count} सक्रिय नागरिक शिकायतें हैं, जिनमें {urgent_count} अत्यावश्यक हैं। "
            f"मुख्य समस्या {top_cat_label} है और क्षेत्र की स्थिति {risk_text} स्तर पर है। कृपया सुरक्षित दूरी बनाए रखें।"
        )
    elif lang == "raj":
        summary_text = (
            f"{ward_label} में अभी {active_count} शिकायतों चालू हैं, जींमें {urgent_count} जरूरी चेतावनी वाली हैं। "
            f"मुख्य तकलीफ {top_cat_label} री है अर इलाको {risk_text} पर है। सावधानी राखजो।"
        )
    elif lang == "hinglish":
        summary_text = (
            f"{ward_label} mein abhi {active_count} active reports hain, jismein {urgent_count} urgent hain. "
            f"Main issue {top_cat_label} hai aur zone {risk_text} level par hai. Safety precautions follow karein."
        )
    elif lang == "mr":
        summary_text = (
            f"{ward_label} मध्ये सध्या {active_count} सक्रिय तक्रारी आहेत, त्यापैकी {urgent_count} तातडीच्या आहेत. "
            f"मुख्य समस्या {top_cat_label} असून क्षेत्र {risk_text} स्तरावर आहे."
        )
    elif lang == "ta":
        summary_text = (
            f"{ward_label} பகுதியில் தற்போது {active_count} புகார்கள் உள்ளன, அவற்றில் {urgent_count} அவசரமானவை. "
            f"முக்கிய பிரச்சனை {top_cat_label}, பகுதி நிலை {risk_text}."
        )
    else:
        summary_text = (
            f"{ward_label} currently has {active_count} active civic reports, including {urgent_count} high-priority hazards. "
            f"The leading issue is {top_cat_label} and the area risk level is {risk_text}. Please follow local safety advisories."
        )

    return {
        "ward_id": target_ward_id or "ALL",
        "ward_label": ward_label,
        "language_code": lang,
        "speech_locale": get_speech_locale(lang),
        "risk_level": risk_level,
        "active_count": active_count,
        "urgent_count": urgent_count,
        "top_category": top_cat_key,
        "top_category_label": top_cat_label,
        "voice_summary_text": summary_text,
    }


def reverse_geocode_location(db: Session, *, lat: float, lng: float) -> dict:
    """Resolve coordinates to nearest Jaipur ward & nearby civic landmark (mock-safe without Mappls key)."""
    wards = db.scalars(select(Ward).order_by(Ward.id)).all()
    if not wards:
        return {
            "ward_id": "WARD-JPR-14",
            "ward_name": "Ward 14 - Johari Bazaar",
            "city": "Jaipur",
            "state": "Rajasthan",
            "distance_km": 0.0,
            "suggested_landmark": f"{lat:.4f}, {lng:.4f}",
            "provider": "mock_jaipur_geo",
        }

    nearest_ward = min(wards, key=lambda w: haversine_km(lat, lng, w.center_lat, w.center_lng))
    ward_dist_km = round(haversine_km(lat, lng, nearest_ward.center_lat, nearest_ward.center_lng), 2)

    assets = db.scalars(select(InfrastructureAsset).where(InfrastructureAsset.ward_id == nearest_ward.id)).all()
    nearest_asset = (
        min(assets, key=lambda a: haversine_km(lat, lng, a.lat, a.lng)) if assets else None
    )
    suggested_landmark = nearest_ward.name
    if nearest_asset and haversine_km(lat, lng, nearest_asset.lat, nearest_asset.lng) <= 1.2:
        suggested_landmark = f"Near {nearest_asset.name}, {nearest_ward.name}"

    return {
        "ward_id": nearest_ward.id,
        "ward_name": nearest_ward.name,
        "city": nearest_ward.city,
        "state": nearest_ward.state,
        "distance_km": ward_dist_km,
        "suggested_landmark": suggested_landmark,
        "provider": "mock_jaipur_geo",
    }
