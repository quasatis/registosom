"""Versioned acoustic profile. Incompatible profiles must never share an index."""

PROFILE_VERSION = "perfil-1"
EXTRACTOR_VERSION = "landmarks-1"
ENGINE_VERSION = "acr-0.1.0"
SCHEMA_VERSION = "1"
SAMPLE_RATE = 11025
N_FFT = 1024
HOP = 256
PEAKS_PER_FRAME = 3
FREQ_NEIGHBORHOOD = 6
FANOUT = 5
DT_MIN = 1
DT_MAX = 20
HASH_FORMAT = "u32:f1_10_f2_10_dt_10"
SCORE_UNIT = "alignment_votes"
TIME_UNIT = "frame"

DEFAULT_THRESHOLDS = {
    "minPeaks": 6,
    "minVotes": 8,
    "uniquenessRatio": 1.5,
    "minAlignmentConcentration": 0.35,
}


def pack_hash(f1: int, f2: int, dt: int) -> int:
    # Two-bin frequency quantisation keeps a landmark stable across a small cut misalignment.
    return (((int(f1) // 2) & 0x3FF) << 20) | (((int(f2) // 2) & 0x3FF) << 10) | (int(dt) & 0x3FF)


def frame_to_ms(frames: int, sample_rate: int = SAMPLE_RATE, hop: int = HOP) -> int:
    return int(round(frames * hop / sample_rate * 1000))
