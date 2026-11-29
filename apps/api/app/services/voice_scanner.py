"""Phase 2 mock-safe AI services for the 5-second Problem Scanner and 4-step Voice Flow.

When USE_MOCK_AI=true (default), deterministic local heuristics run without external API keys.
Live Gemini / Sarvam / Whisper providers can plug into these same functions in production.
"""

from dataclasses import dataclass
import hashlib
import re

from app.data.i18n import SUPPORTED_LANGUAGES, TRANSLATIONS
from app.services.gemini_ai import (
    gemini_analyze_scanner_frames,
    gemini_compose_voice_and_translation,
)

CATEGORY_KEYWORDS: dict[str, tuple[str, ...]] = {
    "water_leak": (
        "water",
        "leak",
        "pipe",
        "pipeline",
        "paani",
        "pani",
        "पानी",
        "पाणी",
        "रिसाव",
        "गळती",
        "தண்ணீர்",
    ),
    "drainage": (
        "drain",
        "drainage",
        "sewer",
        "sewage",
        "manhole",
        "naali",
        "nali",
        "नाली",
        "ड्रेनेज",
        "गटार",
        "வடிகால்",
        "overflow",
        "जाम",
    ),
    "garbage": (
        "garbage",
        "trash",
        "waste",
        "kachra",
        "dump",
        "कचरा",
        "कचऱ्याचा",
        "குப்பை",
    ),
    "broken_streetlight": (
        "streetlight",
        "street light",
        "lamp",
        "light",
        "bulb",
        "dark",
        "pole",
        "स्ट्रीटलाइट",
        "रोड लाइट",
        "पथदिवे",
        "தெருவிளக்கு",
    ),
    "infrastructure_damage": (
        "manhole",
        "slab",
        "bridge",
        "railing",
        "wall",
        "collapse",
        "wire",
        "electric",
        "मैनहोल",
        "ढक्कन",
        "खंबा",
        "नुकसान",
        "உள்கட்டமைப்பு",
    ),
    "damaged_road": (
        "road",
        "pothole",
        "pit",
        "crack",
        "asphalt",
        "sadak",
        "gaddha",
        "सड़क",
        "गड्ढा",
        "रस्ता",
        "சாலை",
        "टूटी",
    ),
}

URGENT_KEYWORDS = (
    "urgent",
    "danger",
    "critical",
    "manhole",
    "electric",
    "wire",
    "spark",
    "collapse",
    "children",
    "accident",
    "fall",
    "deep",
    "flood",
    "गिर",
    "खतरा",
    "गंभीर",
    "टूटा",
    "करंट",
    "बिजली",
    "अत्यावश्यक",
)

NOISE_CORRECTIONS: tuple[tuple[str, str], ...] = (
    ("संगानेरी", "सांगानेरी"),
    ("नालि", "नाली"),
    ("गडडा", "गड्ढा"),
    ("पायप", "पाइप"),
    ("स्ट्रीट लाईट", "स्ट्रीटलाइट"),
    ("pothol", "pothole"),
    ("street light", "streetlight"),
    ("paani leke", "paani leak"),
    ("drinage", "drainage"),
    ("garbge", "garbage"),
)

