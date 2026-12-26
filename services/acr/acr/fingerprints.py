from __future__ import annotations

from typing import Any

import numpy as np

from acr.profile import (
    DT_MAX,
    DT_MIN,
    EXTRACTOR_VERSION,
    FANOUT,
    FREQ_NEIGHBORHOOD,
    HASH_FORMAT,
    HOP,
    N_FFT,
    PEAKS_PER_FRAME,
    PROFILE_VERSION,
    SAMPLE_RATE,
    SCHEMA_VERSION,
    TIME_UNIT,
    pack_hash,
)


def extract_samples(samples: np.ndarray, for_index: bool = False) -> dict[str, Any]:
    audio = np.asarray(samples, dtype=np.float32).reshape(-1)
    fingerprint = _extract(audio)
    if for_index:
        hashes = list(fingerprint["hashes"])
        for shift in (HOP // 4, HOP // 2, (3 * HOP) // 4):
            if shift >= len(audio):
                continue
            hashes.extend(_extract(audio[shift:])["hashes"])
        fingerprint["hashes"] = hashes
    return fingerprint


def _extract(samples: np.ndarray) -> dict[str, Any]:
    magnitude = _magnitude(samples)
    peaks = _peaks(magnitude)
    hashes = _pair_hashes(peaks)
    return {
        "schemaVersion": SCHEMA_VERSION,
        "extractorVersion": EXTRACTOR_VERSION,
        "profileVersion": PROFILE_VERSION,
        "sampleRate": SAMPLE_RATE,
        "timeUnit": TIME_UNIT,
        "hopSize": HOP,
        "hashFormat": HASH_FORMAT,
        "peakCount": len(peaks),
        "durationMs": int(round(len(samples) / SAMPLE_RATE * 1000)),
        "hashes": [{"hash": int(h), "offsetFrame": int(offset)} for h, offset in hashes],
    }


def _magnitude(samples: np.ndarray) -> np.ndarray:
    window = np.hanning(N_FFT).astype(np.float32)
    if len(samples) < N_FFT:
        padded = np.zeros(N_FFT, dtype=np.float32)
        padded[: len(samples)] = samples
        samples = padded
    frame_count = 1 + (len(samples) - N_FFT) // HOP
    bins = N_FFT // 2 + 1
    spec = np.empty((frame_count, bins), dtype=np.float64)
    for index in range(frame_count):
        start = index * HOP
        frame = samples[start : start + N_FFT] * window
        spec[index] = np.abs(np.fft.rfft(frame))
    return spec


def _peaks(spec: np.ndarray) -> list[tuple[int, int, float]]:
    frame_count, bin_count = spec.shape
    found: list[tuple[int, int, float]] = []
    for time_index in range(frame_count):
        frame_peaks: list[tuple[int, float]] = []
        row = spec[time_index]
        for freq in range(1, bin_count - 1):
            magnitude = float(row[freq])
            if magnitude <= 0:
                continue
            left = max(0, freq - FREQ_NEIGHBORHOOD)
            right = min(bin_count, freq + FREQ_NEIGHBORHOOD + 1)
            neighbourhood = row[left:right]
            if magnitude != float(neighbourhood.max()):
                continue
            if int(np.count_nonzero(neighbourhood == magnitude)) != 1:
                continue
            frame_peaks.append((freq, magnitude))
        frame_peaks.sort(key=lambda item: (-item[1], item[0]))
        for freq, magnitude in frame_peaks[:PEAKS_PER_FRAME]:
            found.append((time_index, freq, magnitude))
    found.sort(key=lambda item: (item[0], item[1]))
    return found


def _pair_hashes(peaks: list[tuple[int, int, float]]) -> list[tuple[int, int]]:
    hashes: list[tuple[int, int]] = []
    for index, (anchor_time, anchor_freq, _) in enumerate(peaks):
        emitted = 0
        for target_time, target_freq, _ in peaks[index + 1 :]:
            delta = target_time - anchor_time
            if delta < DT_MIN:
                continue
            if delta > DT_MAX:
                break
            hashes.append((pack_hash(anchor_freq, target_freq, delta), anchor_time))
            emitted += 1
            if emitted >= FANOUT:
                break
    return hashes
