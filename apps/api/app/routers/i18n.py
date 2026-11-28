from fastapi import APIRouter

from app.data.i18n import SUPPORTED_LANGUAGES, get_language_bundle

router = APIRouter(prefix="/api/v1/i18n", tags=["i18n"])


@router.get("/languages")
def list_languages() -> dict:
    return {"languages": SUPPORTED_LANGUAGES}


@router.get("/bundle/{lang_code}")
def fetch_language_bundle(lang_code: str) -> dict:
    return get_language_bundle(lang_code)
