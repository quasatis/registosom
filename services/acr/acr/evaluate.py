from __future__ import annotations

import statistics
import tempfile
import time
from pathlib import Path
from typing import Any

import numpy as np

from acr.classify import classify
from acr.fingerprints import extract_samples
from acr.index import build_index, connect
from acr.profile import ENGINE_VERSION, EXTRACTOR_VERSION, PROFILE_VERSION
from acr.search import search
from acr.synthetic import SYNTHETIC_VERSION, cut, noise, reference_signals, silence


def recognize_samples(samples: np.ndarray, index_path: str, thresholds: dict[str, Any]) -> dict[str, Any]:
    started = time.perf_counter()
    fingerprint = extract_samples(samples)
    connection = connect(index_path)
    try:
        candidates = search(connection, fingerprint)
    finally:
        connection.close()
    decision = classify(fingerprint, candidates, thresholds)
    decision["durationMs"] = fingerprint["durationMs"]
    decision["peakCount"] = fingerprint["peakCount"]
    decision["latencyMs"] = int(round((time.perf_counter() - started) * 1000))
    return decision


def run_synthetic(thresholds: dict[str, Any]) -> dict[str, Any]:
    references = reference_signals()
    indexed = {
        "ref-a": extract_samples(references["ref-a"], for_index=True)["hashes"],
        "ref-a-dup": extract_samples(references["ref-a-dup"], for_index=True)["hashes"],
        "ref-b": extract_samples(references["ref-b"], for_index=True)["hashes"],
    }
    queries = [
        {
            "itemKey": "q-match-b",
            "samples": cut(references["ref-b"], 0.5, 1.6),
            "label": "match",
            "expectedRecordingId": "ref-b",
            "expectedOffsetMs": 500,
        },
        {
            "itemKey": "q-ambiguous-a",
            "samples": cut(references["ref-a"], 0.8, 1.6),
            "label": "ambiguous",
            "expectedRecordingId": None,
            "expectedOffsetMs": None,
        },
        {
            "itemKey": "q-unknown-noise",
            "samples": noise(2.0, seed=1),
            "label": "unknown",
            "expectedRecordingId": None,
            "expectedOffsetMs": None,
        },
        {
            "itemKey": "q-absent-c",
            "samples": cut(references["ref-c"], 0.2, 1.6),
            "label": "unknown",
            "expectedRecordingId": None,
            "expectedOffsetMs": None,
        },
        {
            "itemKey": "q-silence",
            "samples": silence(1.0),
            "label": "insufficient",
            "expectedRecordingId": None,
            "expectedOffsetMs": None,
        },
        {
            "itemKey": "q-too-short",
            "samples": cut(references["ref-b"], 0.2, 0.05),
            "label": "insufficient",
            "expectedRecordingId": None,
            "expectedOffsetMs": None,
        },
    ]
    with tempfile.TemporaryDirectory() as directory:
        index_path = str(Path(directory) / "synthetic.sqlite")
        build_index(index_path, indexed)
        return _score(index_path, queries, thresholds, indexed_count=len(indexed), catalog_count=len(references))


def _score(
    index_path: str,
    queries: list[dict[str, Any]],
    thresholds: dict[str, Any],
    indexed_count: int,
    catalog_count: int,
) -> dict[str, Any]:
    items: list[dict[str, Any]] = []
    audio_ms = 0
    for query in queries:
        result = recognize_samples(query["samples"], index_path, thresholds)
        audio_ms += int(result["durationMs"])
        expected_offset = query["expectedOffsetMs"]
        actual_offset = result["offsetMs"]
        offset_error = None
        if expected_offset is not None and actual_offset is not None and result["decision"] == "accepted":
            offset_error = abs(int(actual_offset) - int(expected_offset))
        items.append(
            {
                "itemKey": query["itemKey"],
                "label": query["label"],
                "decision": result["decision"],
                "expectedRecordingId": query["expectedRecordingId"],
                "actualRecordingId": result["recordingDocumentId"],
                "offsetErrorMs": offset_error,
                "latencyMs": int(result["latencyMs"]),
            }
        )
    return {
        "datasetVersion": SYNTHETIC_VERSION,
        "engineVersion": ENGINE_VERSION,
        "extractorVersion": EXTRACTOR_VERSION,
        "profileVersion": PROFILE_VERSION,
        "indexVersion": SYNTHETIC_VERSION,
        "metrics": _metrics(items, audio_ms, indexed_count, catalog_count),
        "items": items,
    }


def _metrics(items: list[dict[str, Any]], audio_ms: int, indexed_count: int, catalog_count: int) -> dict[str, Any]:
    accepted = [item for item in items if item["decision"] == "accepted"]
    matches = [item for item in items if item["label"] == "match"]
    correct = [
        item
        for item in accepted
        if item["label"] == "match" and item["actualRecordingId"] == item["expectedRecordingId"]
    ]
    false_positives = [item for item in accepted if item not in correct]
    errors = [item["offsetErrorMs"] for item in correct if item["offsetErrorMs"] is not None]
    hours = audio_ms / 3_600_000 if audio_ms else 0
    return {
        "precision": _ratio(len(correct), len(accepted)),
        "recall": _ratio(len(correct), len(matches)),
        "falsePositivesPerHour": (len(false_positives) / hours) if hours else None,
        "medianAbsoluteTemporalErrorMs": statistics.median(errors) if errors else None,
        "meanLatencyMs": statistics.fmean(item["latencyMs"] for item in items) if items else None,
        "catalogCoverage": _ratio(indexed_count, catalog_count),
        "audioMs": audio_ms,
        "itemCount": len(items),
    }


def _ratio(numerator: int, denominator: int) -> float | None:
    if denominator == 0:
        return None
    return numerator / denominator
