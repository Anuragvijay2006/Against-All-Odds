"""Phase 3 AI Triage, Privacy Blurring, Duplicate Clustering, and R/O/G Density Engine.

Runs deterministically out-of-the-box with USE_MOCK_AI=true and SQLite/PostgreSQL.
When USE_MOCK_AI=false, live Vision/CV providers can plug into these same interfaces.
"""

from __future__ import annotations

import base64
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import html
import math
import re
from typing import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import (
    Complaint,
    ComplaintHistory,
    ComplaintMedia,
    InfrastructureAsset,
    PredictiveAlert,
    User,
    Ward,
)
from app.services.gemini_ai import gemini_verify_complaint_photo

SEVERITY_WEIGHTS: dict[str, int] = {
    "critical": 22,
    "high": 14,
    "moderate": 8,
    "low": 4,
}

BASE_PRIORITY_BY_SEVERITY: dict[str, int] = {
    "low": 38,
    "moderate": 62,
    "high": 82,
    "critical": 94,
}

SPAM_PATTERNS = (
    "asdf",
    "qwerty",
    "lorem ipsum",
    "test spam",
    "fake report",
    "123456",
)

SAFE_DATA_IMAGE_RE = re.compile(
    r"^data:image/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$",
    re.IGNORECASE,
)


@dataclass
class PrivacyRedactionRegion:
    kind: str  # "face" | "license_plate"
    x_pct: int
    y_pct: int
    w_pct: int
    h_pct: int
    confidence: float


