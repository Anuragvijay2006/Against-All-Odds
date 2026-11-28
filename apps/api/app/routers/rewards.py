from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.security import require_roles
from app.db.models import User
from app.db.session import get_db
from app.services.rewards import build_rewards_profile

router = APIRouter(prefix="/api/v1/rewards", tags=["rewards"])


@router.get("/profile")
def get_citizen_rewards_profile(
    current_user: User = Depends(require_roles("citizen")),
    db: Session = Depends(get_db),
) -> dict:
    """Return full Citizen Rewards Profile: tier, milestones, ledger history, and privacy-safe leaderboard."""
    return build_rewards_profile(db, current_user)
