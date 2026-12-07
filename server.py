"""Servidor local de transcrição de áudios do WhatsApp.

Roda apenas em localhost. Recebe o .ogg do WhatsApp Web e devolve o texto
transcrito com o modelo Whisper local (mlx-whisper, Apple Silicon).

Uso:
    cd ~/Desktop/dev/whatsapp-transcricao
    .venv/bin/python -m uvicorn server:app --host 127.0.0.1 --port 8000
"""

import os
import tempfile

import mlx_whisper
from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware

MODEL = "mlx-community/whisper-large-v3-turbo"

app = FastAPI(title="whatsapp-transcricao")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def warmup() -> None:
    """Carrega o modelo uma vez: a primeira transcrição já chega rápida."""
    import wave

    with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
        with wave.open(tmp.name, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(16000)
            w.writeframes(b"\x00" * 16000 * 2)
        try:
            mlx_whisper.transcribe(tmp.name, path_or_hf_repo=MODEL, language="pt")
        except Exception:
            pass


@app.get("/health")
def health() -> dict:
    return {"ok": True, "model": MODEL}


@app.post("/transcribe")
def transcribe(file: UploadFile = File(...), language: str = "pt") -> dict:
    lang = (language or "").strip().lower()
    lang = None if lang in ("", "auto", "automatic") else lang
    suffix = os.path.splitext(file.filename or "audio.ogg")[1] or ".ogg"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(file.file.read())
        path = tmp.name
    try:
        result = mlx_whisper.transcribe(path, path_or_hf_repo=MODEL, language=lang)
        return {"text": result["text"].strip()}
    finally:
        os.unlink(path)