@dataclass
class PrivacyBlurResult:
    phash: str
    blurred_url: str
    faces_blurred: int
    plates_blurred: int
    regions: list[PrivacyRedactionRegion]
    flags: list[str]


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance in kilometers between two WGS84 points."""
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _decode_media_bytes(media_data_url: str) -> bytes:
    if "," in media_data_url and media_data_url.startswith("data:"):
        _, encoded = media_data_url.split(",", 1)
        try:
            decoded = base64.b64decode(encoded, validate=True)
            if decoded:
                return decoded
        except Exception:
            pass
    return media_data_url.encode("utf-8", errors="ignore")


def compute_perceptual_hash(media_data_url: str) -> str:
    """Compute a deterministic 64-bit (16-hex-char) perceptual hash for image deduplication."""
    raw_bytes = _decode_media_bytes(media_data_url.strip())
    if len(raw_bytes) < 64:
        digest = hashlib.sha256(raw_bytes).digest()
        return digest[:8].hex()

    # Sample 64 evenly-spaced buckets across the payload body (skipping tiny headers)
    start = min(16, len(raw_bytes) // 8)
    body = raw_bytes[start:] if len(raw_bytes) - start >= 64 else raw_bytes
    step = max(1, len(body) // 64)
    samples = [sum(body[i * step : min(len(body), (i + 1) * step)]) / max(1, min(len(body), (i + 1) * step) - i * step) for i in range(64)]
    mean_val = sum(samples) / len(samples)

    bits = 0
    for idx, val in enumerate(samples):
        if val >= mean_val:
            bits |= 1 << (63 - idx)
    return f"{bits:016x}"


def hamming_distance(hash_a: str | None, hash_b: str | None) -> int:
    """Compute bitwise Hamming distance between two 16-char hex perceptual hashes."""
    if not hash_a or not hash_b:
        return 64
    try:
        xor_val = int(hash_a, 16) ^ int(hash_b, 16)
        return xor_val.bit_count()
    except ValueError:
        return 64


def _detect_mock_pii_regions(
    media_bytes: bytes,
    category: str,
    redact_faces: bool,
    redact_plates: bool,
) -> list[PrivacyRedactionRegion]:
    """Deterministically detect bystander face & vehicle license-plate zones."""
    digest = hashlib.sha256(media_bytes).digest()
    regions: list[PrivacyRedactionRegion] = []

    if redact_faces:
        face_x = 18 + (digest[0] % 44)
        face_y = 14 + (digest[1] % 18)
        regions.append(
            PrivacyRedactionRegion(
                kind="face",
                x_pct=face_x,
                y_pct=face_y,
                w_pct=16,
                h_pct=18,
                confidence=round(0.84 + (digest[2] % 14) / 100.0, 2),
            )
        )

    street_plate_categories = {"damaged_road", "drainage", "garbage", "water_leak", "infrastructure_damage"}
    if redact_plates and (category in street_plate_categories or digest[3] % 2 == 0):
        plate_x = 46 + (digest[4] % 26)
        plate_y = 64 + (digest[5] % 16)
        regions.append(
            PrivacyRedactionRegion(
                kind="license_plate",
                x_pct=plate_x,
                y_pct=plate_y,
                w_pct=22,
                h_pct=10,
                confidence=round(0.82 + (digest[6] % 15) / 100.0, 2),
            )
        )

    return regions


def apply_privacy_blur(
    raw_url: str,
    category: str = "damaged_road",
    redact_faces: bool = True,
    redact_plates: bool = True,
) -> PrivacyBlurResult:
    """Apply face and license-plate privacy blur overlay and compute media pHash."""
    cleaned_url = raw_url.strip()
    media_bytes = _decode_media_bytes(cleaned_url)
    phash = compute_perceptual_hash(cleaned_url)
    regions = _detect_mock_pii_regions(media_bytes, category, redact_faces, redact_plates)

    faces_blurred = sum(1 for r in regions if r.kind == "face")
    plates_blurred = sum(1 for r in regions if r.kind == "license_plate")

    flags: list[str] = []
    if faces_blurred > 0:
        flags.append("blur_faces_applied")
    if plates_blurred > 0:
        flags.append("blur_plates_applied")

    is_embeddable_raster = bool(SAFE_DATA_IMAGE_RE.match(cleaned_url)) and not cleaned_url.lower().startswith(
        "data:image/svg+xml"
    )
    # Also ensure base64 body actually looks like a binary image rather than plain ASCII test stub
    if is_embeddable_raster and len(media_bytes) < 64 and not media_bytes.startswith((b"\x89PNG", b"\xff\xd8\xff", b"GIF8", b"RIFF")):
        is_embeddable_raster = False

    safe_href = html.escape(cleaned_url, quote=True)
    overlays = []
    for idx, region in enumerate(regions):
        label = "FACE BLURRED" if region.kind == "face" else "PLATE BLURRED"
        stroke = "#2dd4bf" if region.kind == "face" else "#fbbf24"
        overlays.append(
            f'<g id="pii-{idx}">'
            f'<rect x="{region.x_pct}%" y="{region.y_pct}%" width="{region.w_pct}%" height="{region.h_pct}%" '
            f'rx="6" fill="#0f172a" fill-opacity="0.72" stroke="{stroke}" stroke-width="1.5" filter="url(#cviPiiBlur)" />'
            f'<rect x="{region.x_pct}%" y="{region.y_pct}%" width="{region.w_pct}%" height="{region.h_pct}%" '
            f'rx="6" fill="none" stroke="{stroke}" stroke-width="1.2" stroke-dasharray="3 2" />'
            f'<text x="{region.x_pct + 1}%" y="{region.y_pct + 7}%" fill="#f8fafc" font-family="sans-serif" '
            f'font-size="8" font-weight="700">{label}</text>'
            f"</g>"
        )

    background_layer = (
        f'<image href="{safe_href}" x="0" y="0" width="400" height="260" preserveAspectRatio="xMidYMid slice" />'
        if is_embeddable_raster
        else (
            '<rect x="0" y="0" width="400" height="260" fill="#0f172a" />'
            '<rect x="16" y="16" width="368" height="228" rx="12" fill="#1e293b" stroke="#334155" />'
            f'<text x="28" y="46" fill="#5eead4" font-family="sans-serif" font-size="13" font-weight="700">'
            f"CVI Privacy-Protected Scan ({html.escape(category)})</text>"
            f'<text x="28" y="68" fill="#cbd5e1" font-family="monospace" font-size="10">pHash: {phash}</text>'
        )
    )

    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260" width="400" height="260">'
        "<defs>"
        '<filter id="cviPiiBlur"><feGaussianBlur stdDeviation="8" /></filter>'
        "</defs>"
        f"{background_layer}"
        f'{"".join(overlays)}'
        '<rect x="10" y="230" width="215" height="20" rx="6" fill="#0f172a" fill-opacity="0.82" />'
        f'<text x="18" y="244" fill="#99f6e4" font-family="sans-serif" font-size="10" font-weight="700">'
        f"CVI Privacy Shield • {faces_blurred} face, {plates_blurred} plate redacted</text>"
        "</svg>"
    )
    blurred_b64 = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    blurred_url = f"data:image/svg+xml;base64,{blurred_b64}"

    return PrivacyBlurResult(
        phash=phash,
        blurred_url=blurred_url,
        faces_blurred=faces_blurred,
        plates_blurred=plates_blurred,
        regions=regions,
        flags=flags,
    )


def evaluate_authenticity(
    db: Session,
    *,
    category: str,
    scanner_mode: str,
    location_source: str,
    regional_text: str,
    exact_lat: float,
    exact_lng: float,
    ward: Ward,
    media_phashes: Iterable[str] = (),
    media_urls: Iterable[str] = (),
    english_translation: str = "",
    exclude_complaint_id: str | None = None,
    privacy_flags: Iterable[str] = (),
) -> dict:
    """Run multi-signal authenticity checks and return score, verdict, flags, and audit breakdown."""
    score = 0.94
    flags: list[str] = list(dict.fromkeys(privacy_flags))
    checks: list[dict] = []

    # 1. Scanner & media provenance
    has_media = bool(list(media_phashes))
    if scanner_mode in {"five_second_scan", "camera_scan"} and has_media:
        checks.append({"check": "media_provenance", "status": "pass", "detail": "Live camera scan frame attached."})
    elif scanner_mode == "photo_upload" and has_media:
        score -= 0.04
        flags.append("uploaded_gallery_photo")
        checks.append({"check": "media_provenance", "status": "warn", "detail": "Gallery photo upload (requires EXIF/pHash check)."})
    else:
        score -= 0.10
        flags.append("manual_fallback_no_photo")
        checks.append({"check": "media_provenance", "status": "warn", "detail": "Submitted without camera scan frame (fallback mode)."})

    # 2. Perceptual hash reuse / cross-ward replay detection
    phashes = [p for p in media_phashes if p]
    reused_match: Complaint | None = None
    near_duplicate_match: Complaint | None = None
    if phashes:
        existing_media = db.scalars(select(ComplaintMedia).where(ComplaintMedia.phash.is_not(None))).all()
        for em in existing_media:
            if exclude_complaint_id and em.complaint_id == exclude_complaint_id:
                continue
            if any(hamming_distance(p, em.phash) <= 4 for p in phashes):
                other_complaint = db.get(Complaint, em.complaint_id)
                if other_complaint is None:
                    continue
                dist_km = haversine_km(exact_lat, exact_lng, other_complaint.exact_lat, other_complaint.exact_lng)
                if dist_km > 0.5 or other_complaint.ward_id != ward.id:
                    reused_match = other_complaint
                    break
                near_duplicate_match = other_complaint

    if reused_match is not None:
        score -= 0.42
        flags.append("reused_or_recycled_media")
        checks.append(
            {
                "check": "phash_replay",
                "status": "fail",
                "detail": f"Image pHash matches distant report {reused_match.id} ({reused_match.ward_id}).",
            }
        )
    elif near_duplicate_match is not None:
        flags.append("near_duplicate_media")
        checks.append(
            {
                "check": "phash_replay",
                "status": "pass",
                "detail": f"Matches nearby report {near_duplicate_match.id}; eligible for duplicate clustering.",
            }
        )
    else:
        checks.append({"check": "phash_replay", "status": "pass", "detail": "No recycled or cross-ward image reuse detected."})

    # 3. Spatial distance from assigned ward centroid
    dist_to_ward_km = haversine_km(exact_lat, exact_lng, ward.center_lat, ward.center_lng)
    if dist_to_ward_km > 25.0:
        score -= 0.25
        flags.append("location_out_of_ward_bounds")
        checks.append(
            {
                "check": "spatial_bounds",
                "status": "fail",
                "detail": f"Coordinates are {dist_to_ward_km:.1f} km from {ward.id} center.",
            }
        )
    else:
        if location_source in {"ward_centroid", "gps_fallback"}:
            score -= 0.04
            flags.append("approximate_location_fallback")
        checks.append(
            {
                "check": "spatial_bounds",
                "status": "pass",
                "detail": f"Within {dist_to_ward_km:.2f} km of {ward.id} ({location_source}).",
            }
        )

    # 4. Text signal & anti-spam heuristic
    cleaned_text = re.sub(r"\s+", " ", regional_text or "").strip().lower()
    is_spammy = len(cleaned_text) < 8 or any(pat in cleaned_text for pat in SPAM_PATTERNS)
    unique_chars = len(set(cleaned_text.replace(" ", "")))
    if is_spammy or unique_chars < 5:
        score -= 0.30
        flags.append("low_signal_text")
        checks.append({"check": "text_signal", "status": "fail", "detail": "Complaint description appears synthetic, repetitive, or too short."})
    else:
        checks.append({"check": "text_signal", "status": "pass", "detail": f"Coherent {category} description ({len(cleaned_text)} chars)."})

    # 5. Gemini Vision photo-vs-complaint semantic matching (when live key active)
    raw_urls = [u for u in media_urls if u]
    if raw_urls:
        vision_match = gemini_verify_complaint_photo(
            raw_urls[0],
            category=category,
            regional_text=regional_text,
            english_translation=english_translation,
        )
        if vision_match is not None:
            obs = vision_match.get("visual_observation") or "Vision inspection completed."
            match_pct = round(vision_match["match_score"] * 100)
            if not vision_match["matches_complaint"] or vision_match["match_score"] < 0.50:
                score -= 0.38
                if "photo_mismatch_with_complaint" not in flags:
                    flags.append("photo_mismatch_with_complaint")
                checks.append(
                    {
                        "check": "gemini_photo_match",
                        "status": "fail",
                        "detail": f"Mismatch ({match_pct}%): detected '{vision_match['detected_category']}'. {obs}",
                    }
                )
            else:
                score = min(0.99, score + 0.04)
                if "ai_vision_verified" not in flags:
                    flags.append("ai_vision_verified")
                checks.append(
                    {
                        "check": "gemini_photo_match",
                        "status": "pass",
                        "detail": f"Photo matches complaint ({match_pct}%): {obs}",
                    }
                )

    clamped = round(max(0.10, min(0.99, score)), 2)
    if clamped >= 0.75:
        verdict = "verified"
    elif clamped >= 0.50:
        verdict = "review_needed"
    else:
        verdict = "flagged"

    return {
        "authenticity_score": clamped,
        "verdict": verdict,
        "flags": flags,
        "checks": checks,
    }


def _are_categories_cluster_compatible(cat_a: str, cat_b: str) -> bool:
    if cat_a == cat_b:
        return True
    road_infra_family = {"damaged_road", "infrastructure_damage", "drainage"}
    return cat_a in road_infra_family and cat_b in road_infra_family


def find_duplicate_cluster_lead(
    db: Session,
    *,
    ward_id: str,
    category: str,
    exact_lat: float,
    exact_lng: float,
    media_phashes: Iterable[str] = (),
    exclude_complaint_id: str | None = None,
    radius_km: float = 0.15,
) -> tuple[Complaint | None, str | None]:
    """Find an existing non-resolved cluster lead within spatial or pHash proximity."""
    candidates = db.scalars(
        select(Complaint)
        .where(
            Complaint.ward_id == ward_id,
            Complaint.status != "Resolved",
        )
        .order_by(Complaint.created_at.asc())
    ).all()

    phashes = [p for p in media_phashes if p]
    phash_map: dict[str, list[str]] = defaultdict(list)
    if phashes:
        media_rows = db.scalars(select(ComplaintMedia).where(ComplaintMedia.phash.is_not(None))).all()
        for m in media_rows:
            if m.phash:
                phash_map[m.complaint_id].append(m.phash)

    best_match: Complaint | None = None
    best_reason: str | None = None
    best_dist = float("inf")

    for cand in candidates:
        if exclude_complaint_id and cand.id == exclude_complaint_id:
            continue
        dist_km = haversine_km(exact_lat, exact_lng, cand.exact_lat, cand.exact_lng)
        same_phash = bool(
            phashes
            and any(hamming_distance(p, existing_p) <= 4 for p in phashes for existing_p in phash_map.get(cand.id, []))
        )

        if same_phash and dist_km <= 0.5:
            root = db.get(Complaint, cand.parent_cluster_id) if cand.parent_cluster_id else cand
            return (root or cand), f"visual_phash_match ({int(dist_km * 1000)}m)"

        if dist_km <= radius_km and _are_categories_cluster_compatible(category, cand.category):
            if dist_km < best_dist:
                best_dist = dist_km
                best_match = cand
                best_reason = f"spatial_proximity ({int(dist_km * 1000)}m, {cand.category})"

    if best_match is None:
        return None, None

    root = db.get(Complaint, best_match.parent_cluster_id) if best_match.parent_cluster_id else best_match
    return (root or best_match), best_reason


def refresh_cluster_priority(db: Session, primary_id: str) -> Complaint | None:
    """Recalculate priority score for a cluster lead based on severity and retained duplicate count."""
    primary = db.get(Complaint, primary_id)
    if primary is None:
        return None
    member_count = len(
        db.scalars(select(Complaint.id).where(Complaint.parent_cluster_id == primary.id)).all()
    )
    base = BASE_PRIORITY_BY_SEVERITY.get(primary.severity, 60)
    primary.priority_score = min(100, base + member_count * 4)
    primary.updated_at = datetime.now(timezone.utc)
    db.add(primary)
    return primary


def merge_complaints_into_cluster(
    db: Session,
    *,
    primary_id: str,
    child_ids: list[str],
    actor: User,
    note: str | None = None,
) -> dict:
    """Merge duplicate complaints under primary_id while retaining every child complaint's ID."""
    primary = db.get(Complaint, primary_id)
    if primary is None:
        raise ValueError(f"Primary complaint '{primary_id}' not found.")

    # Resolve to true cluster root if primary is itself linked
    if primary.parent_cluster_id:
        root = db.get(Complaint, primary.parent_cluster_id)
        if root is not None:
            primary = root

    merged_ids: list[str] = []
    skipped_ids: list[str] = []
    now = datetime.now(timezone.utc)

    for cid in child_ids:
        if cid == primary.id:
            skipped_ids.append(cid)
            continue
        child = db.get(Complaint, cid)
        if child is None:
            skipped_ids.append(cid)
            continue

        # Repoint any sub-children so cluster hierarchy stays flat (depth 1)
        sub_children = db.scalars(select(Complaint).where(Complaint.parent_cluster_id == child.id)).all()
        for sub in sub_children:
            sub.parent_cluster_id = primary.id
            db.add(sub)

        child.parent_cluster_id = primary.id
        child.updated_at = now
        db.add(child)
        merged_ids.append(child.id)

        audit_note = note or f"Merged as duplicate into cluster {primary.id} (ID {child.id} retained)."
        db.add(
            ComplaintHistory(
                complaint_id=child.id,
                old_status=child.status,
                new_status=child.status,
                actor_id=actor.id,
                note=audit_note,
            )
        )

    if merged_ids:
        db.add(
            ComplaintHistory(
                complaint_id=primary.id,
                old_status=primary.status,
                new_status=primary.status,
                actor_id=actor.id,
                note=f"Retained duplicate IDs merged into cluster: {', '.join(merged_ids)}",
            )
        )

    db.flush()
    refresh_cluster_priority(db, primary.id)
    db.commit()
    db.refresh(primary)

    members = db.scalars(
        select(Complaint)
        .where(Complaint.parent_cluster_id == primary.id)
        .order_by(Complaint.created_at.asc())
    ).all()

    return {
        "primary_complaint_id": primary.id,
        "merged_ids": merged_ids,
        "skipped_ids": skipped_ids,
        "retained_member_ids": [primary.id, *[m.id for m in members]],
        "cluster_size": 1 + len(members),
        "updated_priority_score": primary.priority_score,
    }