STATE_LABELS: dict[str, dict[str, str]] = {
    "damaged_road": {
        "en": "severely damaged with potholes",
        "hi": "गहरे गड्ढों और जलभराव से क्षतिग्रस्त",
        "raj": "गहरा गड्ढा अर पाणी सूं टूट्योड़ी",
        "hinglish": "gaddhon aur paani bharav se damaged",
        "mr": "खड्ड्यांमुळे अत्यंत खराब झालेला",
        "ta": "குழிகளால் கடுமையாக சேதமடைந்த",
    },
    "drainage": {
        "en": "blocked and overflowing",
        "hi": "पूरी तरह जाम और ओवरफ्लो",
        "raj": "पूरी जाम अर गंदो पाणी बह रयो",
        "hinglish": "poori tarah block aur overflow",
        "mr": "पूर्णपणे तुंबलेली आणि सांडपाणी वाहत",
        "ta": "அடைபட்டு கழிவுநீர் வழிந்தோடும்",
    },
    "garbage": {
        "en": "uncollected and overflowing",
        "hi": "कचरे के ढेर से भरी हुई",
        "raj": "कचरा रो घणो ढेर लाग्योड़ी",
        "hinglish": "kachre ke dher se bhari hui",
        "mr": "कचऱ्याच्या ढिगाऱ्याने भरलेली",
        "ta": "குப்பை தேங்கி துர்நாற்றம் வீசும்",
    },
    "water_leak": {
        "en": "actively leaking potable water",
        "hi": "पाइपलाइन से लगातार पानी का रिसाव",
        "raj": "पाइप सूं लगातार पाणी बह रयो",
        "hinglish": "pipeline se lagatar paani leak",
        "mr": "पाइपलाइनमधून सतत पाणी गळती",
        "ta": "குழாயிலிருந்து தொடர்ந்து தண்ணீர் கசியும்",
    },
    "broken_streetlight": {
        "en": "non-functional and dark at night",
        "hi": "खराब और रात में बंद",
        "raj": "बंद अर अंधारो",
        "hinglish": "kharab aur raat mein band",
        "mr": "बंद असून रात्री अंधार",
        "ta": "பழுதாகி இரவில் இருட்டாக உள்ள",
    },
    "infrastructure_damage": {
        "en": "structurally unsafe and hazardous",
        "hi": "गंभीर रूप से टूटा और खतरनाक",
        "raj": "टूट्योड़ी अर खतरनाक हालत में",
        "hinglish": "toota hua aur unsafe",
        "mr": "गंभीरपणे तुटलेले आणि धोकादायक",
        "ta": "உடைந்து ஆபத்தான நிலையில் உள்ள",
    },
}

ORIGIN_HYPOTHESES: dict[str, str] = {
    "damaged_road": "Sub-surface moisture seepage combined with heavy vehicle axle load weakened asphalt layers.",
    "drainage": "Plastic silt accumulation at culvert grate obstructed storm runoff flow.",
    "garbage": "Missed collection vehicle cycle near high-footfall commercial corner.",
    "water_leak": "Pressurized distribution joint gasket fatigue under road vibration.",
    "broken_streetlight": "Moisture ingress in pole junction box or tripped feeder MCB.",
    "infrastructure_damage": "Structural slab/fixture impact fatigue creating immediate pedestrian hazard.",
}

SAFETY_PRECAUTIONS: dict[str, list[str]] = {
    "damaged_road": [
        "Avoid riding or driving through standing water covering the pothole.",
        "Slow down and keep clear of the damaged road edge after dusk.",
    ],
    "drainage": [
        "Keep children and pets away from overflowing sewage water.",
        "Do not step onto open or weakened drain grates.",
    ],
    "garbage": [
        "Avoid direct contact with accumulated waste and stagnant water.",
        "Stay alert for stray animals around the waste pile.",
    ],
    "water_leak": [
        "Watch out for slippery wet asphalt and localized water pooling.",
        "Stay clear of nearby electric poles or junction boxes.",
    ],
    "broken_streetlight": [
        "Do not touch exposed wiring or open pole covers.",
        "Carry a phone flashlight or wear bright clothing when crossing at night.",
    ],
    "infrastructure_damage": [
        "Stay at least 2 meters away from broken slabs, open manholes, or leaning fixtures.",
        "Warn nearby pedestrians and keep vehicles clear of the edge.",
    ],
}

SLA_HOURS_BY_SEVERITY = {
    "critical": 12,
    "high": 24,
    "moderate": 48,
    "low": 72,
}


@dataclass
class SafetyAlertResult:
    is_urgent: bool
    prefix: str
    precautions: list[str]


def get_speech_locale(language_code: str) -> str:
    for meta in SUPPORTED_LANGUAGES:
        if meta["code"] == language_code:
            return meta["speech_locale"]
    return "hi-IN"


