from __future__ import annotations

import sqlite3
from collections import defaultdict

from acr.profile import frame_to_ms

_POSTINGS: dict[int, list[tuple[str, int]]] | None = None
_POSTINGS_PATH: str | None = None
MAX_POSTINGS = 20


def _postings(connection: sqlite3.Connection) -> dict[int, list[tuple[str, int]]]:
    global _POSTINGS, _POSTINGS_PATH
    path = str(connection.execute("PRAGMA database_list").fetchone()[2])
    if _POSTINGS is not None and _POSTINGS_PATH == path:
        return _POSTINGS
    loaded: dict[int, list[tuple[str, int]]] = defaultdict(list)
    for query_hash, recording_id, offset_frame in connection.execute(
        "SELECT hash, recording_id, offset_frame FROM postings"
    ):
        loaded[int(query_hash)].append((str(recording_id), int(offset_frame)))
    _POSTINGS = loaded
    _POSTINGS_PATH = path
    return loaded


def search(connection: sqlite3.Connection, fingerprint: dict) -> list[dict]:
    histograms: dict[str, dict[int, int]] = defaultdict(lambda: defaultdict(int))
    postings = _postings(connection)
    for item in fingerprint["hashes"]:
        query_offset = int(item["offsetFrame"])
        rows = postings.get(int(item["hash"]), ())
        if len(rows) > MAX_POSTINGS:
            continue
        for recording_id, offset_frame in rows:
            histograms[recording_id][offset_frame - query_offset] += 1

    candidates: list[dict] = []
    for recording_id, deltas in histograms.items():
        best_delta, votes = max(deltas.items(), key=lambda pair: (pair[1], -abs(pair[0]), pair[0]))
        total = sum(deltas.values())
        candidates.append(
            {
                "recordingDocumentId": recording_id,
                "votes": int(votes),
                "offsetMs": frame_to_ms(best_delta),
                "alignmentConcentration": votes / total if total else 0.0,
            }
        )
    candidates.sort(key=lambda item: (-item["votes"], item["recordingDocumentId"]))
    return candidates