def unmerge_complaint_from_cluster(
    db: Session,
    *,
    complaint_id: str,
    actor: User,
    note: str | None = None,
) -> dict:
    """Detach a complaint from its parent cluster while retaining its ID and updating cluster priority."""
    complaint = db.get(Complaint, complaint_id)
    if complaint is None:
        raise ValueError(f"Complaint '{complaint_id}' not found.")

    previous_parent_id = complaint.parent_cluster_id
    if not previous_parent_id:
        return {
            "complaint_id": complaint.id,
            "previous_cluster_id": None,
            "detached": False,
        }

    complaint.parent_cluster_id = None
    complaint.updated_at = datetime.now(timezone.utc)
    db.add(complaint)
    db.add(
        ComplaintHistory(
            complaint_id=complaint.id,
            old_status=complaint.status,
            new_status=complaint.status,
            actor_id=actor.id,
            note=note or f"Detached from duplicate cluster {previous_parent_id}.",
        )
    )
    db.flush()
    refresh_cluster_priority(db, previous_parent_id)
    db.commit()

    return {
        "complaint_id": complaint.id,
        "previous_cluster_id": previous_parent_id,
        "detached": True,
    }


def list_duplicate_clusters(db: Session, ward_id: str | None = None) -> dict:
    """Return active merged clusters and spatial/pHash duplicate merge candidates."""
    stmt = select(Complaint).order_by(Complaint.created_at.asc())
    if ward_id:
        stmt = stmt.where(Complaint.ward_id == ward_id)
    complaints = db.scalars(stmt).all()
    by_id = {c.id: c for c in complaints}

    media_rows = db.scalars(select(ComplaintMedia).where(ComplaintMedia.phash.is_not(None))).all()
    phashes_by_complaint: dict[str, list[str]] = defaultdict(list)
    for m in media_rows:
        if m.phash:
            phashes_by_complaint[m.complaint_id].append(m.phash)

    grouped_children: dict[str, list[Complaint]] = defaultdict(list)
    standalone_active: list[Complaint] = []

    for c in complaints:
        if c.parent_cluster_id and c.parent_cluster_id in by_id:
            grouped_children[c.parent_cluster_id].append(c)
        elif not c.parent_cluster_id:
            standalone_active.append(c)

    active_clusters = []
    for lead_id, members in grouped_children.items():
        lead = by_id[lead_id]
        all_members = [lead, *members]
        active_clusters.append(
            {
                "primary_complaint_id": lead.id,
                "ward_id": lead.ward_id,
                "category": lead.category,
                "severity": lead.severity,
                "status": lead.status,
                "priority_score": lead.priority_score,
                "landmarks_text": lead.landmarks_text,
                "cluster_size": len(all_members),
                "retained_ids": [m.id for m in all_members],
                "members": [
                    {
                        "id": m.id,
                        "category": m.category,
                        "severity": m.severity,
                        "status": m.status,
                        "is_primary": m.id == lead.id,
                        "english_translation": m.english_translation,
                        "regional_complaint_text": m.regional_complaint_text,
                        "lat": m.exact_lat,
                        "lng": m.exact_lng,
                        "created_at": m.created_at.isoformat(),
                    }
                    for m in all_members
                ],
            }
        )

    # Detect unmerged candidate pairs within 200m or matching pHash
    candidate_pairs = []
    seen_pairs: set[tuple[str, str]] = set()
    active_leads = [c for c in standalone_active if c.status != "Resolved"]
    for i, a in enumerate(active_leads):
        for b in active_leads[i + 1 :]:
            if a.ward_id != b.ward_id:
                continue
            dist_m = round(haversine_km(a.exact_lat, a.exact_lng, b.exact_lat, b.exact_lng) * 1000)
            phash_match = any(
                hamming_distance(pa, pb) <= 4
                for pa in phashes_by_complaint.get(a.id, [])
                for pb in phashes_by_complaint.get(b.id, [])
            )
            if (dist_m <= 200 and _are_categories_cluster_compatible(a.category, b.category)) or (
                phash_match and dist_m <= 500
            ):
                pair_key = (a.id, b.id)
                if pair_key in seen_pairs:
                    continue
                seen_pairs.add(pair_key)
                reasons = []
                if dist_m <= 200:
                    reasons.append(f"{dist_m}m apart")
                if _are_categories_cluster_compatible(a.category, b.category):
                    reasons.append("compatible category")
                if phash_match:
                    reasons.append("matching media pHash")
                candidate_pairs.append(
                    {
                        "suggested_primary_id": a.id,
                        "candidate_duplicate_id": b.id,
                        "ward_id": a.ward_id,
                        "distance_meters": dist_m,
                        "match_reasons": reasons,
                        "primary_summary": a.english_translation,
                        "duplicate_summary": b.english_translation,
                    }
                )

    return {
        "active_clusters": active_clusters,
        "candidate_pairs": candidate_pairs,
    }


