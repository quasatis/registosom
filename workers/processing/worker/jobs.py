from __future__ import annotations

import hashlib
import json
import os
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from acr.evaluate import run_synthetic
from acr.fingerprints import extract_samples
from acr.index import build_index, connect
from acr.normalize import DecodeError, decode_file
from acr.profile import ENGINE_VERSION, EXTRACTOR_VERSION, PROFILE_VERSION, SCORE_UNIT
from acr.evaluate import recognize_samples
from worker.db import connect as db_connect
from worker import storage, strapi


def handle(job: dict) -> dict:
    payload = parse_json(job["payload_json"])
    if job["type"] == "reference-import":
        return import_batch(job["organisation_id"], payload["batchId"])
    if job["type"] == "publish-index":
        return publish_index(job["organisation_id"])
    if job["type"] == "refresh-recording":
        return refresh_recording(job["organisation_id"], payload["recordingDocumentId"])
    if job["type"] == "evaluation":
        return evaluate(job["organisation_id"], payload["runId"])
    if job["type"] == "monitor-window":
        return monitor_window(job["organisation_id"], payload["windowId"])
    raise RuntimeError(f"Trabalho desconhecido: {job['type']}")


def recognize(organisation_id: str, scenario_id: str, object_key: str) -> dict:
    scenario = fetchone("SELECT * FROM recognition_scenario WHERE id = %s AND organisation_id = %s", (scenario_id, organisation_id))
    if not scenario:
        raise WorkerError(404, "NOT_FOUND", "Cenário não encontrado.")
    publication = fetchone(
        "SELECT * FROM index_publication WHERE organisation_id = %s AND status = 'active' ORDER BY created_at DESC LIMIT 1",
        (organisation_id,),
    )
    if not publication:
        raise WorkerError(409, "NO_ACTIVE_INDEX", "Ainda não existe um índice activo.")
    index_path = cache_index(publication)
    samples = decode_bytes(storage.get_bytes(object_key), ".audio")
    decision = recognize_samples(samples, index_path, parse_json(scenario["thresholds_json"]))
    return {
        "decision": decision["decision"],
        "score": decision["score"],
        "recordingDocumentId": decision["recordingDocumentId"],
        "offsetMs": decision["offsetMs"],
        "durationMs": decision["durationMs"],
        "engineVersion": ENGINE_VERSION,
        "indexVersion": publication["version_label"],
        "candidates": decision["candidates"],
        "parameters": {
            "thresholds": decision["thresholds"],
            "profileVersion": PROFILE_VERSION,
            "extractorVersion": EXTRACTOR_VERSION,
            "scoreUnit": SCORE_UNIT,
            "scoreMeansProbability": False,
        },
    }


OFFSET_TOLERANCE_MS = 2500
CLOSE_AFTER_MS = 6000


def monitor_window(organisation_id: str, window_id: str) -> dict:
    window = fetchone("SELECT * FROM monitor_window WHERE id = %s AND organisation_id = %s", (window_id, organisation_id))
    if not window:
        raise WorkerError(404, "NOT_FOUND", "Janela não encontrada.")
    source = fetchone("SELECT * FROM monitor_source WHERE id = %s", (window["source_id"],))
    scenario = fetchone(
        "SELECT * FROM recognition_scenario WHERE organisation_id = %s AND name = 'laboratorio' AND active = 1 ORDER BY version DESC LIMIT 1",
        (organisation_id,),
    )
    if not scenario:
        raise WorkerError(409, "SCENARIO_MISSING", "Ainda não existe um cenário de laboratório.")
    age_ms = millis_between(window["started_at"], datetime.now(timezone.utc))
    if age_ms > 30000:
        execute(
            "UPDATE monitor_window SET status = 'failed', error_message = %s WHERE id = %s",
            ("janela expirada", window_id),
        )
        return {"windowId": window_id, "decision": None, "skipped": True}
    execute("UPDATE monitor_window SET status = 'processing' WHERE id = %s", (window_id,))
    close_stale_airplays(str(source["id"]), window["started_at"])
    try:
        result = recognize(organisation_id, str(scenario["id"]), window["object_key"])
    except Exception as error:
        execute(
            "UPDATE monitor_window SET status = 'failed', error_message = %s WHERE id = %s",
            (str(error)[:500], window_id),
        )
        raise
    detection_id = str(uuid.uuid4())
    score = result.get("score") or {}
    duration_ms = int(result.get("durationMs") or 0)
    execute(
        """INSERT INTO detection
           (id, organisation_id, scenario_id, scenario_version, query_object_key, recording_document_id, decision,
            score_value, score_unit, offset_ms, query_start_ms, query_end_ms, engine_version, index_version,
            parameters_json, candidates_json, created_at)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 0, %s, %s, %s, %s, %s, UTC_TIMESTAMP(3))""",
        (
            detection_id,
            organisation_id,
            scenario["id"],
            scenario["version"],
            window["object_key"],
            result.get("recordingDocumentId"),
            result["decision"],
            score.get("value") if isinstance(score, dict) else None,
            (score.get("unit") if isinstance(score, dict) else None) or SCORE_UNIT,
            result.get("offsetMs"),
            duration_ms,
            result["engineVersion"],
            result.get("indexVersion"),
            json.dumps(result.get("parameters") or {}),
            json.dumps(result.get("candidates") or []),
        ),
    )
    execute(
        """UPDATE monitor_window
           SET status = 'succeeded', detection_id = %s, decision = %s, recording_document_id = %s, offset_ms = %s, error_message = NULL
           WHERE id = %s""",
        (detection_id, result["decision"], result.get("recordingDocumentId"), result.get("offsetMs"), window_id),
    )
    aggregate_airplay(source, window, result)
    return {"windowId": window_id, "decision": result["decision"], "recordingDocumentId": result.get("recordingDocumentId")}


