from __future__ import annotations

from fastapi import FastAPI
from pydantic import BaseModel

from worker.jobs import WorkerError, recognize

app = FastAPI()


class RecognizeRequest(BaseModel):
    scenarioId: str
    objectKey: str
    organisationId: str


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/internal/recognize")
def recognize_route(body: RecognizeRequest):
    try:
        return recognize(body.organisationId, body.scenarioId, body.objectKey)
    except WorkerError as error:
        from fastapi.responses import JSONResponse

        return JSONResponse(status_code=error.status_code, content={"error": {"code": error.code, "message": str(error)}})
