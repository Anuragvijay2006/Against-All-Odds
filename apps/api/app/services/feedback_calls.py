"""Phase 6 Automated Resolution-Feedback Calls service.

Schedules localized automated verification calls (Exotel-compatible or mock_exotel)
when complaints are Resolved, and auto-reopens complaints if citizens report the
issue is still unresolved.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.data.i18n import TRANSLATIONS
from app.db.models import (
    Complaint,
    ComplaintHistory,
    ResolutionFeedbackCall,
    User,
)
from app.services.gemini_ai import (
    gemini_generate_feedback_call_script,
    is_live_gemini_enabled,
)
from app.services.rewards import award_citizen_points
from app.services.voice_scanner import get_speech_locale


def build_feedback_call_script(
    *,
    complaint_id: str,
    category: str,
    landmarks_text: str | None,
    language_code: str,
) -> str:
    """Generate a localized IVR/voice verification script in the citizen's preferred language."""
    lang = language_code if language_code in TRANSLATIONS else "hi"
    cat_label = str(TRANSLATIONS[lang]["categories"].get(category, category))
    place = (landmarks_text or "").strip() or "your area"

    if lang == "hi":
        return (
            f"नमस्ते! यह सिविक वॉइस इंटेलिजेंस की ओर से सत्यापन कॉल है। आपकी शिकायत {complaint_id} "
            f"({cat_label}, {place}) को समाधान हो गया चिह्नित किया गया है। यदि समस्या ठीक हो गई है तो 1 दबाएं या 'हाँ' कहें; "
            f"यदि समस्या अभी भी बनी है तो शिकायत पुनः खोलने के लिए 2 दबाएं।"
        )
    if lang == "raj":
        return (
            f"राम-राम सा! सिविक वॉइस इंटेलिजेंस सूं फोन है। थारी शिकायत {complaint_id} "
            f"({cat_label}, {place}) ठीक होबा रो बतायो गयो है। काम सही हुयो हो तो 1 दबाओ, "
            f"अर नीं सुधरियो हो तो शिकायत फेर खोलबा वास्ते 2 दबाओ।"
        )
    if lang == "hinglish":
        return (
            f"Namaste! Yeh CVI resolution verification call hai. Aapki complaint {complaint_id} "
            f"({cat_label}, {place}) Resolved mark hui hai. Agar issue fix ho gaya hai toh 1 press karein; "
            f"agar abhi bhi problem hai toh reopen karne ke liye 2 press karein."
        )
    if lang == "mr":
        return (
            f"नमस्कार! हा सिव्हिक व्हॉइस इंटेलिजन्सचा पडताळणी कॉल आहे. तुमची तक्रार {complaint_id} "
            f"({cat_label}, {place}) सोडवली म्हणून नोंदवली आहे. काम पूर्ण झाले असल्यास 1 दाबा; "
            f"तक्रार पुन्हा उघडण्यासाठी 2 दाबा."
        )
    if lang == "ta":
        return (
            f"வணக்கம்! சிவில் வாய்ஸ் இன்டலிஜென்ஸ் சரிபார்ப்பு அழைப்பு. உங்கள் புகார் {complaint_id} "
            f"({cat_label}, {place}) தீர்க்கப்பட்டதாக குறிக்கப்பட்டுள்ளது. சரி செய்யப்பட்டிருந்தால் 1 அழுத்தவும்; "
            f"மீண்டும் திறக்க 2 அழுத்தவும்."
        )
    return (
        f"Hello! This is an automated Civic Voice Intelligence check-in. Your report {complaint_id} "
        f"({cat_label} near {place}) has been marked Resolved. Press 1 or say Yes to confirm it is fixed, "
        f"or press 2 to automatically reopen the complaint."
    )


