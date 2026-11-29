from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.models import User
from app.db.session import get_db
from app.services.civic_map import (
    build_map_layers,
    build_map_voice_summary,
    reverse_geocode_location,
)

router = APIRouter(prefix="/api/v1/map", tags=["phase4-civic-map"])


@router.get("/layers")
def get_map_layers(
    ward_id: str | None = Query(default=None),
    category: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Role-aware interactive map layers (Citizen approx zones vs Authority exact/heatmap/clusters)."""
    return build_map_layers(
        db,
        current_user=current_user,
        ward_id=ward_id,
        category=category,
        status_filter=status_filter,
    )


@router.get("/voice-summary")
def get_map_voice_summary(
    ward_id: str | None = Query(default=None),
    language_code: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Localized voice briefing for the Citizen Interactive Civic Map."""
    return build_map_voice_summary(
        db,
        current_user=current_user,
        ward_id=ward_id,
        language_code=language_code,
    )


@router.get("/reverse-geocode")
def reverse_geocode(
    lat: float = Query(ge=-90.0, le=90.0),
    lng: float = Query(ge=-180.0, le=180.0),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Resolve dropped map pin coordinates to nearest Jaipur ward and landmark."""
    return reverse_geocode_location(db, lat=lat, lng=lng)
