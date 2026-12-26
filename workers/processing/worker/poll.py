from __future__ import annotations

import time

from worker.db import connect
from worker.jobs import handle


def poll_forever() -> None:
    reset_interrupted()
    while True:
        job = claim()
        if job is None:
            time.sleep(1)
            continue
        try:
            result = handle(job)
            finish(job["id"], "succeeded", result, None)
        except Exception as error:
            attempts = int(job["attempts"])
            if attempts < 8:
                postpone(job["id"], str(error)[:500])
            else:
                finish(job["id"], "failed", None, str(error)[:500])


def reset_interrupted() -> None:
    connection = connect()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                """UPDATE job
                   SET status = 'pending', updated_at = UTC_TIMESTAMP(3)
                   WHERE status = 'running'
                     AND type IN ('reference-import', 'publish-index', 'refresh-recording', 'evaluation', 'monitor-window')"""
            )
    finally:
        connection.close()


def claim():
    connection = connect()
    try:
        connection.begin()
        with connection.cursor() as cursor:
            cursor.execute(
                """SELECT * FROM job
                   WHERE status = 'pending' AND available_at <= UTC_TIMESTAMP(3)
                     AND type IN ('reference-import', 'publish-index', 'refresh-recording', 'evaluation', 'monitor-window')
                   ORDER BY created_at
                   LIMIT 1
                   FOR UPDATE SKIP LOCKED"""
            )
            job = cursor.fetchone()
            if not job:
                connection.commit()
                return None
            cursor.execute(
                "UPDATE job SET status = 'running', attempts = attempts + 1, updated_at = UTC_TIMESTAMP(3) WHERE id = %s",
                (job["id"],),
            )
        connection.commit()
        job["attempts"] = int(job["attempts"]) + 1
        return job
    finally:
        connection.close()


def finish(job_id: str, status: str, result, error: str | None) -> None:
    import json

    connection = connect()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                """UPDATE job
                   SET status = %s, result_json = %s, error_message = %s, updated_at = UTC_TIMESTAMP(3)
                   WHERE id = %s""",
                (status, json.dumps(result) if result is not None else None, error, job_id),
            )
    finally:
        connection.close()


def postpone(job_id: str, error: str) -> None:
    connection = connect()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                """UPDATE job
                   SET status = 'pending', error_message = %s,
                       available_at = DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 5 SECOND),
                       updated_at = UTC_TIMESTAMP(3)
                   WHERE id = %s""",
                (error, job_id),
            )
    finally:
        connection.close()
