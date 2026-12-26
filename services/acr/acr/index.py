from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Any

from acr.profile import EXTRACTOR_VERSION, PROFILE_VERSION


class IncompatibleIndexError(Exception):
    pass


def build_index(path: str | Path, recordings: dict[str, list[dict[str, int]]]) -> None:
    destination = Path(path)
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        destination.unlink()
    connection = sqlite3.connect(destination)
    try:
        connection.execute("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        connection.execute(
            """
            CREATE TABLE postings (
              hash INTEGER NOT NULL,
              recording_id TEXT NOT NULL,
              offset_frame INTEGER NOT NULL
            )
            """
        )
        connection.execute("CREATE INDEX idx_postings_hash ON postings(hash)")
        connection.executemany(
            "INSERT INTO meta(key, value) VALUES (?, ?)",
            [
                ("profileVersion", PROFILE_VERSION),
                ("extractorVersion", EXTRACTOR_VERSION),
                ("recordingCount", str(len(recordings))),
            ],
        )
        rows: list[tuple[int, str, int]] = []
        for recording_id, hashes in recordings.items():
            for item in hashes:
                rows.append((int(item["hash"]), recording_id, int(item["offsetFrame"])))
        connection.executemany(
            "INSERT INTO postings(hash, recording_id, offset_frame) VALUES (?, ?, ?)",
            rows,
        )
        connection.commit()
    finally:
        connection.close()


def connect(path: str | Path) -> sqlite3.Connection:
    connection = sqlite3.connect(path)
    meta = dict(connection.execute("SELECT key, value FROM meta"))
    if meta.get("profileVersion") != PROFILE_VERSION or meta.get("extractorVersion") != EXTRACTOR_VERSION:
        connection.close()
        raise IncompatibleIndexError("O índice não é compatível com o extractor actual.")
    return connection


def recording_ids(connection: sqlite3.Connection) -> list[str]:
    rows = connection.execute("SELECT DISTINCT recording_id FROM postings ORDER BY recording_id").fetchall()
    return [row[0] for row in rows]


def meta(connection: sqlite3.Connection) -> dict[str, Any]:
    return dict(connection.execute("SELECT key, value FROM meta"))
