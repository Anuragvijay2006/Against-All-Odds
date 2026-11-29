from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.models import (
    Complaint,
    ComplaintHistory,
    InfrastructureAsset,
    PredictiveAlert,
    ResolutionFeedbackCall,
    RewardLedger,
    User,
    Ward,
)


def seed_initial_data(db: Session) -> None:
    """Populate realistic Indian ward, user, complaint, and risk-alert data if empty."""
    existing_ward = db.scalar(select(Ward).limit(1))
    if existing_ward is not None:
        return

    now = datetime.now(timezone.utc)

    wards = [
        Ward(
            id="WARD-JPR-14",
            name="Ward 14 - Johari Bazaar",
            city="Jaipur",
            state="Rajasthan",
            center_lat=26.9189,
            center_lng=75.8266,
            population=48500,
        ),
        Ward(
            id="WARD-JPR-18",
            name="Ward 18 - Malviya Nagar",
            city="Jaipur",
            state="Rajasthan",
            center_lat=26.8549,
            center_lng=75.8243,
            population=62100,
        ),
        Ward(
            id="WARD-JPR-22",
            name="Ward 22 - Mansarovar",
            city="Jaipur",
            state="Rajasthan",
            center_lat=26.8705,
            center_lng=75.7586,
            population=74000,
        ),
        Ward(
            id="WARD-JPR-09",
            name="Ward 09 - MI Road & Panch Batti",
            city="Jaipur",
            state="Rajasthan",
            center_lat=26.9154,
            center_lng=75.8058,
            population=51200,
        ),
    ]
    db.add_all(wards)
    db.flush()

    citizen = User(
        id="11111111-1111-4111-8111-111111111111",
        email="citizen@cvi.in",
        full_name="Aarav Sharma",
        role="citizen",
        password_hash=hash_password("citizen123"),
        preferred_language="hi",
        ward_id="WARD-JPR-14",
        reward_points=140,
    )
    citizen_raj = User(
        id="11111111-1111-4111-8111-222222222222",
        email="meera@cvi.in",
        full_name="Meera Rathore",
        role="citizen",
        password_hash=hash_password("citizen123"),
        preferred_language="raj",
        ward_id="WARD-JPR-18",
        reward_points=95,
    )
    officer = User(
        id="22222222-2222-4222-8222-111111111111",
        email="officer@cvi.in",
        full_name="Rajesh Verma (JMC Engineer)",
        role="authority",
        password_hash=hash_password("authority123"),
        preferred_language="en",
        ward_id="WARD-JPR-14",
        department="Roads & Drainage",
        reward_points=0,
    )
    db.add_all([citizen, citizen_raj, officer])
    db.flush()

    assets = [
        InfrastructureAsset(
            id="ASSET-RD-1401",
            ward_id="WARD-JPR-14",
            asset_type="road_segment",
            name="Badi Chaupar - Johari Bazaar Main Arterial",
            condition_score=44,
            lat=26.9212,
            lng=75.8269,
        ),
        InfrastructureAsset(
            id="ASSET-DR-1802",
            ward_id="WARD-JPR-18",
            asset_type="storm_drain",
            name="Gaurav Tower Nala Culvert #4",
            condition_score=38,
            lat=26.8542,
            lng=75.8051,
        ),
        InfrastructureAsset(
            id="ASSET-WL-2203",
            ward_id="WARD-JPR-22",
            asset_type="water_main",
            name="Madhyam Marg 200mm Distribution Line",
            condition_score=52,
            lat=26.8689,
            lng=75.7618,
        ),
        InfrastructureAsset(
            id="ASSET-SL-0904",
            ward_id="WARD-JPR-09",
            asset_type="streetlight_feeder",
            name="Panch Batti Circle Feeder Pillar B",
            condition_score=65,
            lat=26.9158,
            lng=75.8065,
        ),
    ]
    db.add_all(assets)

    sample_complaints = [
        Complaint(
            id="CVI-2026-0101",
            citizen_id=citizen.id,
            ward_id="WARD-JPR-14",
            category="damaged_road",
            severity="high",
            status="In Progress",
            priority_score=86,
            exact_lat=26.9204,
            exact_lng=75.8261,
            approx_lat=26.921,
            approx_lng=75.827,
            landmarks_text="Near Sanganeri Gate Petrol Pump, Johari Bazaar",
            language_code="hi",
            raw_transcript="संगानेरी गेट पंप के पास सड़क बहुत टूट गई है और पानी भर गया है, गाड़ियां फंस रही हैं।",
            corrected_transcript="सांगानेरी गेट पेट्रोल पंप के पास सड़क बहुत टूट गई है और पानी भर गया है, गाड़ियाँ फँस रही हैं।",
            regional_complaint_text="सांगानेरी गेट पेट्रोल पंप के पास मुख्य सड़क पर गहरा गड्ढा और जलभराव है, जिससे दुपहिया और चारपहिया वाहनों को खतरा हो रहा है।",
            english_translation="Deep pothole and waterlogging on the main road near Sanganeri Gate Petrol Pump, posing a hazard to two-wheelers and cars.",
            authenticity_score=0.97,
            authenticity_flags=[],
            damage_origin_hypothesis="Sub-surface moisture seepage from adjoining blocked drain weakened asphalt base.",
            safety_precautions=["Avoid driving through standing water over the pothole.", "Use the left service lane after dusk."],
            assigned_department="Roads & Drainage",
            assigned_officer_id=officer.id,
            created_at=now - timedelta(days=2),
            updated_at=now - timedelta(hours=8),
        ),
        Complaint(
            id="CVI-2026-0102",
            citizen_id=citizen_raj.id,
            ward_id="WARD-JPR-18",
            category="drainage",
            severity="critical",
            status="Assigned",
            priority_score=94,
            exact_lat=26.8546,
            exact_lng=75.8054,
            approx_lat=26.855,
            approx_lng=75.806,
            landmarks_text="Opposite Gaurav Tower Bus Stop, Malviya Nagar",
            language_code="raj",
            raw_transcript="गौरव टावर कनै नाली पूरी जाम पड़ी है, गंदो पाणी सड़क माथे बह रयो है और बदबू आवे है।",
            corrected_transcript="गौरव टावर कनै नाली पूरी जाम पड़ी है, गंदो पाणी सड़क माथे बह रयो है और बदबू आवे है।",
            regional_complaint_text="गौरव टावर बस स्टॉप के सामे मुख्य नाली कचरा और गाद सूं पूरी जाम है। गंदो पाणी सड़क पर आ रयो है, जीसूं बीमारी फैलबा रो खतरो है।",
            english_translation="Main storm drain opposite Gaurav Tower Bus Stop is completely blocked with silt and waste; sewage water is overflowing onto the road.",
            authenticity_score=0.96,
            authenticity_flags=[],
            damage_origin_hypothesis="Plastic waste accumulation at culvert grate #4 combined with pre-monsoon silt buildup.",
            safety_precautions=["Keep children away from overflowing sewage water.", "Do not step near the open drain grating."],
            assigned_department="Sanitation & Drainage",
            assigned_officer_id=officer.id,
            created_at=now - timedelta(days=1),
            updated_at=now - timedelta(hours=3),
        ),
        Complaint(
            id="CVI-2026-0103",
            citizen_id=citizen.id,
            ward_id="WARD-JPR-22",
            category="water_leak",
            severity="high",
            status="Under Review",
            priority_score=81,
            exact_lat=26.8691,
            exact_lng=75.7619,
            approx_lat=26.870,
            approx_lng=75.762,
            landmarks_text="Madhyam Marg Sector 7 Crossing, Mansarovar",
            language_code="hinglish",
            raw_transcript="Madhyam Marg Sector 7 cross ke paas subah se main pipeline leak ho rahi hai, bahut paani waste ho raha hai.",
            corrected_transcript="Madhyam Marg Sector 7 crossing ke paas subah se main pipeline leak ho rahi hai, bahut paani waste ho raha hai.",
            regional_complaint_text="Madhyam Marg Sector 7 crossing ke paas subah se peene ke paani ki main pipeline leak ho rahi hai. Road par paani beh raha hai aur pressure kam ho gaya hai.",
            english_translation="Potable water main pipeline has been leaking since morning near Madhyam Marg Sector 7 crossing, causing water wastage and low pressure.",
            authenticity_score=0.94,
            authenticity_flags=[],
            damage_origin_hypothesis="Joint gasket failure on 200mm distribution main under heavy traffic vibration.",
            safety_precautions=["Watch out for slippery wet asphalt near the crossing."],
            assigned_department="PHED Water Supply",
            created_at=now - timedelta(hours=14),
            updated_at=now - timedelta(hours=6),
        ),
        Complaint(
            id="CVI-2026-0104",
            citizen_id=citizen_raj.id,
            ward_id="WARD-JPR-09",
            category="broken_streetlight",
            severity="moderate",
            status="Submitted",
            priority_score=64,
            exact_lat=26.9159,
            exact_lng=75.8062,
            approx_lat=26.916,
            approx_lng=75.807,
            landmarks_text="Near Panch Batti Circle Pedestrian Crossing, MI Road",
            language_code="en",
            raw_transcript="Three streetlights near Panch Batti crossing have been off for two nights, making the crosswalk unsafe.",
            corrected_transcript="Three streetlights near Panch Batti crossing have been off for two nights, making the crosswalk unsafe.",
            regional_complaint_text="Three consecutive streetlights near Panch Batti Circle pedestrian crossing on MI Road have remained non-functional for two nights, creating a safety hazard.",
            english_translation="Three consecutive streetlights near Panch Batti Circle pedestrian crossing on MI Road have remained non-functional for two nights.",
            authenticity_score=0.92,
            authenticity_flags=[],
            damage_origin_hypothesis="Tripped feeder pillar MCB or moisture ingress in pole junction box.",
            safety_precautions=["Do not touch exposed wiring at the pole base.", "Use reflective visibility when crossing after dark."],
            assigned_department="Electrical Maintenance",
            created_at=now - timedelta(hours=5),
            updated_at=now - timedelta(hours=5),
        ),
        Complaint(
            id="CVI-2026-0105",
            citizen_id=citizen.id,
            ward_id="WARD-JPR-14",
            category="garbage",
            severity="moderate",
            status="Resolved",
            priority_score=58,
            exact_lat=26.9178,
            exact_lng=75.8253,
            approx_lat=26.918,
            approx_lng=75.826,
            landmarks_text="Haldiyon Ka Rasta Corner, Johari Bazaar",
            language_code="hi",
            raw_transcript="हल्दियों का रास्ता मोड़ पर तीन दिन से कचरा नहीं उठा है।",
            corrected_transcript="हल्दियों का रास्ता मोड़ पर तीन दिन से कचरा नहीं उठा है।",
            regional_complaint_text="हल्दियों का रास्ता के मोड़ पर तीन दिनों से कचरा संग्रहण नहीं हुआ है, जिससे दुर्गंध और आवारा पशुओं की समस्या बढ़ रही है।",
            english_translation="Garbage has not been collected for three days at the Haldiyon Ka Rasta corner, causing foul smell and stray animal gathering.",
            authenticity_score=0.98,
            authenticity_flags=[],
            damage_origin_hypothesis="Missed morning tipper pickup route during market festival congestion.",
            safety_precautions=["Avoid walking barefoot or letting pets near the waste pile."],
            assigned_department="Sanitation & Drainage",
            assigned_officer_id=officer.id,
            created_at=now - timedelta(days=5),
            updated_at=now - timedelta(days=2),
            resolved_at=now - timedelta(days=2),
        ),
        Complaint(
            id="CVI-2026-0106",
            citizen_id=citizen.id,
            parent_cluster_id="CVI-2026-0101",
            ward_id="WARD-JPR-14",
            category="infrastructure_damage",
            severity="critical",
            status="Under Review",
            priority_score=91,
            exact_lat=26.9206,
            exact_lng=75.8264,
            approx_lat=26.921,
            approx_lng=75.827,
            landmarks_text="30m from Sanganeri Gate Petrol Pump",
            language_code="hi",
            raw_transcript="यहाँ सड़क के किनारे मैनहोल का ढक्कन टूटा हुआ है, रात में कोई गिर सकता है।",
            corrected_transcript="यहाँ सड़क के किनारे मैनहोल का ढक्कन टूटा हुआ है, रात में कोई गिर सकता है।",
            regional_complaint_text="सांगानेरी गेट पेट्रोल पंप से 30 मीटर आगे सड़क किनारे मैनहोल का ढक्कन टूटा हुआ है, जिससे पैदल यात्रियों और वाहनों के गिरने का गंभीर खतरा है।",
            english_translation="Broken manhole cover 30m ahead of Sanganeri Gate Petrol Pump, creating severe fall risk for pedestrians and vehicles.",
            authenticity_score=0.96,
            authenticity_flags=[],
            damage_origin_hypothesis="Overloaded heavy delivery truck cracked precast concrete manhole slab.",
            safety_precautions=["URGENT: Stay at least 2 meters away from the broken manhole rim.", "Place visible warning markers if safe to do so."],
            assigned_department="Roads & Drainage",
            created_at=now - timedelta(hours=10),
            updated_at=now - timedelta(hours=4),
        ),
    ]
    db.add_all(sample_complaints)
    db.flush()

    histories = [
        ComplaintHistory(
            complaint_id="CVI-2026-0101",
            old_status=None,
            new_status="Submitted",
            actor_id=citizen.id,
            note="Submitted via Voice + 5s Scanner",
            created_at=now - timedelta(days=2),
        ),
        ComplaintHistory(
            complaint_id="CVI-2026-0101",
            old_status="Submitted",
            new_status="In Progress",
            actor_id=officer.id,
            note="Patchwork crew dispatched with cold-mix asphalt.",
            created_at=now - timedelta(hours=8),
        ),
        ComplaintHistory(
            complaint_id="CVI-2026-0105",
            old_status="In Progress",
            new_status="Resolved",
            actor_id=officer.id,
            note="Waste cleared and area sanitized; resolution photo uploaded.",
            created_at=now - timedelta(days=2),
        ),
    ]
    db.add_all(histories)

    alerts = [
        PredictiveAlert(
            id="RISK-JPR-01",
            ward_id="WARD-JPR-18",
            risk_level="red",
            predicted_issue="Monsoon Waterlogging & Road Cave-In Chain",
            failure_chain=[
                "Blocked storm culvert #4",
                "Overflow onto Malviya Nagar arterial",
                "Sub-base erosion & pothole expansion",
            ],
            weather_trigger="Heavy rainfall forecast (45mm/24h)",
            confidence=0.89,
            valid_until=now + timedelta(days=4),
        ),
        PredictiveAlert(
            id="RISK-JPR-02",
            ward_id="WARD-JPR-14",
            risk_level="orange",
            predicted_issue="Recurring Pothole & Manhole Slab Failure",
            failure_chain=[
                "Water seepage from choked side drain",
                "Asphalt stripping near Sanganeri Gate",
            ],
            weather_trigger="High traffic load + overnight moisture",
            confidence=0.78,
            valid_until=now + timedelta(days=7),
        ),
        PredictiveAlert(
            id="RISK-JPR-03",
            ward_id="WARD-JPR-09",
            risk_level="green",
            predicted_issue="Low Electrical Feeder Load Risk",
            failure_chain=["Routine feeder inspection due in 14 days"],
            weather_trigger="Clear dry conditions",
            confidence=0.84,
            valid_until=now + timedelta(days=10),
        ),
    ]
    db.add_all(alerts)

    rewards = [
        RewardLedger(
            citizen_id=citizen.id,
            complaint_id="CVI-2026-0105",
            points_delta=80,
            reason="Verified sanitation complaint resolved",
            milestone_unlocked="Civic Sentinel (100+ pts)",
            created_at=now - timedelta(days=2),
        ),
        RewardLedger(
            citizen_id=citizen.id,
            complaint_id="CVI-2026-0101",
            points_delta=60,
            reason="High-authenticity road hazard scan verified",
            milestone_unlocked=None,
            created_at=now - timedelta(days=1),
        ),
    ]
    db.add_all(rewards)

    sample_call = ResolutionFeedbackCall(
        complaint_id="CVI-2026-0105",
        citizen_id=citizen.id,
        language_code="hi",
        call_provider="mock_exotel",
        call_status="queued",
        prompt_script=(
            "नमस्ते! यह सिविक वॉइस इंटेलिजेंस की ओर से सत्यापन कॉल है। आपकी शिकायत CVI-2026-0105 "
            "(कचरे का ढेर, Haldiyon Ka Rasta Corner, Johari Bazaar) को समाधान हो गया चिह्नित किया गया है। "
            "यदि समस्या ठीक हो गई है तो 1 दबाएं; यदि समस्या अभी भी बनी है तो पुनः खोलने के लिए 2 दबाएं।"
        ),
        created_at=now - timedelta(days=1),
    )
    db.add(sample_call)
    db.commit()
