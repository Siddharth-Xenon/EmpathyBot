from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import chat, transcription, sessions, templates, clients
from app.database import get_database, close_database

# UI is handled by Next.js frontend


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("[startup] Application starting")
    await get_database()
    yield
    await close_database()

app = FastAPI(
    title="Empathy - Therapy Session Manager",
    description="Backend for therapy session management with AI-powered analysis.",
    version="1.0.0",
    lifespan=lifespan,
)

# Allow CORS for Next.js frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(chat.router, prefix="/chat", tags=["chat"])
app.include_router(transcription.router, prefix="/transcribe", tags=["transcription"])
app.include_router(clients.router, prefix="/clients", tags=["clients"])
app.include_router(sessions.router, prefix="/sessions", tags=["sessions"])
app.include_router(templates.router, prefix="/templates", tags=["templates"])





@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal Server Error", "message": str(exc)},
    )


@app.get("/health")
async def health_check():
    return {"status": "ok"}
