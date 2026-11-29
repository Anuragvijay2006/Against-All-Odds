import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class Ward(Base):
    __tablename__ = "wards"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    city: Mapped[str] = mapped_column(String(80), nullable=False)
    state: Mapped[str] = mapped_column(String(80), nullable=False)
    center_lat: Mapped[float] = mapped_column(Float, nullable=False)
    center_lng: Mapped[float] = mapped_column(Float, nullable=False)
    population: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    email: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    role: Mapped[str] = mapped_column(String(24), nullable=False, default="citizen")
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    preferred_language: Mapped[str] = mapped_column(String(16), nullable=False, default="hi")
    ward_id: Mapped[str | None] = mapped_column(String(32), ForeignKey("wards.id"), nullable=True)
    department: Mapped[str | None] = mapped_column(String(80), nullable=True)
    reward_points: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class InfrastructureAsset(Base):
    __tablename__ = "infrastructure_assets"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    ward_id: Mapped[str] = mapped_column(String(32), ForeignKey("wards.id"), nullable=False)
    asset_type: Mapped[str] = mapped_column(String(48), nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    condition_score: Mapped[int] = mapped_column(Integer, nullable=False, default=70)
    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lng: Mapped[float] = mapped_column(Float, nullable=False)


class Complaint(Base):
    __tablename__ = "complaints"
    __table_args__ = (
        UniqueConstraint("citizen_id", "client_draft_id", name="uq_complaints_citizen_draft"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    citizen_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    client_draft_id: Mapped[str | None] = mapped_column(String(128), index=True, nullable=True)
    parent_cluster_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    ward_id: Mapped[str] = mapped_column(String(32), ForeignKey("wards.id"), nullable=False)
    category: Mapped[str] = mapped_column(String(48), nullable=False)
    severity: Mapped[str] = mapped_column(String(24), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="Submitted")
    priority_score: Mapped[int] = mapped_column(Integer, nullable=False, default=50)

    exact_lat: Mapped[float] = mapped_column(Float, nullable=False)
    exact_lng: Mapped[float] = mapped_column(Float, nullable=False)
    approx_lat: Mapped[float] = mapped_column(Float, nullable=False)
    approx_lng: Mapped[float] = mapped_column(Float, nullable=False)
    location_source: Mapped[str] = mapped_column(String(32), nullable=False, default="gps")
    scanner_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="camera_scan")
    landmarks_text: Mapped[str | None] = mapped_column(String(240), nullable=True)

    language_code: Mapped[str] = mapped_column(String(16), nullable=False, default="hi")
    raw_transcript: Mapped[str | None] = mapped_column(Text, nullable=True)
    corrected_transcript: Mapped[str | None] = mapped_column(Text, nullable=True)
    regional_complaint_text: Mapped[str] = mapped_column(Text, nullable=False)
    english_translation: Mapped[str] = mapped_column(Text, nullable=False)

    authenticity_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.95)
    authenticity_flags: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    damage_origin_hypothesis: Mapped[str | None] = mapped_column(Text, nullable=True)
    safety_precautions: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)

    assigned_department: Mapped[str | None] = mapped_column(String(80), nullable=True)
    assigned_officer_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    history: Mapped[list["ComplaintHistory"]] = relationship(
        back_populates="complaint",
        cascade="all, delete-orphan",
    )


class ComplaintMedia(Base):
    __tablename__ = "complaint_media"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    complaint_id: Mapped[str] = mapped_column(String(32), ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False)
    media_type: Mapped[str] = mapped_column(String(24), nullable=False)
    raw_url: Mapped[str] = mapped_column(Text, nullable=False)
    blurred_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    phash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ComplaintHistory(Base):
    __tablename__ = "complaint_history"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    complaint_id: Mapped[str] = mapped_column(String(32), ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False)
    old_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    new_status: Mapped[str] = mapped_column(String(24), nullable=False)
    actor_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    complaint: Mapped["Complaint"] = relationship(back_populates="history")


class PredictiveAlert(Base):
    __tablename__ = "predictive_alerts"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    ward_id: Mapped[str] = mapped_column(String(32), ForeignKey("wards.id"), nullable=False)
    risk_level: Mapped[str] = mapped_column(String(16), nullable=False)
    predicted_issue: Mapped[str] = mapped_column(String(160), nullable=False)
    failure_chain: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    weather_trigger: Mapped[str | None] = mapped_column(String(120), nullable=True)
    confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.8)
    valid_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class RewardLedger(Base):
    __tablename__ = "reward_ledger"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    citizen_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    complaint_id: Mapped[str | None] = mapped_column(String(32), ForeignKey("complaints.id"), nullable=True)
    points_delta: Mapped[int] = mapped_column(Integer, nullable=False)
    reason: Mapped[str] = mapped_column(String(200), nullable=False)
    milestone_unlocked: Mapped[str | None] = mapped_column(String(80), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ResolutionFeedbackCall(Base):
    __tablename__ = "resolution_feedback_calls"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    complaint_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True
    )
    citizen_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    language_code: Mapped[str] = mapped_column(String(16), nullable=False, default="hi")
    call_provider: Mapped[str] = mapped_column(String(32), nullable=False, default="mock_exotel")
    call_status: Mapped[str] = mapped_column(String(24), nullable=False, default="queued")
    prompt_script: Mapped[str] = mapped_column(Text, nullable=False)
    dtmf_or_voice_reply: Mapped[str | None] = mapped_column(String(120), nullable=True)
    citizen_satisfied: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    rating: Mapped[int | None] = mapped_column(Integer, nullable=True)
    auto_reopened: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
