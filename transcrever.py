"""Transcreve um áudio (ogg/opus do WhatsApp, mp3, wav) com modelo local."""
import sys

import mlx_whisper


def main(path: str) -> None:
    r = mlx_whisper.transcribe(
        path,
        path_or_hf_repo="mlx-community/whisper-large-v3-turbo",
        language="pt",
    )
    print(r["text"].strip())


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: .venv/bin/python transcrever.py <arquivo-de-audio>")
        raise SystemExit(1)
    main(sys.argv[1])
