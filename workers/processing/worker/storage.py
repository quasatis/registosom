from __future__ import annotations

import io
import os

from minio import Minio


def client() -> Minio:
    return Minio(
        f"{os.environ.get('MINIO_ENDPOINT', 'minio')}:{os.environ.get('MINIO_PORT', '9000')}",
        access_key=os.environ.get("MINIO_ACCESS_KEY", "registosom"),
        secret_key=os.environ.get("MINIO_SECRET_KEY", "registosom-local"),
        secure=os.environ.get("MINIO_SECURE", "false") == "true",
    )


def bucket() -> str:
    return os.environ.get("MINIO_BUCKET", "references")


def get_bytes(key: str) -> bytes:
    response = client().get_object(bucket(), key)
    try:
        return response.read()
    finally:
        response.close()
        response.release_conn()


def put_bytes(key: str, payload: bytes, content_type: str) -> None:
    client().put_object(bucket(), key, io.BytesIO(payload), len(payload), content_type=content_type)