def build_safety_alert(
    category: str,
    severity: str,
    language_code: str,
) -> SafetyAlertResult:
    lang = language_code if language_code in TRANSLATIONS else "en"
    voice_strings = TRANSLATIONS[lang]["voice_flow"]
    is_urgent = severity in {"high", "critical"} or category == "infrastructure_damage"
    prefix = (
        str(voice_strings["safety_urgent_prefix"])
        if is_urgent
        else str(voice_strings["safety_standard_prefix"])
    )
    precautions = list(SAFETY_PRECAUTIONS.get(category, SAFETY_PRECAUTIONS["damaged_road"]))
    if is_urgent and precautions and not precautions[0].startswith("URGENT"):
        precautions[0] = f"URGENT: {precautions[0]}"
    return SafetyAlertResult(is_urgent=is_urgent, prefix=prefix, precautions=precautions)


def analyze_scanner_frames(
    frames: list[str],
    hint_category: str | None,
    language_code: str,
    scan_duration_ms: int = 5000,
) -> dict:
    """Analyze 1-5 captured scanner frames (mock-safe deterministic vision classifier)."""
    valid_frames = [f for f in frames if f and len(f.strip()) >= 24]
    lang = language_code if language_code in TRANSLATIONS else "en"
    categories_dict = TRANSLATIONS[lang]["categories"]

    if not valid_frames and not hint_category:
        safety = build_safety_alert("damaged_road", "moderate", lang)
        return {
            "detected_category": "damaged_road",
            "detected_category_label": categories_dict["damaged_road"],
            "detected_state": STATE_LABELS["damaged_road"].get(lang, STATE_LABELS["damaged_road"]["en"]),
            "severity": "moderate",
            "confidence": 0.35,
            "frames_analyzed": 0,
            "scan_duration_ms": scan_duration_ms,
            "damage_origin_hypothesis": ORIGIN_HYPOTHESES["damaged_road"],
            "safety_alert": {
                "is_urgent": safety.is_urgent,
                "prefix": safety.prefix,
                "precautions": safety.precautions,
            },
            "fallback_recommended": True,
            "fallback_prompt": TRANSLATIONS[lang]["voice_flow"]["scanner_fallback"],
        }

    ordered_cats = list(CATEGORY_KEYWORDS.keys())
    live_vision = gemini_analyze_scanner_frames(valid_frames, lang, hint_category)
    if live_vision is not None:
        detected_category = live_vision["detected_category"]
        severity = live_vision["severity"]
        confidence = live_vision["confidence"]
        detected_state = live_vision["detected_state"]
        hypothesis = live_vision["damage_origin_hypothesis"] or ORIGIN_HYPOTHESES.get(detected_category)
        safety = build_safety_alert(detected_category, severity, lang)
        precautions = live_vision["safety_precautions"] or safety.precautions
        is_civic = live_vision["is_civic_issue"]
        return {
            "detected_category": detected_category,
            "detected_category_label": categories_dict.get(detected_category, detected_category),
            "detected_state": detected_state,
            "severity": severity,
            "confidence": confidence,
            "frames_analyzed": len(valid_frames),
            "scan_duration_ms": scan_duration_ms,
            "damage_origin_hypothesis": hypothesis,
            "visual_summary": live_vision.get("visual_summary"),
            "is_civic_issue": is_civic,
            "ai_provider": "gemini_vision",
            "safety_alert": {
                "is_urgent": safety.is_urgent,
                "prefix": safety.prefix,
                "precautions": precautions,
            },
            "fallback_recommended": (not is_civic) or confidence < 0.55,
            "fallback_prompt": (
                TRANSLATIONS[lang]["voice_flow"]["scanner_fallback"]
                if (not is_civic) or confidence < 0.55
                else None
            ),
        }

    if hint_category and hint_category in ordered_cats:
        detected_category = hint_category
    else:
        digest = hashlib.sha256(valid_frames[0][:256].encode("utf-8", errors="ignore")).digest()
        detected_category = ordered_cats[digest[0] % len(ordered_cats)]

    # Severity scales with frame coverage and structural risk
    if detected_category in {"infrastructure_damage", "drainage"}:
        severity = "high"
    elif len(valid_frames) >= 3:
        severity = "high"
    else:
        severity = "moderate"

    confidence = round(min(0.96, 0.76 + len(valid_frames) * 0.05), 2) if valid_frames else 0.62
    state_map = STATE_LABELS.get(detected_category, STATE_LABELS["damaged_road"])
    detected_state = state_map.get(lang, state_map["en"])
    safety = build_safety_alert(detected_category, severity, lang)

    return {
        "detected_category": detected_category,
        "detected_category_label": categories_dict.get(detected_category, detected_category),
        "detected_state": detected_state,
        "severity": severity,
        "confidence": confidence,
        "frames_analyzed": len(valid_frames),
        "scan_duration_ms": scan_duration_ms,
        "damage_origin_hypothesis": ORIGIN_HYPOTHESES.get(detected_category),
        "safety_alert": {
            "is_urgent": safety.is_urgent,
            "prefix": safety.prefix,
            "precautions": safety.precautions,
        },
        "fallback_recommended": confidence < 0.55,
        "fallback_prompt": None,
    }