def compute_rog_density(
    db: Session,
    *,
    is_authority: bool,
    ward_id: str | None = None,
) -> dict:
    """Compute Red/Orange/Green (R/O/G) complaint density across wards and spatial hotspots."""
    wards_stmt = select(Ward).order_by(Ward.id)
    if ward_id:
        wards_stmt = wards_stmt.where(Ward.id == ward_id)
    wards = db.scalars(wards_stmt).all()

    complaints = db.scalars(select(Complaint)).all()
    alerts = db.scalars(select(PredictiveAlert)).all()
    assets = db.scalars(select(InfrastructureAsset)).all()

    alerts_by_ward = {a.ward_id: a for a in alerts}
    assets_by_ward: dict[str, list[InfrastructureAsset]] = defaultdict(list)
    for asset in assets:
        assets_by_ward[asset.ward_id].append(asset)

    complaints_by_ward: dict[str, list[Complaint]] = defaultdict(list)
    for c in complaints:
        complaints_by_ward[c.ward_id].append(c)

    ward_summaries = []
    rog_counts = Counter({"red": 0, "orange": 0, "green": 0})

    for w in wards:
        w_complaints = complaints_by_ward.get(w.id, [])
        active = [c for c in w_complaints if c.status != "Resolved"]
        critical_high = [c for c in active if c.severity in {"critical", "high"}]
        critical_count = sum(1 for c in active if c.severity == "critical")
        cluster_members = [c for c in active if c.parent_cluster_id is not None]
        flagged = [c for c in w_complaints if c.authenticity_score < 0.70 or "reused_or_recycled_media" in (c.authenticity_flags or [])]

        severity_load = sum(SEVERITY_WEIGHTS.get(c.severity, 6) for c in active)
        alert = alerts_by_ward.get(w.id)
        predictive_risk = alert.risk_level if alert else "green"
        predictive_bonus = {"red": 18, "orange": 9, "green": 0}.get(predictive_risk, 0)

        w_assets = assets_by_ward.get(w.id, [])
        min_condition = min((a.condition_score for a in w_assets), default=75)
        asset_bonus = round(max(0, 65 - min_condition) * 0.35)

        density_score = min(100, severity_load + len(cluster_members) * 8 + predictive_bonus + asset_bonus)

        if density_score >= 60 or (critical_count >= 1 and len(active) >= 2) or (predictive_risk == "red" and len(active) >= 1):
            density_level = "red"
        elif density_score >= 32 or len(active) >= 2 or predictive_risk == "orange":
            density_level = "orange"
        else:
            density_level = "green"

        rog_counts[density_level] += 1

        # Build hotspot zones grouped by cluster root or spatial bucket
        hotspot_groups: dict[str, list[Complaint]] = defaultdict(list)
        for c in active:
            group_key = c.parent_cluster_id or c.id
            hotspot_groups[group_key].append(c)

        hotspots = []
        for root_id, items in hotspot_groups.items():
            lead = next((x for x in items if x.id == root_id), items[0])
            hs_weight = sum(SEVERITY_WEIGHTS.get(x.severity, 6) for x in items) + max(0, len(items) - 1) * 8
            if hs_weight >= 22 or any(x.severity == "critical" for x in items):
                hs_level = "red"
            elif hs_weight >= 12 or len(items) >= 2:
                hs_level = "orange"
            else:
                hs_level = "green"

            hotspot_entry: dict = {
                "cluster_id": root_id,
                "risk_level": hs_level,
                "category": lead.category,
                "complaint_count": len(items),
                "lat": lead.exact_lat if is_authority else lead.approx_lat,
                "lng": lead.exact_lng if is_authority else lead.approx_lng,
                "location_precision": "exact" if is_authority else "approximate",
                "landmarks_text": lead.landmarks_text,
            }
            if is_authority:
                hotspot_entry["retained_complaint_ids"] = [x.id for x in items]
            hotspots.append(hotspot_entry)

        avg_auth = (
            round(sum(c.authenticity_score for c in w_complaints) / len(w_complaints), 2)
            if w_complaints
            else 1.0
        )

        ward_entry: dict = {
            "ward_id": w.id,
            "ward_name": w.name,
            "city": w.city,
            "center_lat": w.center_lat,
            "center_lng": w.center_lng,
            "density_level": density_level,
            "density_score": density_score,
            "active_complaints": len(active),
            "total_complaints": len(w_complaints),
            "critical_high_count": len(critical_high),
            "duplicate_cluster_count": len(cluster_members),
            "predictive_risk_level": predictive_risk,
            "category_breakdown": dict(Counter(c.category for c in active)),
            "hotspots": hotspots,
        }
        if is_authority:
            ward_entry["avg_authenticity_score"] = avg_auth
            ward_entry["flagged_count"] = len(flagged)

        ward_summaries.append(ward_entry)

    return {
        "summary": {
            "total_wards": len(ward_summaries),
            "red_wards": rog_counts["red"],
            "orange_wards": rog_counts["orange"],
            "green_wards": rog_counts["green"],
        },
        "wards": ward_summaries,
    }


