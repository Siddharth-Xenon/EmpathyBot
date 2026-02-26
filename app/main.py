from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from app.api.routes import chat, transcription

app = FastAPI(
    title="FastAPI LLM Template",
    description="Flexible template for LLM chat routing.",
    version="1.0.0",
)

app.include_router(chat.router, prefix="/chat", tags=["chat"])
app.include_router(transcription.router, prefix="/transcribe", tags=["transcription"])


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal Server Error", "message": str(exc)},
    )


@app.get("/health")
async def health_check():
    return {"status": "ok"}