def close_stale_airplays(source_id: str, started_at) -> None:
    execute(
        """UPDATE airplay
           SET status = 'closed', updated_at = UTC_TIMESTAMP(3)
           WHERE source_id = %s AND status = 'open'
             AND ended_at < DATE_SUB(%s, INTERVAL 6 SECOND)""",
        (source_id, started_at),
    )


def aggregate_airplay(source: dict, window: dict, result: dict) -> None:
    source_id = str(source["id"])
    organisation_id = str(source["organisation_id"])
    started_at = window["started_at"]
    ended_at = window["ended_at"]
    accepted = result.get("decision") == "accepted" and result.get("recordingDocumentId")
    if not accepted:
        execute(
            """UPDATE monitor_source
               SET candidate_recording_id = NULL, candidate_started_at = NULL, candidate_offset_ms = NULL,
                   candidate_count = 0, last_window_started_at = %s, updated_at = UTC_TIMESTAMP(3)
               WHERE id = %s""",
            (started_at, source_id),
        )
        return

    recording_id = str(result["recordingDocumentId"])
    offset_ms = int(result["offsetMs"] or 0)
    fresh = fetchone("SELECT * FROM monitor_source WHERE id = %s", (source_id,))
    coherent = False
    if (
        fresh
        and fresh.get("candidate_recording_id") == recording_id
        and fresh.get("last_window_started_at") is not None
        and fresh.get("candidate_offset_ms") is not None
    ):
        wall_ms = millis_between(fresh["last_window_started_at"], started_at)
        offset_delta = offset_ms - int(fresh["candidate_offset_ms"])
        coherent = wall_ms >= 0 and abs(offset_delta - wall_ms) <= OFFSET_TOLERANCE_MS and wall_ms <= CLOSE_AFTER_MS + 4000

    if not coherent:
        execute(
            """UPDATE monitor_source
               SET candidate_recording_id = %s, candidate_started_at = %s, candidate_offset_ms = %s,
                   candidate_count = 1, last_window_started_at = %s, updated_at = UTC_TIMESTAMP(3)
               WHERE id = %s""",
            (recording_id, started_at, offset_ms, started_at, source_id),
        )
        return

    count = int(fresh["candidate_count"] or 0) + 1
    candidate_started = fresh["candidate_started_at"]
    execute(
        """UPDATE monitor_source
           SET candidate_offset_ms = %s, candidate_count = %s, last_window_started_at = %s, updated_at = UTC_TIMESTAMP(3)
           WHERE id = %s""",
        (offset_ms, count, started_at, source_id),
    )
    if count < 2:
        return
    open_play = fetchone(
        "SELECT * FROM airplay WHERE source_id = %s AND status = 'open' ORDER BY started_at DESC LIMIT 1",
        (source_id,),
    )
    if open_play and open_play["recording_document_id"] == recording_id:
        execute(
            """UPDATE airplay
               SET ended_at = %s, window_count = window_count + 1, updated_at = UTC_TIMESTAMP(3)
               WHERE id = %s""",
            (ended_at, open_play["id"]),
        )
        return
    if open_play:
        execute(
            "UPDATE airplay SET status = 'closed', updated_at = UTC_TIMESTAMP(3) WHERE id = %s",
            (open_play["id"],),
        )
    execute(
        """INSERT INTO airplay
           (id, organisation_id, source_id, recording_document_id, started_at, ended_at, status, window_count, created_at, updated_at)
           VALUES (%s, %s, %s, %s, %s, %s, 'open', %s, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))""",
        (str(uuid.uuid4()), organisation_id, source_id, recording_id, candidate_started, ended_at, count),
    )


