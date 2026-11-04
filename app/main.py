from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import (
    auth,
    chat,
    clients,
    internal_tasks,
    sessions,
    templates,
    transcription,
)
from app.config import settings
from app.database import get_database, close_database, ensure_indexes

# UI is handled by Next.js frontend


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("[startup] Application starting")
    db = await get_database()
    await ensure_indexes(db)
    yield
    await close_database()

app = FastAPI(
    title="Empathy - Therapy Session Manager",
    description="Backend for therapy session management with AI-powered analysis.",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS — restricted to the configured frontend origin(s). Set CORS_ALLOW_ORIGINS
# in the environment for production (comma-separated). Never use "*" here: this
# app serves PHI and "*" would let any website call the API from a user's browser.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/auth", tags=["auth"])
app.include_router(chat.router, prefix="/chat", tags=["chat"])
app.include_router(transcription.router, prefix="/transcribe", tags=["transcription"])
app.include_router(clients.router, prefix="/clients", tags=["clients"])
app.include_router(sessions.router, prefix="/sessions", tags=["sessions"])
app.include_router(templates.router, prefix="/templates", tags=["templates"])
app.include_router(internal_tasks.router, prefix="/internal/tasks", tags=["internal"])





@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal Server Error", "message": str(exc)},
    )


@app.get("/health")
async def health_check():
    return {"status": "ok"}
