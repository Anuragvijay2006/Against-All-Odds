from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.db.seed import seed_initial_data
from app.db.session import SessionLocal, init_db
from app.routers import auth, authority, citizen, civic, i18n, map as civic_map, rewards, voice

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    with SessionLocal() as db:
        seed_initial_data(db)
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(i18n.router)
app.include_router(civic.router)
app.include_router(citizen.router)
app.include_router(voice.router)
app.include_router(rewards.router)
app.include_router(authority.router)
app.include_router(civic_map.router)


@app.get("/health")
def health_check() -> dict:
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "mock_ai_enabled": settings.use_mock_ai,
        "database_backend": "sqlite" if settings.database_url.startswith("sqlite") else "postgresql",
    }