def process_submission_triage(
    db: Session,
    *,
    complaint: Complaint,
    ward: Ward,
    media_urls: list[str],
    actor_id: str,
) -> dict:
    """Apply Phase 3 privacy blurring, pHash + authenticity scoring, and duplicate clustering on submit."""
    phashes: list[str] = []
    privacy_flags: list[str] = []
    faces_redacted = 0
    plates_redacted = 0

    for raw_url in media_urls:
        if not raw_url or len(raw_url.strip()) < 24:
            continue
        blur = apply_privacy_blur(raw_url, category=complaint.category)
        phashes.append(blur.phash)
        privacy_flags.extend(blur.flags)
        faces_redacted += blur.faces_blurred
        plates_redacted += blur.plates_blurred
        db.add(
            ComplaintMedia(
                complaint_id=complaint.id,
                media_type="scan_photo",
                raw_url=raw_url,
                blurred_url=blur.blurred_url,
                phash=blur.phash,
            )
        )

    db.flush()

    auth_result = evaluate_authenticity(
        db,
        category=complaint.category,
        scanner_mode=complaint.scanner_mode,
        location_source=complaint.location_source,
        regional_text=complaint.regional_complaint_text,
        exact_lat=complaint.exact_lat,
        exact_lng=complaint.exact_lng,
        ward=ward,
        media_phashes=phashes,
        media_urls=[u for u in media_urls if u and len(u.strip()) >= 24],
        english_translation=complaint.english_translation,
        exclude_complaint_id=complaint.id,
        privacy_flags=privacy_flags,
    )
    complaint.authenticity_score = auth_result["authenticity_score"]
    complaint.authenticity_flags = auth_result["flags"]

    cluster_lead, cluster_reason = find_duplicate_cluster_lead(
        db,
        ward_id=ward.id,
        category=complaint.category,
        exact_lat=complaint.exact_lat,
        exact_lng=complaint.exact_lng,
        media_phashes=phashes,
        exclude_complaint_id=complaint.id,
    )
    if cluster_lead is not None:
        complaint.parent_cluster_id = cluster_lead.id
        db.add(
            ComplaintHistory(
                complaint_id=complaint.id,
                old_status=complaint.status,
                new_status=complaint.status,
                actor_id=actor_id,
                note=f"Auto-clustered under {cluster_lead.id} ({cluster_reason}); original ID {complaint.id} retained.",
            )
        )
        db.add(
            ComplaintHistory(
                complaint_id=cluster_lead.id,
                old_status=cluster_lead.status,
                new_status=cluster_lead.status,
                actor_id=actor_id,
                note=f"Linked duplicate report {complaint.id} ({cluster_reason}); ID retained.",
            )
        )
        refresh_cluster_priority(db, cluster_lead.id)

    db.add(complaint)

    return {
        "authenticity": auth_result,
        "privacy_blur": {
            "media_processed": len(phashes),
            "faces_blurred": faces_redacted,
            "plates_blurred": plates_redacted,
            "phashes": phashes,
        },
        "clustered_under_id": cluster_lead.id if cluster_lead else None,
        "cluster_reason": cluster_reason,
    }


