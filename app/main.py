from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, FileResponse
from fastapi.middleware.cors import CORSMiddleware

from fastapi.staticfiles import StaticFiles

from app.api.routes import chat, transcription, sessions, templates
from app.database import get_database, close_database

# Resolve project root (parent of /app) to build absolute path to /ui
BASE_DIR = Path(__file__).resolve().parent.parent
UI_DIR = BASE_DIR / "ui"


@asynccontextmanager
async def lifespan(app: FastAPI):
    print(f"[startup] UI_DIR = {UI_DIR} (exists={UI_DIR.exists()})")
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
app.include_router(sessions.router, prefix="/sessions", tags=["sessions"])
app.include_router(templates.router, prefix="/templates", tags=["templates"])


# --- Serve UI via explicit routes (more reliable than html=True mount) ---
# Serve JS/CSS assets
app.mount("/ui/js", StaticFiles(directory=str(UI_DIR / "js")), name="ui-js")


@app.get("/ui", include_in_schema=False)
@app.get("/ui/", include_in_schema=False)
async def serve_ui_index():
    return FileResponse(UI_DIR / "index.html", media_type="text/html")


@app.get("/ui/{page}.html", include_in_schema=False)
async def serve_ui_page(page: str):
    file_path = UI_DIR / f"{page}.html"
    if file_path.exists():
        return FileResponse(file_path, media_type="text/html")
    return JSONResponse(
        status_code=404, content={"detail": f"Page {page}.html not found"}
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal Server Error", "message": str(exc)},
    )


@app.get("/health")
async def health_check():
    return {"status": "ok"}
