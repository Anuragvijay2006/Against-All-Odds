"""Multilingual prompt & UI dictionary for Civic Voice Intelligence (CVI).

Supports Hindi, English, Rajasthani, Marathi, Tamil, and Hinglish.
Voice prompts strictly follow the CVI step-by-step voice flow specification.
"""

from typing import TypedDict


class LanguageMeta(TypedDict):
    code: str
    name: str
    native_name: str
    speech_locale: str


SUPPORTED_LANGUAGES: list[LanguageMeta] = [
    {"code": "en", "name": "English", "native_name": "English", "speech_locale": "en-IN"},
    {"code": "hi", "name": "Hindi", "native_name": "हिन्दी", "speech_locale": "hi-IN"},
    {"code": "raj", "name": "Rajasthani", "native_name": "राजस्थानी (मारवाड़ी/मेवाड़ी)", "speech_locale": "hi-IN"},
    {"code": "hinglish", "name": "Hinglish", "native_name": "Hinglish (Hindi + English)", "speech_locale": "hi-IN"},
    {"code": "mr", "name": "Marathi", "native_name": "मराठी", "speech_locale": "mr-IN"},
    {"code": "ta", "name": "Tamil", "native_name": "தமிழ்", "speech_locale": "ta-IN"},
]

TRANSLATIONS: dict[str, dict[str, str | dict[str, str]]] = {
    "en": {
        "app_title": "Civic Voice Intelligence",
        "home": {
            "voice_assistant": "AI Voice Assistant",
            "problem_scanner": "Problem Scanner",
            "civic_map": "Interactive Civic Map",
            "my_complaints": "My Complaints",
            "language_settings": "Language Settings",
        },
        "voice_flow": {
            "welcome_scan": "Welcome to Civic Voice Intelligence! I'm your AI assistant. Please open the Problem Scanner and point your camera at the civic issue.",
            "describe_problem": "Please describe the problem naturally in your preferred language.",
            "confirm_interpretation": "I understood that the {issue} near your location is {state}. Is that correct?",
            "ready_to_submit": "Your complaint is ready. Would you like to submit it?",
            "safety_urgent_prefix": "Urgent Safety Alert: Please stay back and follow these precautions immediately.",
            "safety_standard_prefix": "Safety Note: Please keep these precautions in mind.",
            "gps_fallback": "GPS signal is weak. Please allow location access or drop a pin manually on the map.",
            "scanner_fallback": "Camera scan could not detect the issue clearly. You can rescan or choose a category manually.",
            "noise_fallback": "Background noise made it hard to hear clearly. Please review the transcript, retry, or type your details.",
        },
        "categories": {
            "damaged_road": "Damaged Road",
            "drainage": "Drainage Blockage",
            "garbage": "Garbage Accumulation",
            "water_leak": "Water Leak",
            "broken_streetlight": "Broken Streetlight",
            "infrastructure_damage": "Infrastructure Damage",
        },
        "statuses": {
            "Submitted": "Submitted",
            "Under Review": "Under Review",
            "Assigned": "Assigned",
            "In Progress": "In Progress",
            "Resolved": "Resolved",
            "Reopened": "Reopened",
        },
    },
    "hi": {
        "app_title": "सिविक वॉइस इंटेलिजेंस",
        "home": {
            "voice_assistant": "AI वॉइस असिस्टेंट",
            "problem_scanner": "प्रॉब्लम स्कैनर",
            "civic_map": "इंटरैक्टिव सिविक मैप",
            "my_complaints": "मेरी शिकायतें",
            "language_settings": "भाषा सेटिंग्स",
        },
        "voice_flow": {
            "welcome_scan": "सिविक वॉइस इंटेलिजेंस में आपका स्वागत है! मैं आपका AI असिस्टेंट हूँ। कृपया प्रॉब्लम स्कैनर खोलें और अपना कैमरा समस्या की ओर रखें।",
            "describe_problem": "कृपया अपनी पसंदीदा भाषा में स्वाभाविक रूप से समस्या बताएं।",
            "confirm_interpretation": "मैंने समझा कि आपके स्थान के पास {issue} की स्थिति {state} है। क्या यह सही है?",
            "ready_to_submit": "आपकी शिकायत तैयार है। क्या आप इसे सबमिट करना चाहेंगे?",
            "safety_urgent_prefix": "अत्यावश्यक सुरक्षा चेतावनी: कृपया सुरक्षित दूरी बनाए रखें और तुरंत ये सावधानियाँ अपनाएँ।",
            "safety_standard_prefix": "सुरक्षा सूचना: कृपया इन सावधानियों का ध्यान रखें।",
            "gps_fallback": "GPS सिग्नल कमजोर है। कृपया लोकेशन अनुमति दें या मैप पर स्वयं स्थान चुनें।",
            "scanner_fallback": "कैमरा स्कैन समस्या को स्पष्ट रूप से नहीं पहचान सका। आप दोबारा स्कैन कर सकते हैं या श्रेणी स्वयं चुन सकते हैं।",
            "noise_fallback": "आसपास के शोर के कारण आवाज़ स्पष्ट नहीं थी। कृपया ट्रांसक्रिप्ट देखें, पुनः बोलें, या टाइप करें।",
        },
        "categories": {
            "damaged_road": "क्षतिग्रस्त सड़क",
            "drainage": "नाली/ड्रेनेज अवरोध",
            "garbage": "कचरे का ढेर",
            "water_leak": "पानी का रिसाव",
            "broken_streetlight": "खराब स्ट्रीटलाइट",
            "infrastructure_damage": "बुनियादी ढांचा क्षति",
        },
        "statuses": {
            "Submitted": "दर्ज की गई",
            "Under Review": "समीक्षाधीन",
            "Assigned": "सौंपी गई",
            "In Progress": "कार्य प्रगति पर",
            "Resolved": "समाधान हो गया",
            "Reopened": "पुनः खोली गई",
        },
    },
    "raj": {
        "app_title": "सिविक वॉइस इंटेलिजेंस (म्हारो शहर)",
        "home": {
            "voice_assistant": "AI बोलबा वालो साथी",
            "problem_scanner": "समस्या स्कैनर",
            "civic_map": "शहर रो नक्शो",
            "my_complaints": "म्हारी शिकायतों",
            "language_settings": "भासा चुनौ",
        },
        "voice_flow": {
            "welcome_scan": "सिविक वॉइस इंटेलिजेंस में थारो स्वागत है! मैं थारो AI साथी हूँ। किरपा कर समस्या स्कैनर खोलो और कैमरो तकलीफ वाली जगह सामे राखो।",
            "describe_problem": "किरपा कर थारी मनपसंद भासा में आराम सूं पूरी बात बताओ।",
            "confirm_interpretation": "म्हने लागै कि थारी जगह कनै {issue} री हालत {state} है। के आ बात सही है?",
            "ready_to_submit": "थारी शिकायत तैयार है। के थे इने जमा कराणो चाहो हो?",
            "safety_urgent_prefix": "जरूरी सुरक्षा चेतावनी: किरपा कर दूर रहो और तुरंत आ सावधानी राखो।",
            "safety_standard_prefix": "सुरक्षा री बात: किरपा कर आं बातां रो ध्यान राखजो।",
            "gps_fallback": "GPS कोनी मिल रयो। लोकेशन चालू करो या नक्शा पर खुद जगह दिखाओ।",
            "scanner_fallback": "कैमरो साफ कोनी देख पायो। फेर सूं स्कैन करो या खुद समस्या चुन लो।",
            "noise_fallback": "शोर घणो हो, बात साफ सुणाई कोनी दी। लिख्योड़ो देखो, फेर बोलो या लिख देओ।",
        },
        "categories": {
            "damaged_road": "टूटी-फूटी सड़क",
            "drainage": "नाली जाम",
            "garbage": "कचरा रो ढेर",
            "water_leak": "पाणी रो रिसाव",
            "broken_streetlight": "बंद रोड लाइट",
            "infrastructure_damage": "सरकारी ढांचा में नुकसान",
        },
        "statuses": {
            "Submitted": "जमा होगी",
            "Under Review": "जांच चाल रही है",
            "Assigned": "अधिकारी ने सौंपी",
            "In Progress": "काम चाल रयो है",
            "Resolved": "ठीक होगो",
            "Reopened": "पाछी खोली",
        },
    },
    "hinglish": {
        "app_title": "Civic Voice Intelligence",
        "home": {
            "voice_assistant": "AI Voice Assistant",
            "problem_scanner": "Problem Scanner",
            "civic_map": "Interactive Civic Map",
            "my_complaints": "Meri Complaints",
            "language_settings": "Language Settings",
        },
        "voice_flow": {
            "welcome_scan": "Civic Voice Intelligence mein aapka welcome hai! Main aapka AI assistant hoon. Please Problem Scanner open karein aur camera issue ki taraf point karein.",
            "describe_problem": "Apni pasand ki language mein naturally problem explain karein.",
            "confirm_interpretation": "Mujhe samajh aaya ki aapki location ke paas {issue} ki condition {state} hai. Kya yeh sahi hai?",
            "ready_to_submit": "Aapki complaint ready hai. Kya main ise submit kar doon?",
            "safety_urgent_prefix": "Urgent Safety Alert: Please door rahein aur yeh precautions turant follow karein.",
            "safety_standard_prefix": "Safety Tip: Please in baaton ka dhyan rakhein.",
            "gps_fallback": "GPS weak hai. Please location permission dein ya map par manually pin lagayein.",
            "scanner_fallback": "Camera scan clear nahi tha. Aap dubara scan kar sakte hain ya category khud select kar sakte hain.",
            "noise_fallback": "Background noise zyada tha. Please transcript check karein, retry karein, ya type kar dein.",
        },
        "categories": {
            "damaged_road": "Tooti Road",
            "drainage": "Drainage Block",
            "garbage": "Kachra / Garbage",
            "water_leak": "Paani Leak",
            "broken_streetlight": "Kharab Streetlight",
            "infrastructure_damage": "Infrastructure Damage",
        },
        "statuses": {
            "Submitted": "Submitted",
            "Under Review": "Under Review",
            "Assigned": "Assigned",
            "In Progress": "In Progress",
            "Resolved": "Resolved",
            "Reopened": "Reopened",
        },
    },
    "mr": {
        "app_title": "सिव्हिक व्हॉइस इंटेलिजन्स",
        "home": {
            "voice_assistant": "AI व्हॉइस असिस्टंट",
            "problem_scanner": "प्रॉब्लेम स्कॅनर",
            "civic_map": "परस्परसंवादी नागरी नकाशा",
            "my_complaints": "माझ्या तक्रारी",
            "language_settings": "भाषा सेटिंग्ज",
        },
        "voice_flow": {
            "welcome_scan": "सिव्हिक व्हॉइस इंटेलिजन्समध्ये आपले स्वागत आहे! मी तुमचा AI सहाय्यक आहे. कृपया प्रॉब्लेम स्कॅनर उघडा आणि कॅमेरा समस्येकडे धरा.",
            "describe_problem": "कृपया तुमच्या पसंतीच्या भाषेत समस्येचे नैसर्गिकपणे वर्णन करा.",
            "confirm_interpretation": "मला समजले की तुमच्या ठिकाणाजवळ {issue} ची स्थिती {state} आहे. हे बरोबर आहे का?",
            "ready_to_submit": "तुमची तक्रार तयार आहे. तुम्हाला ती सबमिट करायची आहे का?",
            "safety_urgent_prefix": "तातडीचा सुरक्षा इशारा: कृपया सुरक्षित अंतर ठेवा आणि त्वरित ही खबरदारी घ्या.",
            "safety_standard_prefix": "सुरक्षा सूचना: कृपया ही खबरदारी लक्षात ठेवा.",
            "gps_fallback": "GPS सिग्नल कमकुवत आहे. कृपया लोकेशन परवानगी द्या किंवा नकाशावर स्वतः ठिकाण निवडा.",
            "scanner_fallback": "कॅमेरा स्कॅन स्पष्ट ओळखू शकला नाही. पुन्हा स्कॅन करा किंवा वर्ग स्वतः निवडा.",
            "noise_fallback": "आजूबाजूच्या आवाजामुळे स्पष्ट ऐकू आले नाही. कृपया मजकूर तपासा, पुन्हा बोला किंवा टाइप करा.",
        },
        "categories": {
            "damaged_road": "खराब रस्ता",
            "drainage": "गटार तुंबणे",
            "garbage": "कचऱ्याचा ढीग",
            "water_leak": "पाण्याची गळती",
            "broken_streetlight": "बंद पथदिवे",
            "infrastructure_damage": "पायाभूत सुविधांचे नुकसान",
        },
        "statuses": {
            "Submitted": "नोंदवली",
            "Under Review": "तपासणी सुरू",
            "Assigned": "नेमली",
            "In Progress": "काम सुरू",
            "Resolved": "निराकरण झाले",
            "Reopened": "पुन्हा उघडली",
        },
    },
    "ta": {
        "app_title": "சிவிக் வாய்ஸ் இன்டெலிஜென்ஸ்",
        "home": {
            "voice_assistant": "AI குரல் உதவியாளர்",
            "problem_scanner": "பிரச்சனை ஸ்கேனர்",
            "civic_map": "நகர வரைபடம்",
            "my_complaints": "என் புகார்கள்",
            "language_settings": "மொழி அமைப்புகள்",
        },
        "voice_flow": {
            "welcome_scan": "சிவிக் வாய்ஸ் இன்டெலிஜென்ஸுக்கு வரவேற்கிறோம்! நான் உங்கள் AI உதவியாளர். தயவுசெய்து பிரச்சனை ஸ்கேனரைத் திறந்து கேமராவை பிரச்சனையை நோக்கிப் பிடிக்கவும்.",
            "describe_problem": "தயவுசெய்து உங்கள் விருப்ப மொழியில் பிரச்சனையை இயல்பாக விளக்கவும்.",
            "confirm_interpretation": "உங்கள் இடத்தின் அருகே {issue} நிலை {state} எனப் புரிந்துகொண்டேன். இது சரியா?",
            "ready_to_submit": "உங்கள் புகார் தயாராக உள்ளது. இதைச் சமர்ப்பிக்கலாமா?",
            "safety_urgent_prefix": "அவசர பாதுகாப்பு எச்சரிக்கை: தயவுசெய்து பாதுகாப்பான தூரத்தில் இருந்து உடனடியாக இந்த முன்னெச்சரிக்கைகளைப் பின்பற்றவும்.",
            "safety_standard_prefix": "பாதுகாப்பு குறிப்பு: தயவுசெய்து இந்த முன்னெச்சரிக்கைகளைக் கவனத்தில் கொள்ளவும்.",
            "gps_fallback": "GPS சிக்னல் பலவீனமாக உள்ளது. இருப்பிட அனுமதி வழங்கவும் அல்லது வரைபடத்தில் இடத்தைத் தேர்ந்தெடுக்கவும்.",
            "scanner_fallback": "கேமரா ஸ்கேன் தெளிவாக அடையாளம் காணவில்லை. மீண்டும் ஸ்கேன் செய்யவும் அல்லது வகையைத் தேர்ந்தெடுக்கவும்.",
            "noise_fallback": "பின்னணி சத்தத்தால் தெளிவாகக் கேட்கவில்லை. எழுத்துப் பதிவைச் சரிபார்த்து மீண்டும் பேசவும் அல்லது தட்டச்சு செய்யவும்.",
        },
        "categories": {
            "damaged_road": "சேதமடைந்த சாலை",
            "drainage": "வடிகால் அடைப்பு",
            "garbage": "குப்பை தேக்கம்",
            "water_leak": "தண்ணீர் கசிவு",
            "broken_streetlight": "பழுதான தெருவிளக்கு",
            "infrastructure_damage": "உள்கட்டமைப்பு சேதம்",
        },
        "statuses": {
            "Submitted": "சமர்ப்பிக்கப்பட்டது",
            "Under Review": "பரிசீலனையில்",
            "Assigned": "ஒதுக்கப்பட்டது",
            "In Progress": "பணி நடைபெறுகிறது",
            "Resolved": "தீர்க்கப்பட்டது",
            "Reopened": "மீண்டும் திறக்கப்பட்டது",
        },
    },
}


def get_language_bundle(lang_code: str) -> dict:
    code = lang_code if lang_code in TRANSLATIONS else "en"
    meta = next((item for item in SUPPORTED_LANGUAGES if item["code"] == code), SUPPORTED_LANGUAGES[0])
    return {
        "language": meta,
        "strings": TRANSLATIONS[code],
    }
