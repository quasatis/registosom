from __future__ import annotations

import os

import httpx


def _headers() -> dict[str, str]:
    path = os.environ.get("STRAPI_TOKEN_FILE", "/shared/api-token")
    token = open(path, encoding="utf-8").read().strip()
    return {"Authorization": f"Bearer {token}"}


def _base() -> str:
    return os.environ.get("STRAPI_URL", "http://registosom-backend:1337")


def get_recording(document_id: str) -> dict:
    response = httpx.get(f"{_base()}/api/recordings/{document_id}?populate=organisation", headers=_headers(), timeout=30)
    response.raise_for_status()
    return response.json()["data"]


def create_recording(data: dict) -> dict:
    response = httpx.post(f"{_base()}/api/recordings", headers=_headers(), json={"data": data}, timeout=30)
    response.raise_for_status()
    return response.json()["data"]


def list_recordings() -> list[dict]:
    response = httpx.get(
        f"{_base()}/api/recordings?populate=organisation&pagination[pageSize]=100",
        headers=_headers(),
        timeout=30,
    )
    response.raise_for_status()
    return response.json()["data"]