def millis_between(earlier, later) -> int:
    def as_datetime(value):
        if isinstance(value, datetime):
            return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        text = str(value).replace(" ", "T")
        parsed = datetime.fromisoformat(text)
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)

    return int(round((as_datetime(later) - as_datetime(earlier)).total_seconds() * 1000))


def import_batch(organisation_id: str, batch_id: str) -> dict:
    organisation = fetchone("SELECT * FROM organisation_ref WHERE id = %s", (organisation_id,))
    items = fetchall("SELECT * FROM import_item WHERE batch_id = %s ORDER BY item_key", (batch_id,))
    validated = False
    for item in items:
        metadata = parse_json(item["metadata_json"])
        try:
            samples = decode_bytes(storage.get_bytes(item["object_key"]), Path(item["filename"]).suffix or ".audio")
        except DecodeError as error:
            mark_item(item["id"], "failed", "UNDECODABLE_AUDIO", str(error)[:500])
            continue
        existing = fetchone(
            "SELECT * FROM reference_asset WHERE organisation_id = %s AND checksum_sha256 = %s",
            (organisation_id, item["checksum_sha256"]),
        )
        if existing:
            execute(
                """UPDATE import_item
                   SET status = 'succeeded', recording_document_id = %s, asset_id = %s, reused = 1, error_code = NULL
                   WHERE id = %s""",
                (existing["recording_document_id"], existing["id"], item["id"]),
            )
            continue
        recording_id = metadata.get("recordingDocumentId")
        if recording_id:
            recording = strapi.get_recording(recording_id)
            organisation_document = (recording.get("organisation") or {}).get("documentId")
            if organisation_document != organisation["document_id"]:
                mark_item(item["id"], "failed", "ORGANISATION_MISMATCH", "A gravação pertence a outra organização.")
                continue
        else:
            created = strapi.create_recording(
                {
                    "title": metadata.get("title"),
                    "artist": metadata.get("artist"),
                    "versionLabel": metadata.get("versionLabel"),
                    "origin": metadata.get("origin"),
                    "isrc": metadata.get("isrc"),
                    "durationMs": duration_ms(samples),
                    "authorizationStatus": "missing",
                    "organisation": {"connect": [organisation["document_id"]]},
                }
            )
            recording = created
            recording_id = created["documentId"]
        asset_id = str(uuid.uuid4())
        audio_key = f"audio/{organisation_id}/{asset_id}"
        storage.put_bytes(audio_key, storage.get_bytes(item["object_key"]), "application/octet-stream")
        execute(
            """INSERT INTO reference_asset
               (id, organisation_id, recording_document_id, checksum_sha256, object_key, format, byte_size, duration_ms, created_at)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, UTC_TIMESTAMP(3))""",
            (
                asset_id,
                organisation_id,
                recording_id,
                item["checksum_sha256"],
                audio_key,
                Path(item["filename"]).suffix.lower().lstrip(".") or "bin",
                len(samples.tobytes()),
                duration_ms(samples),
            ),
        )
        fingerprint_id = str(uuid.uuid4())
        execute(
            """INSERT INTO fingerprint_version
               (id, organisation_id, asset_id, recording_document_id, extractor_version, profile_version, state, created_at, updated_at)
               VALUES (%s, %s, %s, %s, %s, %s, 'received', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))""",
            (fingerprint_id, organisation_id, asset_id, recording_id, EXTRACTOR_VERSION, PROFILE_VERSION),
        )
        status = recording.get("authorizationStatus", "missing")
        if status == "authorized":
            store_fingerprint(fingerprint_id, recording_id, samples)
            validated = True
            write_audit(organisation_id, "recording", recording_id, "extracção autorizada", None, {"state": "validated"})
        elif status == "suspended":
            set_fingerprint_state(fingerprint_id, "suspended", "AUTHORIZATION_SUSPENDED", "A autorização está suspensa.")
        else:
            set_fingerprint_state(fingerprint_id, "rejected", "AUTHORIZATION_MISSING", "A indexação exige autorização.")
        execute(
            """UPDATE import_item
               SET status = 'succeeded', recording_document_id = %s, asset_id = %s, reused = 0
               WHERE id = %s""",
            (recording_id, asset_id, item["id"]),
        )
    items = fetchall("SELECT status FROM import_item WHERE batch_id = %s", (batch_id,))
    execute("UPDATE import_batch SET status = %s, updated_at = UTC_TIMESTAMP(3) WHERE id = %s", (batch_status(items), batch_id))
    if validated:
        enqueue(organisation_id, "publish-index", {"reason": "import"})
    return {"batchId": batch_id, "status": batch_status(items)}


