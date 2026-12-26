import tempfile
import wave
from pathlib import Path

import numpy as np
import pytest

from acr.evaluate import recognize_samples, run_synthetic
from acr.fingerprints import extract_samples
from acr.index import build_index, connect
from acr.normalize import DecodeError, decode_file, ffmpeg_available
from acr.profile import DEFAULT_THRESHOLDS, SAMPLE_RATE
from acr.synthetic import chirp, cut, noise, reference_signals, silence


def test_same_samples_produce_the_same_hashes():
    samples = chirp(2.0, 200, 1800)
    first = extract_samples(samples)
    second = extract_samples(np.array(samples, copy=True))
    assert first["hashes"] == second["hashes"]
    assert first["peakCount"] == second["peakCount"]
    assert len(first["hashes"]) > 0


def test_slice_of_indexed_reference_is_accepted_near_the_cut():
    references = reference_signals()
    index_path = _index({"ref-b": references["ref-b"]})
    query = cut(references["ref-b"], 0.5, 1.6)
    decision = recognize_samples(query, index_path, DEFAULT_THRESHOLDS)
    assert decision["decision"] == "accepted"
    assert decision["recordingDocumentId"] == "ref-b"
    assert decision["score"]["unit"] == "alignment_votes"
    assert "probability" not in decision["score"]["unit"]
    assert abs(decision["offsetMs"] - 500) <= 400


def test_noise_is_unknown_and_not_forced_to_the_nearest_reference():
    references = reference_signals()
    index_path = _index({"ref-a": references["ref-a"], "ref-b": references["ref-b"]})
    decision = recognize_samples(noise(2.0, seed=1), index_path, DEFAULT_THRESHOLDS)
    assert decision["decision"] == "unknown"
    assert decision["recordingDocumentId"] is None


def test_silence_and_short_clip_are_insufficient_signal():
    index_path = _index({"ref-b": reference_signals()["ref-b"]})
    silence_decision = recognize_samples(silence(1.0), index_path, DEFAULT_THRESHOLDS)
    short_decision = recognize_samples(cut(reference_signals()["ref-b"], 0.2, 0.05), index_path, DEFAULT_THRESHOLDS)
    assert silence_decision["decision"] == "insufficient_signal"
    assert short_decision["decision"] == "insufficient_signal"


def test_identical_pair_is_ambiguous():
    references = reference_signals()
    index_path = _index({"ref-a": references["ref-a"], "ref-a-dup": references["ref-a-dup"]})
    decision = recognize_samples(cut(references["ref-a"], 0.8, 1.6), index_path, DEFAULT_THRESHOLDS)
    assert decision["decision"] == "ambiguous"
    assert decision["recordingDocumentId"] is None
    assert len(decision["candidates"]) >= 2


def test_recording_left_out_of_the_index_is_not_matched():
    references = reference_signals()
    index_path = _index({"ref-a": references["ref-a"]})
    decision = recognize_samples(cut(references["ref-c"], 0.2, 1.6), index_path, DEFAULT_THRESHOLDS)
    assert decision["decision"] == "unknown"
    connection = connect(index_path)
    try:
        present = {row[0] for row in connection.execute("SELECT DISTINCT recording_id FROM postings")}
    finally:
        connection.close()
    assert "ref-c" not in present


def test_synthetic_evaluation_is_reproducible():
    first = run_synthetic(DEFAULT_THRESHOLDS)
    second = run_synthetic(DEFAULT_THRESHOLDS)
    assert _stable(first["metrics"]) == _stable(second["metrics"])
    assert [(item["itemKey"], item["decision"], item["actualRecordingId"]) for item in first["items"]] == [
        (item["itemKey"], item["decision"], item["actualRecordingId"]) for item in second["items"]
    ]
    assert first["metrics"]["precision"] == 1
    assert first["metrics"]["recall"] == 1
    labels = {item["itemKey"]: item["decision"] for item in first["items"]}
    assert labels["q-unknown-noise"] == "unknown"
    assert labels["q-silence"] == "insufficient_signal"
    assert labels["q-ambiguous-a"] == "ambiguous"
    assert labels["q-match-b"] == "accepted"


def test_ffmpeg_rejects_a_text_file(tmp_path: Path):
    if not ffmpeg_available():
        pytest.skip("ffmpeg is not installed")
    bogus = tmp_path / "nota.txt"
    bogus.write_text("isto não é áudio", encoding="utf-8")
    with pytest.raises(DecodeError):
        decode_file(str(bogus))


def test_ffmpeg_round_trip_keeps_the_hash(tmp_path: Path):
    if not ffmpeg_available():
        pytest.skip("ffmpeg is not installed")
    samples = chirp(1.5, 300, 1200)
    wav_path = tmp_path / "chirp.wav"
    _write_wav(wav_path, samples)
    decoded = decode_file(str(wav_path))
    assert extract_samples(decoded)["hashes"] == extract_samples(samples)["hashes"]


def _stable(metrics: dict) -> dict:
    return {key: value for key, value in metrics.items() if key != "meanLatencyMs"}


def _index(recordings: dict[str, np.ndarray]) -> str:
    directory = Path(tempfile.mkdtemp(prefix="acr-index-"))
    path = directory / "index.sqlite"
    build_index(path, {key: extract_samples(value, for_index=True)["hashes"] for key, value in recordings.items()})
    return str(path)


def _write_wav(path: Path, samples: np.ndarray) -> None:
    pcm = np.clip(samples, -1, 1)
    ints = (pcm * 32767).astype(np.int16)
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(SAMPLE_RATE)
        handle.writeframes(ints.tobytes())