def correct_asr_transcript(raw_text: str) -> str:
    cleaned = re.sub(r"\s+", " ", raw_text).strip()
    for wrong, right in NOISE_CORRECTIONS:
        cleaned = re.sub(re.escape(wrong), right, cleaned, flags=re.IGNORECASE)
    return cleaned


def infer_category_and_severity(
    text: str,
    fallback_category: str | None = None,
    fallback_severity: str | None = None,
) -> tuple[str, str]:
    lowered = text.lower()
    detected_cat = fallback_category if fallback_category in CATEGORY_KEYWORDS else "damaged_road"

    best_score = 0
    for cat, keywords in CATEGORY_KEYWORDS.items():
        score = sum(1 for kw in keywords if kw in lowered)
        if score > best_score:
            best_score = score
            detected_cat = cat

    is_urgent = any(kw in lowered for kw in URGENT_KEYWORDS)
    if is_urgent:
        detected_sev = "critical" if ("manhole" in lowered or "करंट" in lowered or "collapse" in lowered) else "high"
    elif fallback_severity in {"low", "moderate", "high", "critical"}:
        detected_sev = fallback_severity
    else:
        detected_sev = "high" if detected_cat == "infrastructure_damage" else "moderate"

    return detected_cat, detected_sev


def compose_voice_complaint(
    raw_transcript: str | None,
    audio_base64: str | None,
    language_code: str,
    scanner_category: str | None = None,
    scanner_severity: str | None = None,
    landmarks_text: str | None = None,
    noise_level_db: float | None = None,
) -> dict:
    """Step 2 & 3 Voice Flow: ASR + noise correction + TTS complaint-only text + confirmation prompt."""
    lang = language_code if language_code in TRANSLATIONS else "hi"
    bundle = TRANSLATIONS[lang]
    voice_strings = bundle["voice_flow"]
    categories_dict = bundle["categories"]

    text_input = (raw_transcript or "").strip()
    if not text_input and audio_base64:
        # Mock ASR fallback when raw audio blob is uploaded without browser transcript
        cat_hint = scanner_category if scanner_category in categories_dict else "damaged_road"
        issue_name = categories_dict[cat_hint]
        landmark_hint = f" {landmarks_text.strip()}" if landmarks_text else ""
        if lang == "hi":
            text_input = f"{landmark_hint} के पास {issue_name} की समस्या है, कृपया तुरंत ठीक कराएं।".strip()
        elif lang == "raj":
            text_input = f"{landmark_hint} कनै {issue_name} री घणी तकलीफ है, किरपा कर ठीक करावो।".strip()
        elif lang == "hinglish":
            text_input = f"{landmark_hint} ke paas {issue_name} ki problem hai, please jaldi fix karein.".strip()
        elif lang == "mr":
            text_input = f"{landmark_hint} जवळ {issue_name} ची समस्या आहे, कृपया त्वरित दुरुस्त करा.".strip()
        elif lang == "ta":
            text_input = f"{landmark_hint} அருகில் {issue_name} பிரச்சனை உள்ளது, உடனே சரிசெய்யவும்.".strip()
        else:
            text_input = f"There is a {issue_name} issue near{landmark_hint or ' our street'} requiring repair."

    noise_detected = bool(
        (noise_level_db is not None and noise_level_db >= 75.0)
        or len(text_input) < 4
    )

    corrected = correct_asr_transcript(text_input) if text_input else ""
    category, severity = infer_category_and_severity(
        corrected,
        fallback_category=scanner_category,
        fallback_severity=scanner_severity,
    )

    issue_label = str(categories_dict.get(category, category))
    state_map = STATE_LABELS.get(category, STATE_LABELS["damaged_road"])
    state_label = state_map.get(lang, state_map["en"])

    # Formal complaint-only text for citizen TTS verification (no system metadata or English translation)
    landmark_suffix = f" ({landmarks_text.strip()})" if landmarks_text and landmarks_text.strip() else ""
    regional_complaint_text = f"{corrected}{landmark_suffix}".strip() if corrected else f"{issue_label} — {state_label}{landmark_suffix}"

    if lang == "en":
        english_translation = regional_complaint_text
    else:
        en_issue = str(TRANSLATIONS["en"]["categories"].get(category, category))
        en_state = STATE_LABELS.get(category, STATE_LABELS["damaged_road"])["en"]
        english_translation = f"{en_issue} ({en_state}){landmark_suffix}: {corrected}"

    hypothesis = ORIGIN_HYPOTHESES.get(category)
    live_voice = gemini_compose_voice_and_translation(
        text_input,
        language_code=lang,
        scanner_category=scanner_category,
        landmarks_text=landmarks_text,
    )
    if live_voice is not None:
        corrected = live_voice["corrected_transcript"]
        category = live_voice["detected_category"]
        severity = live_voice["severity"]
        issue_label = str(categories_dict.get(category, category))
        state_map = STATE_LABELS.get(category, STATE_LABELS["damaged_road"])
        state_label = state_map.get(lang, state_map["en"])
        regional_complaint_text = live_voice["regional_complaint_text"]
        english_translation = live_voice["english_translation"]
        if live_voice.get("damage_origin_hypothesis"):
            hypothesis = live_voice["damage_origin_hypothesis"]

    confirm_template = str(voice_strings["confirm_interpretation"])
    confirm_prompt = confirm_template.format(issue=issue_label, state=state_label)
    safety = build_safety_alert(category, severity, lang)

    return {
        "language_code": lang,
        "speech_locale": get_speech_locale(lang),
        "noise_detected": noise_detected,
        "noise_fallback_prompt": str(voice_strings["noise_fallback"]) if noise_detected else None,
        "raw_transcript": text_input,
        "corrected_transcript": corrected,
        "detected_category": category,
        "detected_category_label": issue_label,
        "detected_state": state_label,
        "severity": severity,
        "regional_complaint_text": regional_complaint_text,
        # TTS complaint-only strictly contains the formal complaint text in the citizen's language
        "tts_complaint_only_text": regional_complaint_text,
        "english_translation": english_translation,
        "confirm_prompt": confirm_prompt,
        "ready_to_submit_prompt": str(voice_strings["ready_to_submit"]),
        "damage_origin_hypothesis": hypothesis,
        "safety_alert": {
            "is_urgent": safety.is_urgent,
            "prefix": safety.prefix,
            "precautions": safety.precautions,
        },
        "sla_hours": SLA_HOURS_BY_SEVERITY.get(severity, 48),
    }