def refresh_recording(organisation_id: str, recording_document_id: str) -> dict:
    recording = strapi.get_recording(recording_document_id)
    fingerprint = fetchone(
        """SELECT * FROM fingerprint_version
           WHERE organisation_id = %s AND recording_document_id = %s
           ORDER BY updated_at DESC LIMIT 1""",
        (organisation_id, recording_document_id),
    )
    if not fingerprint:
        return {"skipped": True}
    status = recording.get("authorizationStatus", "missing")
    if status == "suspended":
        set_fingerprint_state(fingerprint["id"], "suspended", "AUTHORIZATION_SUSPENDED", "A autorização está suspensa.")
    elif status != "authorized":
        set_fingerprint_state(fingerprint["id"], "rejected", "AUTHORIZATION_MISSING", "A indexação exige autorização.")
    elif fingerprint["landmark_object_key"]:
        set_fingerprint_state(fingerprint["id"], "validated", None, None)
    else:
        asset = fetchone("SELECT * FROM reference_asset WHERE id = %s", (fingerprint["asset_id"],))
        samples = decode_bytes(storage.get_bytes(asset["object_key"]), ".audio")
        store_fingerprint(fingerprint["id"], recording_document_id, samples)
    enqueue(organisation_id, "publish-index", {"reason": "refresh", "recordingDocumentId": recording_document_id})
    return {"recordingDocumentId": recording_document_id}


def publish_index(organisation_id: str) -> dict:
    rows = fetchall(
        """SELECT * FROM fingerprint_version
           WHERE organisation_id = %s AND extractor_version = %s AND profile_version = %s
             AND state IN ('validated', 'indexed')""",
        (organisation_id, EXTRACTOR_VERSION, PROFILE_VERSION),
    )
    included: dict[str, list[dict]] = {}
    for row in rows:
        recording = strapi.get_recording(row["recording_document_id"])
        if recording.get("authorizationStatus") != "authorized" or not row["landmark_object_key"]:
            next_state = "suspended" if recording.get("authorizationStatus") == "suspended" else "rejected"
            set_fingerprint_state(row["id"], next_state, "NOT_AUTHORIZED", "Retirada do índice.")
            continue
        fingerprint = json.loads(storage.get_bytes(row["landmark_object_key"]))
        included[row["recording_document_id"]] = fingerprint["hashes"]
    if not included:
        execute("UPDATE index_publication SET status = 'superseded' WHERE organisation_id = %s AND status = 'active'", (organisation_id,))
        return {"indexed": 0}
    version = f"perfil-1-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S')}-{uuid.uuid4().hex[:8]}"
    publication_id = str(uuid.uuid4())
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "index.sqlite"
        build_index(path, included)
        payload = path.read_bytes()
    digest = hashlib.sha256(payload).hexdigest()
    artifact_key = f"indexes/{organisation_id}/{version}.sqlite"
    storage.put_bytes(artifact_key, payload, "application/vnd.sqlite3")
    execute("UPDATE index_publication SET status = 'superseded' WHERE organisation_id = %s AND status = 'active'", (organisation_id,))
    execute(
        """INSERT INTO index_publication
           (id, organisation_id, version_label, extractor_version, profile_version, status, artifact_key, checksum_sha256, created_at)
           VALUES (%s, %s, %s, %s, %s, 'active', %s, %s, UTC_TIMESTAMP(3))""",
        (publication_id, organisation_id, version, EXTRACTOR_VERSION, PROFILE_VERSION, artifact_key, digest),
    )
    for recording_id in included:
        execute(
            """UPDATE fingerprint_version
               SET state = 'indexed', index_publication_id = %s, updated_at = UTC_TIMESTAMP(3)
               WHERE organisation_id = %s AND recording_document_id = %s AND state IN ('validated', 'indexed')""",
            (publication_id, organisation_id, recording_id),
        )
    return {"version": version, "indexed": len(included)}


