"""Phase 7 Citizen Rewards service: milestone progression, ledger awarding, and privacy-safe leaderboard."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import Complaint, RewardLedger, User

MILESTONES: list[dict] = [
    {
        "id": "civic_starter",
        "name": "Civic Starter",
        "target_points": 0,
        "badge": "Sprout",
        "perk": "Verified neighborhood reporter access",
    },
    {
        "id": "civic_sentinel",
        "name": "Civic Sentinel",
        "target_points": 100,
        "badge": "Shield",
        "perk": "Priority ward alert badge & sentinel status",
    },
    {
        "id": "neighborhood_guardian",
        "name": "Neighborhood Guardian",
        "target_points": 250,
        "badge": "Star",
        "perk": "Featured in ward monthly civic digest",
    },
    {
        "id": "ward_champion",
        "name": "Ward Champion",
        "target_points": 500,
        "badge": "Trophy",
        "perk": "Direct invite to quarterly JMC ward sabha",
    },
    {
        "id": "jaipur_civic_hero",
        "name": "Jaipur Civic Hero",
        "target_points": 1000,
        "badge": "Crown",
        "perk": "Municipal Mayor Civic Appreciation Certificate",
    },
]


def compute_milestone_progress(total_points: int) -> dict:
    current_tier = MILESTONES[0]
    next_milestone = None

    for m in MILESTONES:
        if total_points >= m["target_points"]:
            current_tier = m
        elif next_milestone is None:
            next_milestone = m

    if next_milestone is None:
        progress_pct = 100
        points_to_next = 0
    else:
        span = max(1, next_milestone["target_points"] - current_tier["target_points"])
        gained = max(0, total_points - current_tier["target_points"])
        progress_pct = min(100, round((gained / span) * 100))
        points_to_next = max(0, next_milestone["target_points"] - total_points)

    milestones_view = [
        {
            **m,
            "unlocked": total_points >= m["target_points"],
        }
        for m in MILESTONES
    ]

    return {
        "current_tier": current_tier,
        "next_milestone": next_milestone,
        "progress_pct": progress_pct,
        "points_to_next": points_to_next,
        "milestones": milestones_view,
    }


def award_citizen_points(
    db: Session,
    user: User,
    complaint_id: str | None,
    points_delta: int,
    reason: str,
) -> str | None:
    """Award points to a citizen and detect any newly unlocked milestone."""
    if user.role != "citizen" or points_delta <= 0:
        return None

    previous_points = user.reward_points
    new_points = previous_points + points_delta
    user.reward_points = new_points
    db.add(user)

    newly_unlocked: str | None = None
    for m in MILESTONES:
        if m["target_points"] > 0 and previous_points < m["target_points"] <= new_points:
            newly_unlocked = m["name"]

    db.add(
        RewardLedger(
            citizen_id=user.id,
            complaint_id=complaint_id,
            points_delta=points_delta,
            reason=reason,
            milestone_unlocked=newly_unlocked,
        )
    )
    return newly_unlocked


def mask_display_name(full_name: str) -> str:
    parts = [p for p in full_name.strip().split() if p]
    if not parts:
        return "Citizen"
    if len(parts) == 1:
        return parts[0]
    return f"{parts[0]} {parts[-1][0].upper()}."


def build_rewards_profile(db: Session, current_user: User) -> dict:
    progress = compute_milestone_progress(current_user.reward_points)

    ledger_entries = db.scalars(
        select(RewardLedger)
        .where(RewardLedger.citizen_id == current_user.id)
        .order_by(RewardLedger.created_at.desc())
    ).all()

    user_complaints = db.scalars(
        select(Complaint).where(Complaint.citizen_id == current_user.id)
    ).all()
    resolved_count = sum(1 for c in user_complaints if c.status == "Resolved")

    # Privacy-safe ward leaderboard (citizens only, masked names, no email/PII)
    citizens = db.scalars(
        select(User)
        .where(User.role == "citizen")
        .order_by(User.reward_points.desc(), User.created_at.asc())
    ).all()

    leaderboard = []
    my_rank = 1
    for idx, person in enumerate(citizens, start=1):
        is_me = person.id == current_user.id
        if is_me:
            my_rank = idx
        tier = compute_milestone_progress(person.reward_points)["current_tier"]["name"]
        leaderboard.append(
            {
                "rank": idx,
                "display_name": mask_display_name(person.full_name),
                "ward_id": person.ward_id,
                "reward_points": person.reward_points,
                "tier_name": tier,
                "is_current_user": is_me,
            }
        )

    return {
        "user": {
            "id": current_user.id,
            "full_name": current_user.full_name,
            "ward_id": current_user.ward_id,
            "preferred_language": current_user.preferred_language,
        },
        "total_points": current_user.reward_points,
        "current_tier": progress["current_tier"],
        "next_milestone": progress["next_milestone"],
        "progress_pct": progress["progress_pct"],
        "points_to_next": progress["points_to_next"],
        "milestones": progress["milestones"],
        "stats": {
            "total_reports": len(user_complaints),
            "resolved_reports": resolved_count,
            "ledger_events": len(ledger_entries),
            "rank": my_rank,
            "total_citizens": len(citizens),
        },
        "history": [
            {
                "id": e.id,
                "complaint_id": e.complaint_id,
                "points_delta": e.points_delta,
                "reason": e.reason,
                "milestone_unlocked": e.milestone_unlocked,
                "created_at": e.created_at.isoformat(),
            }
            for e in ledger_entries
        ],
        "leaderboard": leaderboard[:10],
    }
