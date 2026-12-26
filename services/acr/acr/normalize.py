from __future__ import annotations

import shutil
import subprocess

import numpy as np

from acr.profile import SAMPLE_RATE


class DecodeError(Exception):
    pass


def ffmpeg_available() -> bool:
    return shutil.which("ffmpeg") is not None


def decode_file(path: str) -> np.ndarray:
    if not ffmpeg_available():
        raise DecodeError("FFmpeg não está disponível.")
    command = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        path,
        "-ac",
        "1",
        "-ar",
        str(SAMPLE_RATE),
        "-f",
        "f32le",
        "-acodec",
        "pcm_f32le",
        "pipe:1",
    ]
    completed = subprocess.run(command, capture_output=True, check=False)
    if completed.returncode != 0 or not completed.stdout:
        detail = completed.stderr.decode("utf-8", errors="replace").strip()
        raise DecodeError(detail or "Não foi possível descodificar o áudio.")
    audio = np.frombuffer(completed.stdout, dtype=np.float32)
    return np.array(audio, dtype=np.float32, copy=True)