def evaluate(organisation_id: str, run_id: str) -> dict:
    run = fetchone("SELECT * FROM evaluation_run WHERE id = %s AND organisation_id = %s", (run_id, organisation_id))
    scenario = fetchone("SELECT * FROM recognition_scenario WHERE id = %s", (run["scenario_id"],))
    execute("UPDATE evaluation_run SET status = 'running' WHERE id = %s", (run_id,))
    try:
        synthetic = run_synthetic(parse_json(scenario["thresholds_json"]))
        metrics = {
            "synthetic": synthetic["metrics"],
            "authorized": authorized_block(organisation_id, parse_json(scenario["thresholds_json"])),
            "productionCatalog": production_catalog(organisation_id),
        }
    except Exception as error:
        execute(
            "UPDATE evaluation_run SET status = 'failed', error_message = %s WHERE id = %s",
            (str(error)[:500], run_id),
        )
        raise
    for item in synthetic["items"]:
        execute(
            """INSERT INTO evaluation_item
               (id, run_id, item_key, label, decision, expected_recording_id, actual_recording_id, offset_error_ms, latency_ms)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                str(uuid.uuid4()),
                run_id,
                item["itemKey"],
                item["label"],
                item["decision"],
                item["expectedRecordingId"],
                item["actualRecordingId"],
                item["offsetErrorMs"],
                item["latencyMs"],
            ),
        )
    execute(
        """UPDATE evaluation_run
           SET status = 'succeeded', metrics_json = %s, index_version = %s, engine_version = %s
           WHERE id = %s""",
        (json.dumps(metrics), synthetic["indexVersion"], ENGINE_VERSION, run_id),
    )
    return {"runId": run_id, "status": "succeeded"}


def authorized_block(organisation_id: str, thresholds: dict) -> dict | None:
    manifest_path = Path(os.environ.get("AUTHORIZED_MANIFEST", "/datasets/autorizado/manifest.json"))
    if not manifest_path.exists():
        return None
    publication = fetchone(
        "SELECT * FROM index_publication WHERE organisation_id = %s AND status = 'active' LIMIT 1",
        (organisation_id,),
    )
    if not publication:
        return {"error": "NO_ACTIVE_INDEX"}
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    index_path = cache_index(publication)
    items = []
    audio_ms = 0
    for entry in manifest.get("items", []):
        audio_path = manifest_path.parent / entry["audio"]
        samples = decode_file(str(audio_path))
        decision = recognize_samples(samples, index_path, thresholds)
        audio_ms += int(decision["durationMs"])
        offset_error = None
        if entry.get("expectedOffsetMs") is not None and decision.get("offsetMs") is not None and decision["decision"] == "accepted":
            offset_error = abs(int(decision["offsetMs"]) - int(entry["expectedOffsetMs"]))
        items.append(
            {
                "label": entry["label"],
                "decision": decision["decision"],
                "expectedRecordingId": entry.get("expectedRecordingId"),
                "actualRecordingId": decision["recordingDocumentId"],
                "offsetErrorMs": offset_error,
                "latencyMs": decision["latencyMs"],
            }
        )
    from acr.evaluate import _metrics

    indexed = fetchone("SELECT COUNT(*) AS total FROM fingerprint_version WHERE organisation_id = %s AND state = 'indexed'", (organisation_id,))
    catalog = production_catalog(organisation_id)
    metrics = _metrics(items, audio_ms, int(indexed["total"]), int(catalog["authorized"] or 0))
    return metrics


def production_catalog(organisation_id: str) -> dict:
    organisation = fetchone("SELECT * FROM organisation_ref WHERE id = %s", (organisation_id,))
    recordings = [
        item
        for item in strapi.list_recordings()
        if (item.get("organisation") or {}).get("documentId") == organisation["document_id"]
    ]
    authorized = [item for item in recordings if item.get("authorizationStatus") == "authorized"]
    indexed_rows = fetchall(
        "SELECT recording_document_id FROM fingerprint_version WHERE organisation_id = %s AND state = 'indexed'",
        (organisation_id,),
    )
    indexed_ids = {row["recording_document_id"] for row in indexed_rows}
    indexed = [item for item in authorized if item["documentId"] in indexed_ids]
    return {
        "authorized": len(authorized),
        "indexed": len(indexed),
        "coverage": (len(indexed) / len(authorized)) if authorized else None,
    }


def store_fingerprint(fingerprint_id: str, recording_id: str, samples: np.ndarray) -> None:
    fingerprint = extract_samples(samples, for_index=True)
    key = f"fingerprints/{fingerprint_id}.json"
    storage.put_bytes(key, json.dumps(fingerprint).encode("utf-8"), "application/json")
    execute(
        """UPDATE fingerprint_version
           SET state = 'validated', landmark_object_key = %s, landmark_count = %s, error_code = NULL, error_message = NULL,
               updated_at = UTC_TIMESTAMP(3)
           WHERE id = %s""",
        (key, fingerprint["peakCount"], fingerprint_id),
    )


def set_fingerprint_state(fingerprint_id: str, state: str, code: str | None, message: str | None) -> None:
    execute(
        """UPDATE fingerprint_version
           SET state = %s, error_code = %s, error_message = %s, updated_at = UTC_TIMESTAMP(3)
           WHERE id = %s""",
        (state, code, message, fingerprint_id),
    )


def enqueue(organisation_id: str, job_type: str, payload: dict) -> None:
    execute(
        """INSERT INTO job
           (id, organisation_id, type, idempotency_key, payload_hash, payload_json, status, available_at, created_at, updated_at)
           VALUES (%s, %s, %s, %s, %s, %s, 'pending', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))""",
        (
            str(uuid.uuid4()),
            organisation_id,
            job_type,
            f"{job_type}:{uuid.uuid4()}",
            hashlib.sha256(json.dumps(payload, sort_keys=True).encode("utf-8")).hexdigest(),
            json.dumps(payload),
        ),
    )


def cache_index(publication: dict) -> str:
    directory = Path("/tmp/acr-indexes")
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / f"{publication['version_label']}.sqlite"
    if not path.exists():
        path.write_bytes(storage.get_bytes(publication["artifact_key"]))
    connection = connect(path)
    connection.close()
    return str(path)


def decode_bytes(payload: bytes, suffix: str) -> np.ndarray:
    with tempfile.NamedTemporaryFile(suffix=suffix or ".bin", delete=False) as handle:
        handle.write(payload)
        path = handle.name
    try:
        return decode_file(path)
    finally:
        os.unlink(path)


def duration_ms(samples: np.ndarray) -> int:
    from acr.profile import SAMPLE_RATE

    return int(round(len(samples) / SAMPLE_RATE * 1000))


def mark_item(item_id: str, status: str, code: str, message: str) -> None:
    execute(
        "UPDATE import_item SET status = %s, error_code = %s, error_message = %s WHERE id = %s",
        (status, code, message[:512], item_id),
    )


def batch_status(items: list[dict]) -> str:
    statuses = [item["status"] for item in items]
    if any(status == "pending" for status in statuses):
        return "processing"
    if statuses and all(status == "succeeded" for status in statuses):
        return "completed"
    if any(status == "succeeded" for status in statuses):
        return "completed_with_errors"
    return "failed"


def write_audit(organisation_id: str, entity_type: str, entity_id: str, reason: str, before: dict | None, after: dict | None) -> None:
    execute(
        """INSERT INTO audit_event
           (id, organisation_id, actor_id, occurred_at, reason, entity_type, entity_id, before_json, after_json)
           VALUES (%s, %s, NULL, UTC_TIMESTAMP(3), %s, %s, %s, %s, %s)""",
        (str(uuid.uuid4()), organisation_id, reason, entity_type, entity_id, json.dumps(before) if before else None, json.dumps(after) if after else None),
    )


def fetchone(sql: str, params: tuple):
    connection = db_connect()
    try:
        with connection.cursor() as cursor:
            cursor.execute(sql, params)
            return cursor.fetchone()
    finally:
        connection.close()


def fetchall(sql: str, params: tuple):
    connection = db_connect()
    try:
        with connection.cursor() as cursor:
            cursor.execute(sql, params)
            return list(cursor.fetchall())
    finally:
        connection.close()


def execute(sql: str, params: tuple) -> None:
    connection = db_connect()
    try:
        with connection.cursor() as cursor:
            cursor.execute(sql, params)
    finally:
        connection.close()


def parse_json(value):
    if isinstance(value, str):
        return json.loads(value)
    return value


class WorkerError(Exception):
    def __init__(self, status_code: int, code: str, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
