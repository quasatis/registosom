"""Captador de fontes de monitorização.

O contentor trata fontes `stream`. O modo `device` corre no anfitrião, porque
o contentor não vê a placa de som:

    CAPTURE_KINDS=device DOMAIN_URL=http://127.0.0.1:4000 python -m capture.main

No Windows o formato do dispositivo é `dshow`. Noutros sistemas é `alsa`,
salvo se CAPTURE_DEVICE_FORMAT indicar outro valor. O localizador da fonte é
o nome do dispositivo, por exemplo `Microfone (Realtek)`.
"""

from __future__ import annotations

import io
import os
import threading
import time
import wave
from datetime import datetime, timedelta, timezone

import httpx

SAMPLE_RATE = 11025
WINDOW_SECONDS = 10
HOP_SECONDS = 2
BYTES_PER_SAMPLE = 2


def main() -> None:
    domain = os.environ.get("DOMAIN_URL", "http://domain:4000").rstrip("/")
    token = os.environ.get("CAPTURE_TOKEN", "registosom-capture-local")
    kinds = {item.strip() for item in os.environ.get("CAPTURE_KINDS", "stream").split(",") if item.strip()}
    sessions: dict[str, CaptureSession] = {}
    headers = {"authorization": f"Bearer {token}"}
    while True:
        try:
            response = httpx.get(f"{domain}/internal/capture/sources", headers=headers, timeout=10)
            response.raise_for_status()
            sources = [item for item in response.json().get("data", []) if item.get("kind") in kinds]
        except Exception as error:
            print(f"captura: lista de fontes indisponível: {error}", flush=True)
            time.sleep(3)
            continue
        wanted = {str(item["id"]): item for item in sources}
        for source_id, session in list(sessions.items()):
            if source_id not in wanted or not session.alive():
                session.stop()
                sessions.pop(source_id, None)
        for source_id, source in wanted.items():
            if source_id not in sessions:
                session = CaptureSession(domain, token, source)
                session.start()
                sessions[source_id] = session
        time.sleep(2)


class CaptureSession:
    def __init__(self, domain: str, token: str, source: dict):
        self.domain = domain
        self.token = token
        self.source = source
        self.stop_event = threading.Event()
        self.thread = threading.Thread(target=self.run, daemon=True)

    def start(self) -> None:
        self.thread.start()

    def stop(self) -> None:
        self.stop_event.set()

    def alive(self) -> bool:
        return self.thread.is_alive() and not self.stop_event.is_set()

    def run(self) -> None:
        source_id = str(self.source["id"])
        while not self.stop_event.is_set():
            try:
                self.capture_once()
                if self.stop_event.is_set():
                    return
                self.report("error", "O fluxo terminou.")
            except Exception as error:
                if self.stop_event.is_set():
                    return
                self.report("error", str(error)[:500])
            self.stop_event.wait(5)

    def capture_once(self) -> None:
        import subprocess

        command = ffmpeg_command(self.source)
        process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        assert process.stdout is not None
        hop_bytes = SAMPLE_RATE * BYTES_PER_SAMPLE * HOP_SECONDS
        window_bytes = SAMPLE_RATE * BYTES_PER_SAMPLE * WINDOW_SECONDS
        buffer = bytearray()
        started = datetime.now(timezone.utc)
        emitted = 0
        self.report("running", None)
        try:
            while not self.stop_event.is_set():
                chunk = process.stdout.read(hop_bytes)
                if not chunk:
                    break
                buffer.extend(chunk)
                if len(buffer) > window_bytes:
                    del buffer[: len(buffer) - window_bytes]
                if len(buffer) < window_bytes:
                    continue
                window_start = started + timedelta(seconds=emitted * HOP_SECONDS)
                window_end = window_start + timedelta(seconds=WINDOW_SECONDS)
                self.send_window(bytes(buffer), window_start, window_end)
                emitted += 1
        finally:
            process.kill()
            process.wait(timeout=5)
        if not self.stop_event.is_set() and emitted == 0:
            detail = ""
            if process.stderr:
                detail = process.stderr.read().decode("utf-8", errors="replace").strip()
            raise RuntimeError(detail or "O FFmpeg não devolveu áudio.")

    def send_window(self, pcm: bytes, started: datetime, ended: datetime) -> None:
        source_id = str(self.source["id"])
        key = f"{source_id}:{started.isoformat()}"
        response = httpx.post(
            f"{self.domain}/api/v1/monitor-sources/{source_id}/windows",
            headers={"authorization": f"Bearer {self.token}", "idempotency-key": key[:128]},
            data={"startedAt": started.isoformat(), "endedAt": ended.isoformat()},
            files={"audio": ("janela.wav", pcm_to_wav(pcm), "audio/wav")},
            timeout=30,
        )
        if response.status_code >= 400:
            raise RuntimeError(response.text[:500])

    def report(self, status: str, message: str | None) -> None:
        try:
            httpx.post(
                f"{self.domain}/internal/capture/sources/{self.source['id']}/status",
                headers={"authorization": f"Bearer {self.token}"},
                json={"status": status, "errorMessage": message},
                timeout=10,
            )
        except Exception as error:
            print(f"captura: estado não actualizado: {error}", flush=True)


def ffmpeg_command(source: dict) -> list[str]:
    locator = str(source["locator"])
    command = ["ffmpeg", "-hide_banner", "-loglevel", "error"]
    if source["kind"] == "device":
        device_format = os.environ.get("CAPTURE_DEVICE_FORMAT") or ("dshow" if os.name == "nt" else "alsa")
        if device_format == "dshow" and not locator.startswith("audio="):
            locator = f"audio={locator}"
        command.extend(["-f", device_format, "-i", locator])
    else:
        command.extend(["-i", locator])
    command.extend(["-ac", "1", "-ar", str(SAMPLE_RATE), "-f", "s16le", "pipe:1"])
    return command


def pcm_to_wav(pcm: bytes) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(BYTES_PER_SAMPLE)
        handle.setframerate(SAMPLE_RATE)
        handle.writeframes(pcm)
    return buffer.getvalue()


if __name__ == "__main__":
    main()
