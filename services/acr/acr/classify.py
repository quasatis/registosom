from __future__ import annotations

from typing import Any

from acr.profile import DEFAULT_THRESHOLDS, SCORE_UNIT


def classify(fingerprint: dict, candidates: list[dict], thresholds: dict[str, Any] | None = None) -> dict[str, Any]:
    rules = {**DEFAULT_THRESHOLDS, **(thresholds or {})}
    peak_count = int(fingerprint["peakCount"])
    shown = candidates[:5]
    base = {
        "score": None,
        "scoreUnit": SCORE_UNIT,
        "recordingDocumentId": None,
        "offsetMs": None,
        "candidates": shown,
        "thresholds": rules,
    }
    if peak_count < int(rules["minPeaks"]):
        return {**base, "decision": "insufficient_signal"}
    if not candidates or int(candidates[0]["votes"]) < int(rules["minVotes"]):
        return {**base, "decision": "unknown"}

    best = candidates[0]
    second_votes = int(candidates[1]["votes"]) if len(candidates) > 1 else 0
    ratio = float("inf") if second_votes == 0 else best["votes"] / second_votes
    concentration = float(best["alignmentConcentration"])
    score = {"value": int(best["votes"]), "unit": SCORE_UNIT}
    if second_votes >= int(rules["minVotes"]) and ratio < float(rules["uniquenessRatio"]):
        return {**base, "decision": "ambiguous", "score": score}
    if concentration < float(rules["minAlignmentConcentration"]):
        return {**base, "decision": "unknown", "score": score}
    return {
        **base,
        "decision": "accepted",
        "score": score,
        "recordingDocumentId": best["recordingDocumentId"],
        "offsetMs": int(best["offsetMs"]),
    }