def schedule_resolution_feedback_call(
    db: Session,
    *,
    complaint: Complaint,
    actor: User | None = None,
    force_new: bool = False,
) -> ResolutionFeedbackCall:
    """Queue an automated resolution-feedback call for a Resolved complaint."""
    if complaint.status != "Resolved":
        raise ValueError("Automated resolution-feedback calls can only be triggered for Resolved complaints.")

    if not force_new:
        existing_queued = db.scalar(
            select(ResolutionFeedbackCall).where(
                ResolutionFeedbackCall.complaint_id == complaint.id,
                ResolutionFeedbackCall.call_status == "queued",
            )
        )
        if existing_queued is not None:
            return existing_queued

    citizen = db.get(User, complaint.citizen_id)
    lang = (
        citizen.preferred_language
        if citizen and citizen.preferred_language in TRANSLATIONS
        else complaint.language_code
    )
    settings = get_settings()
    if settings.exotel_api_key.strip():
        provider = "exotel"
    elif is_live_gemini_enabled():
        provider = "gemini_voice_ivr"
    else:
        provider = "mock_exotel"

    script = gemini_generate_feedback_call_script(
        complaint_id=complaint.id,
        category=complaint.category,
        landmarks_text=complaint.landmarks_text,
        language_code=lang,
        english_translation=complaint.english_translation,
    ) or build_feedback_call_script(
        complaint_id=complaint.id,
        category=complaint.category,
        landmarks_text=complaint.landmarks_text,
        language_code=lang,
    )

    call = ResolutionFeedbackCall(
        complaint_id=complaint.id,
        citizen_id=complaint.citizen_id,
        language_code=lang,
        call_provider=provider,
        call_status="queued",
        prompt_script=script,
    )
    db.add(call)
    db.flush()

    db.add(
        ComplaintHistory(
            complaint_id=complaint.id,
            old_status=complaint.status,
            new_status=complaint.status,
            actor_id=actor.id if actor else None,
            note=f"Automated resolution-feedback call queued ({provider}, lang={lang}).",
        )
    )
    return call


def record_feedback_call_response(
    db: Session,
    *,
    call: ResolutionFeedbackCall,
    respondent: User,
    satisfied: bool,
    rating: int | None = None,
    dtmf_or_voice_reply: str | None = None,
    citizen_note: str | None = None,
) -> dict:
    """Process citizen DTMF/voice feedback; auto-reopen complaint if citizen is dissatisfied."""
    complaint = db.get(Complaint, call.complaint_id)
    if complaint is None:
        raise ValueError("Associated complaint not found.")

    if respondent.role == "citizen" and call.citizen_id != respondent.id:
        raise PermissionError("Citizens may only respond to their own verification calls.")

    now = datetime.now(timezone.utc)
    call.citizen_satisfied = satisfied
    call.rating = rating if rating is not None else (5 if satisfied else 1)
    call.dtmf_or_voice_reply = dtmf_or_voice_reply or ("1 (Confirmed Fixed)" if satisfied else "2 (Not Resolved - Reopen)")
    call.completed_at = now

    points_awarded = 0
    auto_reopened = False

    if satisfied:
        call.call_status = "completed"
        call.auto_reopened = False
        citizen = db.get(User, call.citizen_id)
        if citizen and citizen.role == "citizen":
            award_citizen_points(
                db=db,
                user=citizen,
                complaint_id=complaint.id,
                points_delta=10,
                reason="Verified repair via automated resolution-feedback call",
            )
            points_awarded = 10
        db.add(
            ComplaintHistory(
                complaint_id=complaint.id,
                old_status=complaint.status,
                new_status=complaint.status,
                actor_id=respondent.id,
                note=citizen_note or f"Citizen confirmed resolution on feedback call (rating {call.rating}/5).",
            )
        )
    else:
        call.call_status = "reopened_by_citizen"
        call.auto_reopened = True
        auto_reopened = True
        old_status = complaint.status
        complaint.status = "Reopened"
        complaint.resolved_at = None
        complaint.priority_score = min(100, complaint.priority_score + 10)
        complaint.updated_at = now
        db.add(complaint)
        db.add(
            ComplaintHistory(
                complaint_id=complaint.id,
                old_status=old_status,
                new_status="Reopened",
                actor_id=respondent.id,
                note=citizen_note
                or "Auto-reopened via automated resolution-feedback call: citizen reported issue persists.",
            )
        )

    db.add(call)
    db.commit()
    db.refresh(call)
    db.refresh(complaint)

    return {
        "call": serialize_feedback_call(call, complaint),
        "complaint_status": complaint.status,
        "auto_reopened": auto_reopened,
        "citizen_points_awarded": points_awarded,
    }


def serialize_feedback_call(
    call: ResolutionFeedbackCall,
    complaint: Complaint | None = None,
) -> dict:
    return {
        "id": call.id,
        "complaint_id": call.complaint_id,
        "citizen_id": call.citizen_id,
        "ward_id": complaint.ward_id if complaint else None,
        "category": complaint.category if complaint else None,
        "landmarks_text": complaint.landmarks_text if complaint else None,
        "complaint_status": complaint.status if complaint else None,
        "language_code": call.language_code,
        "speech_locale": get_speech_locale(call.language_code),
        "call_provider": call.call_provider,
        "call_status": call.call_status,
        "prompt_script": call.prompt_script,
        "dtmf_or_voice_reply": call.dtmf_or_voice_reply,
        "citizen_satisfied": call.citizen_satisfied,
        "rating": call.rating,
        "auto_reopened": call.auto_reopened,
        "created_at": call.created_at.isoformat(),
        "completed_at": call.completed_at.isoformat() if call.completed_at else None,
    }
