from __future__ import annotations

import numpy as np

from acr.profile import SAMPLE_RATE

SYNTHETIC_VERSION = "synthetic-v1"


def chirp(duration_s: float, f0: float, f1: float) -> np.ndarray:
    count = int(round(duration_s * SAMPLE_RATE))
    times = np.arange(count, dtype=np.float64) / SAMPLE_RATE
    slope = (f1 - f0) / duration_s
    phase = 2 * np.pi * (f0 * times + 0.5 * slope * times * times)
    envelope = np.ones(count, dtype=np.float64)
    fade = min(int(0.02 * SAMPLE_RATE), max(count // 4, 1))
    envelope[:fade] = np.linspace(0.0, 1.0, fade, endpoint=False)
    envelope[-fade:] = np.linspace(1.0, 0.0, fade, endpoint=False)
    return (0.7 * np.sin(phase) * envelope).astype(np.float32)


def noise(duration_s: float, seed: int) -> np.ndarray:
    count = int(round(duration_s * SAMPLE_RATE))
    generator = np.random.default_rng(seed)
    return (0.2 * generator.standard_normal(count)).astype(np.float32)


def silence(duration_s: float) -> np.ndarray:
    return np.zeros(int(round(duration_s * SAMPLE_RATE)), dtype=np.float32)


def cut(samples: np.ndarray, start_s: float, duration_s: float) -> np.ndarray:
    start = int(round(start_s * SAMPLE_RATE))
    end = start + int(round(duration_s * SAMPLE_RATE))
    return np.array(samples[start:end], dtype=np.float32, copy=True)


def reference_signals() -> dict[str, np.ndarray]:
    primary = chirp(3.0, 180, 2200)
    return {
        "ref-a": primary,
        "ref-a-dup": np.array(primary, copy=True),
        "ref-b": chirp(3.0, 400, 3500),
        "ref-c": chirp(3.0, 900, 1600),
    }
