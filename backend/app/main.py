from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .core.config import get_settings
from .core.database import init_db
from .routers import admin, auth, communication, education, health, identity, notifications, passport, users

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        f"{settings.TAGLINE}\n\n"
        f"Project Owner & Creator: {settings.FOUNDER_NAME}. "
        "Unified Single-Account API covering National Identity (Fayda Test Adapter), "
        "UEMS X / NSID, Global Education Passport, and Ethiopia Smart Call X."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

for module_router in (
    health.router,
    auth.router,
    users.router,
    identity.router,
    education.router,
    passport.router,
    communication.router,
    notifications.router,
    admin.router,
):
    app.include_router(module_router, prefix="/api/v1")