def triage_existing_complaint(
    db: Session,
    *,
    complaint: Complaint,
    actor: User,
    redact_faces: bool = True,
    redact_plates: bool = True,
    override_verdict: str | None = None,
    override_note: str | None = None,
) -> dict:
    """Re-run authenticity evaluation and face/plate privacy blurring on an existing complaint."""
    ward = db.get(Ward, complaint.ward_id)
    if ward is None:
        raise ValueError(f"Ward '{complaint.ward_id}' not found.")

    media_rows = db.scalars(
        select(ComplaintMedia)
        .where(ComplaintMedia.complaint_id == complaint.id)
        .order_by(ComplaintMedia.created_at.asc())
    ).all()

    phashes: list[str] = []
    privacy_flags: list[str] = []
    faces_total = 0
    plates_total = 0

    for media in media_rows:
        if media.media_type in {"scan_photo", "resolution_photo"}:
            blur = apply_privacy_blur(
                media.raw_url,
                category=complaint.category,
                redact_faces=redact_faces,
                redact_plates=redact_plates,
            )
            media.blurred_url = blur.blurred_url
            media.phash = blur.phash
            db.add(media)
            phashes.append(blur.phash)
            privacy_flags.extend(blur.flags)
            faces_total += blur.faces_blurred
            plates_total += blur.plates_blurred

    auth_result = evaluate_authenticity(
        db,
        category=complaint.category,
        scanner_mode=complaint.scanner_mode,
        location_source=complaint.location_source,
        regional_text=complaint.regional_complaint_text,
        exact_lat=complaint.exact_lat,
        exact_lng=complaint.exact_lng,
        ward=ward,
        media_phashes=phashes,
        media_urls=[m.raw_url for m in media_rows if m.media_type == "scan_photo"],
        english_translation=complaint.english_translation,
        exclude_complaint_id=complaint.id,
        privacy_flags=privacy_flags,
    )

    if override_verdict == "verified":
        auth_result["authenticity_score"] = max(0.90, auth_result["authenticity_score"])
        auth_result["verdict"] = "verified"
        if "officer_verified" not in auth_result["flags"]:
            auth_result["flags"].append("officer_verified")
    elif override_verdict == "flagged":
        auth_result["authenticity_score"] = min(0.35, auth_result["authenticity_score"])
        auth_result["verdict"] = "flagged"
        if "officer_flagged_suspect" not in auth_result["flags"]:
            auth_result["flags"].append("officer_flagged_suspect")

    complaint.authenticity_score = auth_result["authenticity_score"]
    complaint.authenticity_flags = auth_result["flags"]
    complaint.updated_at = datetime.now(timezone.utc)
    db.add(complaint)

    note = override_note or (
        f"Phase 3 triage executed ({auth_result['verdict']}, score={complaint.authenticity_score}, "
        f"faces_blurred={faces_total}, plates_blurred={plates_total})."
    )
    db.add(
        ComplaintHistory(
            complaint_id=complaint.id,
            old_status=complaint.status,
            new_status=complaint.status,
            actor_id=actor.id,
            note=note,
        )
    )
    db.commit()
    db.refresh(complaint)

    return {
        "complaint_id": complaint.id,
        "authenticity_score": complaint.authenticity_score,
        "verdict": auth_result["verdict"],
        "flags": complaint.authenticity_flags,
        "checks": auth_result["checks"],
        "privacy_blur": {
            "media_count": len(media_rows),
            "faces_blurred": faces_total,
            "plates_blurred": plates_total,
            "phashes": phashes,
        },
    }
