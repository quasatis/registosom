import { createHash, randomBytes } from "node:crypto";
import multipart from "@fastify/multipart";
import bcrypt from "bcryptjs";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { z } from "zod";
import { usageReportCsv, usageReportPdf, usageReportXlsx } from "./usage-report-export.js";
import { coverageInPeriod } from "./coverage.js";
import { loadCoverageIntervals, recordCoverageWindow } from "./coverage-store.js";
import { asJson, newId, pool, query, sha256, type SqlRow } from "./db.js";
import { HttpError } from "./errors.js";
import { canonicalImportHash } from "./idempotency.js";
import { putObject } from "./storage.js";
import { createRecording, getRecording, listRecordings, updateRecordingAuthorization } from "./strapi.js";

type Role = "administrador" | "gestor_repertorio" | "auditor";

type AuthUser = {
  id: string;
  email: string;
  displayName: string;
  organisationId: string;
  organisationDocumentId: string;
  organisationName: string;
  role: Role;
};

declare module "fastify" {
  interface FastifyRequest {
    user: AuthUser | null;
  }
}

const ISRC = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/;
const WRITE_ROLES: Role[] = ["administrador", "gestor_repertorio"];
const maxFileBytes = 128 * 1024 * 1024;
const maxFileLabel = `${maxFileBytes / (1024 * 1024)} MB`;

const manifestSchema = z.object({
  items: z
    .array(
      z.object({
        itemKey: z.string().min(1).max(128),
        filename: z.string().min(1).max(255),
        title: z.string().min(1).max(255).optional(),
        artist: z.string().min(1).max(255).optional(),
        versionLabel: z.string().max(255).optional(),
        origin: z.string().max(255).optional(),
        isrc: z.string().max(32).optional(),
        recordingDocumentId: z.string().min(1).max(64).optional(),
      }),
    )
    .min(1)
    .max(50),
});

const recordingSchema = z.object({
  title: z.string().min(1).max(255),
  artist: z.string().min(1).max(255),
  versionLabel: z.string().max(255).optional(),
  origin: z.string().max(255).optional(),
  isrc: z.string().max(32).optional(),
  durationMs: z.number().int().positive().optional(),
});

const authorizationSchema = z.object({
  authorizationStatus: z.enum(["missing", "authorized", "suspended"]),
  purpose: z.string().max(2000).optional(),
  restrictions: z.string().max(2000).optional(),
  reason: z.string().min(3).max(512),
});

const scenarioSchema = z.object({
  reason: z.string().min(3).max(512),
  thresholds: z.object({
    minPeaks: z.number().int().positive(),
    minVotes: z.number().int().positive(),
    uniquenessRatio: z.number().positive(),
    minAlignmentConcentration: z.number().min(0).max(1),
  }),
});

const evaluationSchema = z.object({
  dataset: z.enum(["synthetic"]),
  scenarioId: z.string().uuid().optional(),
});

const monitorSourceSchema = z.object({
  name: z.string().min(1).max(128),
  kind: z.enum(["stream", "device", "browser"]),
  locator: z.string().min(1).max(1024),
});

const captureStatusSchema = z.object({
  status: z.enum(["running", "error"]),
  errorMessage: z.string().max(512).nullable().optional(),
});

export async function buildApp() {
  const app = Fastify({
    logger: { redact: ["req.headers.authorization"] },
    bodyLimit: maxFileBytes * 2 + 1024 * 1024,
    genReqId: (request) => {
      const header = request.headers["x-correlation-id"];
      return typeof header === "string" && header.length > 0 ? header : newId();
    },
  });
  await app.register(multipart, {
    limits: { fileSize: maxFileBytes, files: 50, fieldSize: 1024 * 1024 },
  });

  app.addHook("onRequest", async (request) => {
    request.user = null;
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      return reply.code(error.statusCode).send({
        error: { code: error.code, message: error.message, correlationId: request.id },
      });
    }
    if (error instanceof z.ZodError) {
      return reply.code(400).send({
        error: { code: "VALIDATION_ERROR", message: "Os dados enviados não são válidos.", correlationId: request.id },
      });
    }
    const statusCode = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 500;
    if (statusCode === 413) {
      return reply.code(413).send({
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: `O ficheiro excede o tamanho máximo de ${maxFileLabel}.`,
          correlationId: request.id,
        },
      });
    }
    request.log.error({ err: error }, "pedido falhou");
    return reply.code(statusCode || 500).send({
      error: {
        code: statusCode === 400 ? "VALIDATION_ERROR" : "INTERNAL",
        message: statusCode >= 500 ? "Erro interno." : error instanceof Error ? error.message : "Pedido inválido.",
        correlationId: request.id,
      },
    });
  });

  app.get("/health", async () => ({ status: "ok" }));

  app.post("/api/v1/sessions", async (request, reply) => {
    const body = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(request.body);
    const rows = await query<SqlRow>(
      `SELECT u.id, u.email, u.password_hash, u.display_name, m.role, m.organisation_id, o.document_id, o.display_name AS organisation_name
       FROM portal_user u
       JOIN membership m ON m.user_id = u.id
       JOIN organisation_ref o ON o.id = m.organisation_id
       WHERE u.email = ?
       ORDER BY m.created_at
       LIMIT 1`,
      [body.email.toLowerCase()],
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(body.password, String(user.password_hash)))) {
      throw new HttpError(401, "INVALID_CREDENTIALS", "Correio ou palavra-passe incorrectos.");
    }
    const token = randomBytes(32).toString("hex");
    const sessionId = newId();
    await query(
      "INSERT INTO session (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 12 HOUR), UTC_TIMESTAMP(3))",
      [sessionId, user.id, sha256(token)],
    );
    return reply.code(201).send({
      token,
      user: publicUser(user),
    });
  });

  app.delete("/api/v1/sessions", async (request, reply) => {
    const token = bearer(request);
    if (token) await query("DELETE FROM session WHERE token_hash = ?", [sha256(token)]);
    return reply.code(204).send();
  });

  app.get("/api/v1/sessions", async (request) => {
    const user = await authenticate(request);
    return { user };
  });

  app.get("/api/v1/recordings", async (request) => {
    const user = await authenticate(request);
    const queryParams = request.query as { cursor?: string; q?: string; status?: string };
    const organisationRecordings = (await listRecordings()).filter((item) => item.organisationDocumentId === user.organisationDocumentId);
    organisationRecordings.sort((left, right) => left.documentId.localeCompare(right.documentId));
    const counts = {
      total: organisationRecordings.length,
      authorized: organisationRecordings.filter((item) => item.authorizationStatus === "authorized").length,
      missing: organisationRecordings.filter((item) => item.authorizationStatus === "missing").length,
      suspended: organisationRecordings.filter((item) => item.authorizationStatus === "suspended").length,
    };
    const needle = typeof queryParams.q === "string" ? queryParams.q.trim().toLowerCase() : "";
    const status = queryParams.status === "authorized" || queryParams.status === "missing" || queryParams.status === "suspended" ? queryParams.status : "";
    const recordings = organisationRecordings.filter((item) => {
      const matchesStatus = !status || item.authorizationStatus === status;
      const matchesQuery = !needle || item.title.toLowerCase().includes(needle) || item.artist.toLowerCase().includes(needle);
      return matchesStatus && matchesQuery;
    });
    const fingerprints = await latestFingerprints(user.organisationId);
    const withFingerprint = (recording: (typeof recordings)[number]) => ({
      ...recording,
      fingerprint: fingerprints.get(recording.documentId) ?? null,
    });
    const cursor = typeof queryParams.cursor === "string" ? queryParams.cursor : "";
    if (cursor) {
      const limit = pageLimit(request);
      const start = recordings.findIndex((item) => item.documentId === cursor) + 1;
      const slice = recordings.slice(Math.max(start, 0), Math.max(start, 0) + limit);
      return {
        data: slice.map(withFingerprint),
        nextCursor: start + limit < recordings.length ? slice[slice.length - 1]?.documentId ?? null : null,
        total: recordings.length,
        counts,
      };
    }
    const paged = paginateItems(recordings, request);
    return {
      ...paged,
      data: paged.data.map(withFingerprint),
      nextCursor: paged.page < paged.pageCount ? paged.data[paged.data.length - 1]?.documentId ?? null : null,
      counts,
    };
  });

  app.post("/api/v1/recordings", async (request, reply) => {
    const user = await authenticate(request, WRITE_ROLES);
    const body = recordingSchema.parse(request.body);
    assertIsrc(body.isrc);
    const created = await createRecording({
      ...body,
      authorizationStatus: "missing",
      organisationDocumentId: user.organisationDocumentId,
    });
    await audit(user, "registo de gravação", "recording", created.documentId, null, created);
    return reply.code(201).send(created);
  });

  app.post("/api/v1/recordings/:id/authorization", async (request) => {
    const user = await authenticate(request, WRITE_ROLES);
    const documentId = (request.params as { id: string }).id;
    const body = authorizationSchema.parse(request.body);
    const current = await ownedRecording(user, documentId);
    const updated = await updateRecordingAuthorization(documentId, body);
    await audit(user, body.reason, "recording", documentId, current, updated);
    await enqueue(user.organisationId, "refresh-recording", `refresh:${documentId}:${newId()}`, sha256(body.authorizationStatus), {
      recordingDocumentId: documentId,
    });
    return updated;
  });

  app.post("/api/v1/reference-imports", async (request, reply) => {
    const user = await authenticate(request, WRITE_ROLES);
    const idempotencyKey = header(request, "idempotency-key");
    if (!idempotencyKey) throw new HttpError(400, "IDEMPOTENCY_KEY_REQUIRED", "O cabeçalho Idempotency-Key é obrigatório.");
    const files = new Map<string, Buffer>();
    let manifestRaw = "";
    const parts = request.parts();
    for await (const part of parts) {
      if (part.type === "file") {
        files.set(part.filename, await part.toBuffer());
      } else if (part.fieldname === "manifest") {
        manifestRaw = String(part.value);
      }
    }
    const manifest = manifestSchema.parse(JSON.parse(manifestRaw || "{}"));
    for (const item of manifest.items) {
      assertIsrc(item.isrc);
      if (!item.recordingDocumentId && (!item.title || !item.artist)) {
        throw new HttpError(400, "VALIDATION_ERROR", `O item ${item.itemKey} precisa de título e artista, ou de uma gravação existente.`);
      }
      if (!files.has(item.filename)) {
        throw new HttpError(400, "FILE_MISSING", `Falta o ficheiro ${item.filename}.`);
      }
    }
    const checksums = manifest.items.map((item) => ({
      itemKey: item.itemKey,
      sha256: sha256(files.get(item.filename) as Buffer),
    }));
    const payloadHash = canonicalImportHash(manifest, checksums);
    const existing = await findJob(user.organisationId, idempotencyKey);
    if (existing) return replay(reply, existing, payloadHash);

    const batchId = newId();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query(
        `INSERT INTO import_batch (id, organisation_id, idempotency_key, payload_hash, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'accepted', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [batchId, user.organisationId, idempotencyKey, payloadHash],
      );
      for (const item of manifest.items) {
        const body = files.get(item.filename) as Buffer;
        const objectKey = `staging/${user.organisationId}/${batchId}/${item.itemKey}`;
        await putObject(objectKey, body);
        await connection.query(
          `INSERT INTO import_item
            (id, batch_id, item_key, filename, object_key, checksum_sha256, metadata_json, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
          [
            newId(),
            batchId,
            item.itemKey,
            item.filename,
            objectKey,
            sha256(body),
            asJson(item),
          ],
        );
      }
      await connection.query(
        `INSERT INTO job
          (id, organisation_id, type, idempotency_key, payload_hash, payload_json, status, available_at, created_at, updated_at)
         VALUES (?, ?, 'reference-import', ?, ?, ?, 'pending', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [newId(), user.organisationId, idempotencyKey, payloadHash, asJson({ batchId })],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      if (isDuplicate(error)) {
        const raced = await findJob(user.organisationId, idempotencyKey);
        if (raced) return replay(reply, raced, payloadHash);
      }
      throw error;
    } finally {
      connection.release();
    }
    const created = await batchPayload(batchId);
    return reply.code(202).send(created);
  });

  app.get("/api/v1/reference-imports/:id", async (request) => {
    const user = await authenticate(request);
    const batch = await batchPayload((request.params as { id: string }).id);
    if (!batch || batch.organisationId !== user.organisationId) {
      throw new HttpError(404, "NOT_FOUND", "Importação não encontrada.");
    }
    return batch;
  });

  app.post("/api/v1/recognitions", async (request, reply) => {
    const user = await authenticate(request, WRITE_ROLES);
    const idempotencyKey = header(request, "idempotency-key");
    if (!idempotencyKey) throw new HttpError(400, "IDEMPOTENCY_KEY_REQUIRED", "O cabeçalho Idempotency-Key é obrigatório.");
    const file = await request.file();
    if (!file) throw new HttpError(400, "FILE_MISSING", "Falta o ficheiro de áudio.");
    const audio = await file.toBuffer();
    const payloadHash = sha256(audio);
    const existing = await findJob(user.organisationId, idempotencyKey);
    if (existing) return replay(reply, existing, payloadHash);
    const scenario = await activeScenario(user.organisationId);
    const detectionId = newId();
    const objectKey = `queries/${user.organisationId}/${detectionId}`;
    await putObject(objectKey, audio);
    const jobId = newId();
    await query(
      `INSERT INTO job
        (id, organisation_id, type, idempotency_key, payload_hash, payload_json, status, available_at, created_at, updated_at)
       VALUES (?, ?, 'recognition', ?, ?, ?, 'running', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [jobId, user.organisationId, idempotencyKey, payloadHash, asJson({ detectionId })],
    );
    const workerResponse = await fetch(`${process.env.WORKER_URL ?? "http://worker:8080"}/internal/recognize`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenarioId: scenario.id,
        objectKey,
        organisationId: user.organisationId,
      }),
    });
    const workerBody = (await workerResponse.json()) as Record<string, unknown>;
    if (!workerResponse.ok) {
      await query("UPDATE job SET status = 'failed', error_message = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [
        String((workerBody.error as { message?: string } | undefined)?.message ?? "Falha no reconhecimento."),
        jobId,
      ]);
      const error = workerBody.error as { code?: string; message?: string } | undefined;
      throw new HttpError(workerResponse.status, error?.code ?? "RECOGNITION_FAILED", error?.message ?? "Falha no reconhecimento.");
    }
    const score = workerBody.score as { value?: number; unit?: string } | null;
    await query(
      `INSERT INTO detection
        (id, organisation_id, scenario_id, scenario_version, query_object_key, recording_document_id, decision,
         score_value, score_unit, offset_ms, query_start_ms, query_end_ms, engine_version, index_version,
         parameters_json, candidates_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
      [
        detectionId,
        user.organisationId,
        scenario.id,
        scenario.version,
        objectKey,
        workerBody.recordingDocumentId ?? null,
        workerBody.decision,
        score?.value ?? null,
        score?.unit ?? "alignment_votes",
        workerBody.offsetMs ?? null,
        workerBody.durationMs ?? null,
        workerBody.engineVersion,
        workerBody.indexVersion ?? null,
        asJson(workerBody.parameters ?? {}),
        asJson(workerBody.candidates ?? []),
      ],
    );
    const detection = await detectionPayload(detectionId);
    await query("UPDATE job SET status = 'succeeded', result_json = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [
      asJson(detection),
      jobId,
    ]);
    return reply.code(201).send(detection);
  });

  app.get("/api/v1/scenarios", async (request) => {
    const user = await authenticate(request);
    const limit = pageLimit(request);
    const requestedPage = pageNumber(request);
    const totals = await query<SqlRow>(
      "SELECT COUNT(*) AS total FROM recognition_scenario WHERE organisation_id = ?",
      [user.organisationId],
    );
    const total = Number(totals[0]?.total ?? 0);
    const pageCount = total === 0 ? 0 : Math.ceil(total / limit);
    const page = pageCount === 0 ? 1 : Math.min(requestedPage, pageCount);
    const offset = (page - 1) * limit;
    const rows = await query<SqlRow>(
      `SELECT id, name, version, thresholds_json, provisional, active, created_at
       FROM recognition_scenario WHERE organisation_id = ? ORDER BY version DESC
       LIMIT ? OFFSET ?`,
      [user.organisationId, limit, offset],
    );
    const activeRows = await query<SqlRow>(
      `SELECT id, name, version, thresholds_json, provisional, active, created_at
       FROM recognition_scenario WHERE organisation_id = ? AND active = 1 LIMIT 1`,
      [user.organisationId],
    );
    return {
      data: rows.map(scenarioPayload),
      active: activeRows[0] ? scenarioPayload(activeRows[0]) : null,
      page,
      limit,
      total,
      pageCount,
    };
  });

  app.put("/api/v1/scenarios/:id", async (request, reply) => {
    const user = await authenticate(request, WRITE_ROLES);
    const current = await query<SqlRow>(
      "SELECT * FROM recognition_scenario WHERE id = ? AND organisation_id = ? AND active = 1",
      [(request.params as { id: string }).id, user.organisationId],
    );
    const scenario = current[0];
    if (!scenario) throw new HttpError(404, "NOT_FOUND", "Cenário activo não encontrado.");
    const body = scenarioSchema.parse(request.body);
    const nextVersion = Number(scenario.version) + 1;
    const nextId = newId();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query("UPDATE recognition_scenario SET active = 0 WHERE id = ?", [scenario.id]);
      await connection.query(
        `INSERT INTO recognition_scenario
          (id, organisation_id, name, version, thresholds_json, provisional, active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, 1, UTC_TIMESTAMP(3))`,
        [nextId, user.organisationId, scenario.name, nextVersion, asJson(body.thresholds)],
      );
      await connection.query(
        `INSERT INTO audit_event
          (id, organisation_id, actor_id, occurred_at, reason, entity_type, entity_id, before_json, after_json)
         VALUES (?, ?, ?, UTC_TIMESTAMP(3), ?, 'recognition_scenario', ?, ?, ?)`,
        [newId(), user.organisationId, user.id, body.reason, nextId, asJson(scenarioPayload(scenario)), asJson({ version: nextVersion, thresholds: body.thresholds })],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    const created = await query<SqlRow>("SELECT * FROM recognition_scenario WHERE id = ?", [nextId]);
    return reply.code(201).send(scenarioPayload(created[0]));
  });

  app.post("/api/v1/evaluations", async (request, reply) => {
    const user = await authenticate(request, WRITE_ROLES);
    const idempotencyKey = header(request, "idempotency-key");
    if (!idempotencyKey) throw new HttpError(400, "IDEMPOTENCY_KEY_REQUIRED", "O cabeçalho Idempotency-Key é obrigatório.");
    const body = evaluationSchema.parse(request.body ?? {});
    const payloadHash = sha256(JSON.stringify(body));
    const existing = await findJob(user.organisationId, idempotencyKey);
    if (existing) return replay(reply, existing, payloadHash);
    const scenario = body.scenarioId
      ? await scenarioById(user.organisationId, body.scenarioId)
      : await activeScenario(user.organisationId);
    const datasetChecksum = sha256("synthetic-v1");
    let dataset = await query<SqlRow>(
      "SELECT id FROM evaluation_dataset WHERE organisation_id = ? AND checksum_sha256 = ?",
      [user.organisationId, datasetChecksum],
    );
    let datasetId = dataset[0]?.id as string | undefined;
    if (!datasetId) {
      datasetId = newId();
      await query(
        `INSERT INTO evaluation_dataset (id, organisation_id, name, checksum_sha256, manifest_json, created_at)
         VALUES (?, ?, 'synthetic-v1', ?, ?, UTC_TIMESTAMP(3))`,
        [datasetId, user.organisationId, datasetChecksum, asJson({ schemaVersion: "1", dataset: "synthetic-v1" })],
      );
    }
    const runId = newId();
    await query(
      `INSERT INTO evaluation_run
        (id, organisation_id, dataset_id, scenario_id, scenario_version, engine_version, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'acr-0.1.0', 'pending', UTC_TIMESTAMP(3))`,
      [runId, user.organisationId, datasetId, scenario.id, scenario.version],
    );
    await query(
      `INSERT INTO job
        (id, organisation_id, type, idempotency_key, payload_hash, payload_json, status, available_at, created_at, updated_at)
       VALUES (?, ?, 'evaluation', ?, ?, ?, 'pending', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [newId(), user.organisationId, idempotencyKey, payloadHash, asJson({ runId })],
    );
    const run = await evaluationPayload(runId);
    return reply.code(202).send(run);
  });

  app.get("/api/v1/evaluations/:id", async (request) => {
    const user = await authenticate(request);
    const run = await evaluationPayload((request.params as { id: string }).id);
    if (!run || run.organisationId !== user.organisationId) throw new HttpError(404, "NOT_FOUND", "Avaliação não encontrada.");
    return run;
  });

  app.get("/api/v1/evaluations", async (request) => {
    const user = await authenticate(request);
    const limit = pageLimit(request);
    const requestedPage = pageNumber(request);
    const totals = await query<SqlRow>(
      "SELECT COUNT(*) AS total FROM evaluation_run WHERE organisation_id = ?",
      [user.organisationId],
    );
    const total = Number(totals[0]?.total ?? 0);
    const pageCount = total === 0 ? 0 : Math.ceil(total / limit);
    const page = pageCount === 0 ? 1 : Math.min(requestedPage, pageCount);
    const offset = (page - 1) * limit;
    const rows = await query<SqlRow>(
      `SELECT id, status, scenario_version, metrics_json, error_message, created_at
       FROM evaluation_run WHERE organisation_id = ? ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
      [user.organisationId, limit, offset],
    );
    return {
      data: rows.map((row) => ({
        id: row.id,
        status: row.status,
        scenarioVersion: Number(row.scenario_version),
        metrics: parseJson(row.metrics_json),
        errorMessage: row.error_message,
        createdAt: row.created_at,
      })),
      page,
      limit,
      total,
      pageCount,
    };
  });

  app.get("/api/v1/monitor-sources", async (request) => {
    const user = await authenticate(request);
    const limit = pageLimit(request);
    const requestedPage = pageNumber(request);
    const totals = await query<SqlRow>(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(status = 'running'), 0) AS running
       FROM monitor_source WHERE organisation_id = ?`,
      [user.organisationId],
    );
    const total = Number(totals[0]?.total ?? 0);
    const running = Number(totals[0]?.running ?? 0);
    const pageCount = total === 0 ? 0 : Math.ceil(total / limit);
    const page = pageCount === 0 ? 1 : Math.min(requestedPage, pageCount);
    const offset = (page - 1) * limit;
    const rows = await query<SqlRow>(
      "SELECT * FROM monitor_source WHERE organisation_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?",
      [user.organisationId, limit, offset],
    );
    const data = await monitorSourcePayloads(rows);
    const runningBrowser = await query<SqlRow>(
      "SELECT * FROM monitor_source WHERE organisation_id = ? AND kind = 'browser' AND status = 'running' ORDER BY created_at DESC LIMIT 1",
      [user.organisationId],
    );
    return {
      data,
      page,
      limit,
      total,
      pageCount,
      counts: { total, running },
      runningBrowserSource: runningBrowser[0] ? await monitorSourcePayload(runningBrowser[0]) : null,
    };
  });

  app.post("/api/v1/monitor-sources", async (request, reply) => {
    const user = await authenticate(request, WRITE_ROLES);
    const body = monitorSourceSchema.parse(request.body);
    const id = newId();
    await query(
      `INSERT INTO monitor_source
        (id, organisation_id, name, kind, locator, status, candidate_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'stopped', 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [id, user.organisationId, body.name, body.kind, body.locator],
    );
    await audit(user, "criação de fonte de monitorização", "monitor_source", id, null, body);
    const created = await ownedSource(user.organisationId, id);
    return reply.code(201).send(await monitorSourcePayload(created));
  });

  app.get("/api/v1/monitor-sources/:id", async (request) => {
    const user = await authenticate(request);
    const source = await ownedSource(user.organisationId, (request.params as { id: string }).id);
    return monitorSourcePayload(source);
  });

  app.patch("/api/v1/monitor-sources/:id", async (request) => {
    const user = await authenticate(request, WRITE_ROLES);
    const source = await ownedSource(user.organisationId, (request.params as { id: string }).id);
    if (source.status === "running") {
      throw new HttpError(409, "SOURCE_RUNNING", "Pare a fonte antes de a alterar.");
    }
    const body = monitorSourceSchema.parse(request.body);
    const locator = body.kind === "browser" ? "microfone" : body.locator;
    await query(
      `UPDATE monitor_source
       SET name = ?, kind = ?, locator = ?, error_message = NULL, updated_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [body.name, body.kind, locator, source.id],
    );
    await audit(
      user,
      "alteração de fonte de monitorização",
      "monitor_source",
      String(source.id),
      { name: source.name, kind: source.kind, locator: source.locator },
      { name: body.name, kind: body.kind, locator },
    );
    return monitorSourcePayload(await ownedSource(user.organisationId, String(source.id)));
  });

  app.delete("/api/v1/monitor-sources/:id", async (request, reply) => {
    const user = await authenticate(request, WRITE_ROLES);
    const source = await ownedSource(user.organisationId, (request.params as { id: string }).id);
    if (source.status === "running") {
      throw new HttpError(409, "SOURCE_RUNNING", "Pare a fonte antes de a eliminar.");
    }
    if (await sourceHasHistory(String(source.id))) {
      throw new HttpError(
        409,
        "SOURCE_HAS_HISTORY",
        "A fonte já tem histórico de captação e não pode ser eliminada.",
      );
    }
    await query("DELETE FROM monitor_source WHERE id = ?", [source.id]);
    await audit(
      user,
      "eliminação de fonte de monitorização",
      "monitor_source",
      String(source.id),
      { name: source.name, kind: source.kind, locator: source.locator },
      null,
    );
    return reply.code(204).send();
  });

  app.post("/api/v1/monitor-sources/:id/start", async (request) => {
    const user = await authenticate(request, WRITE_ROLES);
    const source = await ownedSource(user.organisationId, (request.params as { id: string }).id);
    if (source.kind === "browser") {
      await stopOtherBrowserSources(user, String(source.id));
    }
    await query(
      `UPDATE monitor_source
       SET status = 'running', error_message = NULL, candidate_recording_id = NULL, candidate_started_at = NULL,
           candidate_offset_ms = NULL, candidate_count = 0, updated_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [source.id],
    );
    await audit(user, "início de monitorização", "monitor_source", String(source.id), { status: source.status }, { status: "running" });
    return monitorSourcePayload(await ownedSource(user.organisationId, String(source.id)));
  });

  app.post("/api/v1/monitor-sources/:id/stop", async (request) => {
    const user = await authenticate(request, WRITE_ROLES);
    const source = await ownedSource(user.organisationId, (request.params as { id: string }).id);
    await stopMonitorSource(String(source.id));
    await audit(user, "paragem de monitorização", "monitor_source", String(source.id), { status: source.status }, { status: "stopped" });
    return monitorSourcePayload(await ownedSource(user.organisationId, String(source.id)));
  });

  app.post("/api/v1/monitor-sources/:id/windows", async (request, reply) => {
    const sourceId = (request.params as { id: string }).id;
    const capture = isCaptureToken(request);
    const user = capture ? null : await authenticate(request, WRITE_ROLES);
    const source = capture
      ? await sourceById(sourceId)
      : await ownedSource(user!.organisationId, sourceId);
    if (source.status !== "running") {
      throw new HttpError(409, "SOURCE_STOPPED", "A fonte não está em monitorização.");
    }
    if (!capture && source.kind !== "browser") {
      throw new HttpError(409, "SOURCE_KIND", "Só a fonte de microfone recebe janelas do portal.");
    }
    const idempotencyKey = header(request, "idempotency-key");
    if (!idempotencyKey) throw new HttpError(400, "IDEMPOTENCY_KEY_REQUIRED", "O cabeçalho Idempotency-Key é obrigatório.");
    const organisationId = String(source.organisation_id);
    const existing = await findJob(organisationId, idempotencyKey);
    let audio: Buffer | null = null;
    let startedAt = "";
    let endedAt = "";
    const parts = request.parts();
    for await (const part of parts) {
      if (part.type === "file") audio = await part.toBuffer();
      else if (part.fieldname === "startedAt") startedAt = String(part.value);
      else if (part.fieldname === "endedAt") endedAt = String(part.value);
    }
    if (!audio || !audio.length) throw new HttpError(400, "FILE_MISSING", "Falta o ficheiro de áudio.");
    const start = parseUtc(startedAt);
    const end = parseUtc(endedAt);
    if (!start || !end || end.getTime() <= start.getTime()) {
      throw new HttpError(400, "VALIDATION_ERROR", "A janela precisa de início e fim válidos.");
    }
    const payloadHash = sha256(audio);
    if (existing) return replay(reply, existing, payloadHash);

    const windowId = newId();
    const objectKey = `windows/${organisationId}/${sourceId}/${windowId}`;
    await putObject(objectKey, audio);
    try {
      await query(
        `INSERT INTO monitor_window
          (id, organisation_id, source_id, started_at, ended_at, object_key, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', UTC_TIMESTAMP(3))`,
        [windowId, organisationId, sourceId, toMysql(start), toMysql(end), objectKey],
      );
      await query(
        `INSERT INTO job
          (id, organisation_id, type, idempotency_key, payload_hash, payload_json, status, available_at, created_at, updated_at)
         VALUES (?, ?, 'monitor-window', ?, ?, ?, 'pending', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [newId(), organisationId, idempotencyKey, payloadHash, asJson({ windowId })],
      );
      await recordCoverageWindow(organisationId, sourceId, start, end);
    } catch (error) {
      if (isDuplicate(error)) {
        const raced = await findJob(organisationId, idempotencyKey);
        if (raced) return replay(reply, raced, payloadHash);
      }
      throw error;
    }
    return reply.code(202).send({ id: windowId, status: "pending" });
  });

  app.get("/api/v1/airplays", async (request) => {
    const user = await authenticate(request);
    const queryParams = request.query as { sourceId?: string; from?: string; to?: string };
    const filters = ["a.organisation_id = ?"];
    const params: unknown[] = [user.organisationId];
    if (queryParams.sourceId) {
      filters.push("a.source_id = ?");
      params.push(queryParams.sourceId);
    }
    const from = parseUtc(queryParams.from ?? "");
    const to = parseUtc(queryParams.to ?? "");
    if (from) {
      filters.push("a.started_at >= ?");
      params.push(toMysql(from));
    }
    if (to) {
      filters.push("a.started_at < ?");
      params.push(toMysql(to));
    }
    const where = filters.join(" AND ");
    const limit = pageLimit(request);
    const requestedPage = pageNumber(request);
    const totals = await query<SqlRow>(
      `SELECT COUNT(*) AS total
       FROM airplay a
       WHERE ${where}`,
      params,
    );
    const total = Number(totals[0]?.total ?? 0);
    const pageCount = total === 0 ? 0 : Math.ceil(total / limit);
    const page = pageCount === 0 ? 1 : Math.min(requestedPage, pageCount);
    const offset = (page - 1) * limit;
    const rows = await query<SqlRow>(
      `SELECT a.*, s.name AS source_name
       FROM airplay a
       JOIN monitor_source s ON s.id = a.source_id
       WHERE ${where}
       ORDER BY a.started_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    const recordings = await listRecordings();
    const titles = new Map(recordings.map((item) => [item.documentId, item]));
    return {
      data: rows.map((row) => {
        const recording = titles.get(String(row.recording_document_id));
        const started = new Date(row.started_at as string).getTime();
        const ended = new Date(row.ended_at as string).getTime();
        return {
          id: row.id,
          sourceId: row.source_id,
          sourceName: row.source_name,
          recordingDocumentId: row.recording_document_id,
          title: recording?.title ?? null,
          artist: recording?.artist ?? null,
          startedAt: row.started_at,
          endedAt: row.ended_at,
          durationMs: Number.isFinite(started) && Number.isFinite(ended) ? Math.max(0, ended - started) : null,
          status: row.status,
          windowCount: Number(row.window_count),
        };
      }),
      page,
      limit,
      total,
      pageCount,
    };
  });

  app.get("/api/v1/usage-reports", async (request) => {
    const user = await authenticate(request);
    return loadUsageReport(user, request, true);
  });

  app.get("/api/v1/usage-reports.csv", async (request, reply) => {
    const user = await authenticate(request);
    const report = await loadUsageReport(user, request, false);
    const generatedAt = new Date();
    const stamp = generatedAt.toISOString().slice(0, 10);
    return reply
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", `attachment; filename="relatorio-utilizacao-${stamp}.csv"`)
      .send(usageReportCsv(report, generatedAt));
  });

  app.get("/api/v1/usage-reports.xlsx", async (request, reply) => {
    const user = await authenticate(request);
    const report = await loadUsageReport(user, request, false);
    const generatedAt = new Date();
    const stamp = generatedAt.toISOString().slice(0, 10);
    const body = await usageReportXlsx(report, generatedAt);
    return reply
      .header("content-type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
      .header("content-disposition", `attachment; filename="relatorio-utilizacao-${stamp}.xlsx"`)
      .send(body);
  });

  app.get("/api/v1/usage-reports.pdf", async (request, reply) => {
    const user = await authenticate(request);
    const report = await loadUsageReport(user, request, false);
    const generatedAt = new Date();
    const stamp = generatedAt.toISOString().slice(0, 10);
    const body = await usageReportPdf(report, generatedAt);
    return reply
      .header("content-type", "application/pdf")
      .header("content-disposition", `attachment; filename="relatorio-utilizacao-${stamp}.pdf"`)
      .send(body);
  });

  app.get("/internal/capture/sources", async (request) => {
    requireCaptureToken(request);
    const rows = await query<SqlRow>(
      "SELECT id, organisation_id, name, kind, locator, status FROM monitor_source WHERE status = 'running' AND kind IN ('stream', 'device')",
    );
    return {
      data: rows.map((row) => ({
        id: row.id,
        organisationId: row.organisation_id,
        name: row.name,
        kind: row.kind,
        locator: row.locator,
        status: row.status,
      })),
    };
  });

  app.post("/internal/capture/sources/:id/status", async (request) => {
    requireCaptureToken(request);
    const source = await sourceById((request.params as { id: string }).id);
    const body = captureStatusSchema.parse(request.body);
    if (source.status === "stopped") return { id: source.id, status: source.status };
    await query(
      "UPDATE monitor_source SET status = ?, error_message = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?",
      [body.status, body.errorMessage ?? null, source.id],
    );
    return { id: source.id, status: body.status };
  });

  app.post("/api/v1/index-publications/:id/activate", async (request) => {
    const user = await authenticate(request, ["administrador"]);
    const body = z.object({ reason: z.string().min(3).max(512) }).parse(request.body);
    const rows = await query<SqlRow>("SELECT * FROM index_publication WHERE id = ? AND organisation_id = ?", [
      (request.params as { id: string }).id,
      user.organisationId,
    ]);
    const publication = rows[0];
    if (!publication) throw new HttpError(404, "NOT_FOUND", "Índice não encontrado.");
    if (publication.profile_version !== "perfil-1" || publication.extractor_version !== "landmarks-1") {
      throw new HttpError(409, "INCOMPATIBLE_INDEX", "Este índice não é compatível com o extractor actual.");
    }
    const before = await query<SqlRow>(
      "SELECT id, version_label FROM index_publication WHERE organisation_id = ? AND status = 'active'",
      [user.organisationId],
    );
    await query("UPDATE index_publication SET status = 'superseded' WHERE organisation_id = ? AND status = 'active'", [user.organisationId]);
    await query("UPDATE index_publication SET status = 'active' WHERE id = ?", [publication.id]);
    await audit(user, body.reason, "index_publication", String(publication.id), before, { id: publication.id, version: publication.version_label });
    return { id: publication.id, version: publication.version_label, status: "active" };
  });

  return app;
}

function publicUser(row: SqlRow) {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    organisationId: row.organisation_id,
    organisationDocumentId: row.document_id,
    organisationName: row.organisation_name,
    role: row.role,
  };
}

function bearer(request: FastifyRequest): string | null {
  const headerValue = request.headers.authorization;
  if (!headerValue?.startsWith("Bearer ")) return null;
  return headerValue.slice("Bearer ".length);
}

function header(request: FastifyRequest, name: string): string | null {
  const value = request.headers[name];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

async function authenticate(request: FastifyRequest, roles?: Role[]): Promise<AuthUser> {
  const token = bearer(request);
  if (!token) throw new HttpError(401, "UNAUTHENTICATED", "Sessão em falta.");
  const rows = await query<SqlRow>(
    `SELECT u.id, u.email, u.display_name, m.role, m.organisation_id, o.document_id, o.display_name AS organisation_name
     FROM session s
     JOIN portal_user u ON u.id = s.user_id
     JOIN membership m ON m.user_id = u.id
     JOIN organisation_ref o ON o.id = m.organisation_id
     WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP(3)
     LIMIT 1`,
    [sha256(token)],
  );
  const row = rows[0];
  if (!row) throw new HttpError(401, "UNAUTHENTICATED", "Sessão inválida ou expirada.");
  const user = publicUser(row) as AuthUser;
  if (roles && !roles.includes(user.role)) throw new HttpError(403, "FORBIDDEN", "O perfil não pode executar esta acção.");
  if (request.method !== "GET" && request.method !== "HEAD" && user.role === "auditor") {
    throw new HttpError(403, "FORBIDDEN", "O auditor apenas consulta.");
  }
  request.user = user;
  return user;
}

function pageLimit(request: FastifyRequest): number {
  const raw = Number((request.query as { limit?: string }).limit ?? 25);
  if (!Number.isFinite(raw) || raw < 1) return 25;
  return Math.min(Math.floor(raw), 100);
}

function pageNumber(request: FastifyRequest): number {
  const raw = Number((request.query as { page?: string }).page ?? 1);
  if (!Number.isFinite(raw) || raw < 1) return 1;
  return Math.floor(raw);
}

function paginateItems<T>(items: T[], request: FastifyRequest) {
  const limit = pageLimit(request);
  const requestedPage = pageNumber(request);
  const total = items.length;
  const pageCount = total === 0 ? 0 : Math.ceil(total / limit);
  const page = pageCount === 0 ? 1 : Math.min(requestedPage, pageCount);
  const offset = (page - 1) * limit;
  return {
    data: items.slice(offset, offset + limit),
    page,
    limit,
    total,
    pageCount,
  };
}

async function latestFingerprints(organisationId: string) {
  const rows = await query<SqlRow>(
    `SELECT recording_document_id, state, extractor_version, profile_version, error_code, updated_at
     FROM fingerprint_version WHERE organisation_id = ? ORDER BY updated_at DESC`,
    [organisationId],
  );
  const map = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const key = String(row.recording_document_id);
    if (map.has(key)) continue;
    map.set(key, {
      state: row.state,
      extractorVersion: row.extractor_version,
      profileVersion: row.profile_version,
      errorCode: row.error_code,
      updatedAt: row.updated_at,
    });
  }
  return map;
}

async function ownedRecording(user: AuthUser, documentId: string) {
  const recording = await getRecording(documentId);
  if (!recording || recording.organisationDocumentId !== user.organisationDocumentId) {
    throw new HttpError(404, "NOT_FOUND", "Gravação não encontrada.");
  }
  return recording;
}

function assertIsrc(value: string | undefined) {
  if (value && !ISRC.test(value)) throw new HttpError(400, "INVALID_ISRC", "O ISRC não tem o formato esperado.");
}

async function audit(user: AuthUser, reason: string, entityType: string, entityId: string, before: unknown, after: unknown) {
  await query(
    `INSERT INTO audit_event
      (id, organisation_id, actor_id, occurred_at, reason, entity_type, entity_id, before_json, after_json)
     VALUES (?, ?, ?, UTC_TIMESTAMP(3), ?, ?, ?, ?, ?)`,
    [newId(), user.organisationId, user.id, reason, entityType, entityId, asJson(before), asJson(after)],
  );
}

async function enqueue(organisationId: string, type: string, idempotencyKey: string, payloadHash: string, payload: unknown) {
  await query(
    `INSERT INTO job
      (id, organisation_id, type, idempotency_key, payload_hash, payload_json, status, available_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [newId(), organisationId, type, idempotencyKey, payloadHash, asJson(payload)],
  );
}

async function findJob(organisationId: string, idempotencyKey: string) {
  const rows = await query<SqlRow>(
    "SELECT * FROM job WHERE organisation_id = ? AND idempotency_key = ?",
    [organisationId, idempotencyKey],
  );
  return rows[0] ?? null;
}

function replay(reply: FastifyReply, job: SqlRow, payloadHash: string) {
  if (String(job.payload_hash) !== payloadHash) {
    throw new HttpError(409, "IDEMPOTENCY_CONFLICT", "A mesma chave foi reutilizada com conteúdo diferente.");
  }
  if (job.result_json) return reply.code(200).send(parseJson(job.result_json));
  if (job.type === "reference-import") {
    const payload = parseJson(job.payload_json) as { batchId: string };
    return batchPayload(payload.batchId).then((batch) => reply.code(202).send(batch));
  }
  if (job.type === "evaluation") {
    const payload = parseJson(job.payload_json) as { runId: string };
    return evaluationPayload(payload.runId).then((run) => reply.code(202).send(run));
  }
  if (job.type === "monitor-window") {
    const payload = parseJson(job.payload_json) as { windowId: string };
    return reply.code(202).send({ id: payload.windowId, status: job.status });
  }
  return reply.code(202).send({ status: job.status });
}

async function batchPayload(batchId: string) {
  const batches = await query<SqlRow>("SELECT * FROM import_batch WHERE id = ?", [batchId]);
  const batch = batches[0];
  if (!batch) return null;
  const items = await query<SqlRow>("SELECT * FROM import_item WHERE batch_id = ? ORDER BY item_key", [batchId]);
  const payload = {
    id: batch.id,
    organisationId: batch.organisation_id,
    status: batch.status,
    accepted: batch.status === "accepted" || batch.status === "processing",
    completed: batch.status === "completed" || batch.status === "completed_with_errors" || batch.status === "failed",
    items: items.map((item) => ({
      itemKey: item.item_key,
      filename: item.filename,
      status: item.status,
      errorCode: item.error_code,
      errorMessage: item.error_message,
      recordingDocumentId: item.recording_document_id,
      assetId: item.asset_id,
      reused: Boolean(item.reused),
    })),
  };
  return payload;
}

async function activeScenario(organisationId: string) {
  const rows = await query<SqlRow>(
    "SELECT * FROM recognition_scenario WHERE organisation_id = ? AND name = 'laboratorio' AND active = 1 ORDER BY version DESC LIMIT 1",
    [organisationId],
  );
  if (!rows[0]) throw new HttpError(409, "SCENARIO_MISSING", "Ainda não existe um cenário de laboratório.");
  return rows[0];
}

async function scenarioById(organisationId: string, id: string) {
  const rows = await query<SqlRow>("SELECT * FROM recognition_scenario WHERE organisation_id = ? AND id = ?", [organisationId, id]);
  if (!rows[0]) throw new HttpError(404, "NOT_FOUND", "Cenário não encontrado.");
  return rows[0];
}

function scenarioPayload(row: SqlRow) {
  return {
    id: row.id,
    name: row.name,
    version: Number(row.version),
    thresholds: parseJson(row.thresholds_json),
    provisional: Boolean(row.provisional),
    active: Boolean(row.active),
    createdAt: row.created_at,
    scoreMeansProbability: false,
  };
}

async function detectionPayload(id: string) {
  const rows = await query<SqlRow>("SELECT * FROM detection WHERE id = ?", [id]);
  const row = rows[0];
  return {
    id: row.id,
    decision: row.decision,
    score: row.score_value === null ? null : { value: Number(row.score_value), unit: row.score_unit },
    recordingDocumentId: row.recording_document_id,
    offsetMs: row.offset_ms,
    queryStartMs: row.query_start_ms,
    queryEndMs: row.query_end_ms,
    engineVersion: row.engine_version,
    indexVersion: row.index_version,
    parameters: parseJson(row.parameters_json),
    candidates: parseJson(row.candidates_json),
    createdAt: row.created_at,
  };
}

async function evaluationPayload(id: string) {
  const rows = await query<SqlRow>(
    `SELECT r.*, d.checksum_sha256
     FROM evaluation_run r JOIN evaluation_dataset d ON d.id = r.dataset_id
     WHERE r.id = ?`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  const items = await query<SqlRow>("SELECT * FROM evaluation_item WHERE run_id = ? ORDER BY item_key", [id]);
  return {
    id: row.id,
    organisationId: row.organisation_id,
    status: row.status,
    datasetChecksum: row.checksum_sha256,
    scenarioId: row.scenario_id,
    scenarioVersion: Number(row.scenario_version),
    indexVersion: row.index_version,
    engineVersion: row.engine_version,
    metrics: parseJson(row.metrics_json),
    errorMessage: row.error_message,
    createdAt: row.created_at,
    items: items.map((item) => ({
      itemKey: item.item_key,
      label: item.label,
      decision: item.decision,
      expectedRecordingId: item.expected_recording_id,
      actualRecordingId: item.actual_recording_id,
      offsetErrorMs: item.offset_error_ms,
      latencyMs: item.latency_ms,
    })),
  };
}

function parseJson(value: unknown) {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return JSON.parse(value);
  return value;
}

function isDuplicate(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "ER_DUP_ENTRY";
}

function captureToken(): string {
  return process.env.CAPTURE_TOKEN || "registosom-capture-local";
}

function isCaptureToken(request: FastifyRequest): boolean {
  return bearer(request) === captureToken();
}

function requireCaptureToken(request: FastifyRequest): void {
  if (!isCaptureToken(request)) throw new HttpError(401, "UNAUTHENTICATED", "Token de captura em falta.");
}

async function sourceById(id: string) {
  const rows = await query<SqlRow>("SELECT * FROM monitor_source WHERE id = ?", [id]);
  if (!rows[0]) throw new HttpError(404, "NOT_FOUND", "Fonte não encontrada.");
  return rows[0];
}

async function ownedSource(organisationId: string, id: string) {
  const source = await sourceById(id);
  if (String(source.organisation_id) !== organisationId) {
    throw new HttpError(404, "NOT_FOUND", "Fonte não encontrada.");
  }
  return source;
}

const CAPTURE_FRESH_MS = 20_000;

function windowIsFresh(startedAt: unknown): boolean {
  const started = new Date(startedAt as string).getTime();
  return Number.isFinite(started) && Date.now() - started <= CAPTURE_FRESH_MS;
}

async function recordingTitleMap() {
  try {
    const recordings = await listRecordings();
    return new Map(recordings.map((item) => [item.documentId, item]));
  } catch {
    return new Map<string, { title: string; artist: string }>();
  }
}

async function stopMonitorSource(sourceId: string) {
  await query(
    "UPDATE monitor_source SET status = 'stopped', error_message = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ?",
    [sourceId],
  );
  await query(
    "UPDATE airplay SET status = 'closed', updated_at = UTC_TIMESTAMP(3) WHERE source_id = ? AND status = 'open'",
    [sourceId],
  );
}

async function sourceHistoryIds(ids: string[]) {
  if (!ids.length) return new Set<string>();
  const placeholders = ids.map(() => "?").join(",");
  const rows = await query<SqlRow>(
    `SELECT source_id FROM monitor_window WHERE source_id IN (${placeholders})
     UNION
     SELECT source_id FROM airplay WHERE source_id IN (${placeholders})
     UNION
     SELECT source_id FROM coverage_interval WHERE source_id IN (${placeholders})`,
    [...ids, ...ids, ...ids],
  );
  return new Set(rows.map((row) => String(row.source_id)));
}

async function sourceHasHistory(sourceId: string) {
  const ids = await sourceHistoryIds([sourceId]);
  return ids.has(sourceId);
}

async function stopOtherBrowserSources(user: AuthUser, keepId: string) {
  const others = await query<SqlRow>(
    "SELECT id, status FROM monitor_source WHERE organisation_id = ? AND kind = 'browser' AND status = 'running' AND id <> ?",
    [user.organisationId, keepId],
  );
  for (const other of others) {
    await stopMonitorSource(String(other.id));
    await audit(
      user,
      "paragem de monitorização",
      "monitor_source",
      String(other.id),
      { status: other.status },
      { status: "stopped", reason: "outro microfone iniciado" },
    );
  }
}

async function monitorSourcePayload(row: SqlRow) {
  const [payload] = await monitorSourcePayloads([row]);
  return payload;
}

async function monitorSourcePayloads(rows: SqlRow[]) {
  if (!rows.length) return [];
  const ids = rows.map((row) => String(row.id));
  const placeholders = ids.map(() => "?").join(",");
  const windows = await query<SqlRow>(
    `SELECT w.id, w.source_id, w.started_at, w.ended_at, w.status, w.decision, w.recording_document_id, w.offset_ms, w.error_message
     FROM monitor_window w
     INNER JOIN (
       SELECT source_id, MAX(started_at) AS started_at
       FROM monitor_window
       WHERE source_id IN (${placeholders})
       GROUP BY source_id
     ) latest ON latest.source_id = w.source_id AND latest.started_at = w.started_at`,
    ids,
  );
  const airplays = await query<SqlRow>(
    `SELECT * FROM airplay WHERE status = 'open' AND source_id IN (${placeholders}) ORDER BY started_at DESC`,
    ids,
  );
  const titles = await recordingTitleMap();
  const historyIds = await sourceHistoryIds(ids);
  const lastBySource = new Map(windows.map((window) => [String(window.source_id), window]));
  const playBySource = new Map<string, SqlRow>();
  for (const play of airplays) {
    const sourceId = String(play.source_id);
    if (!playBySource.has(sourceId)) playBySource.set(sourceId, play);
  }
  return rows.map((row) => {
    const last = lastBySource.get(String(row.id));
    const play = playBySource.get(String(row.id));
    const lastRecording = last?.recording_document_id
      ? titles.get(String(last.recording_document_id))
      : undefined;
    const playRecording = play ? titles.get(String(play.recording_document_id)) : undefined;
    const capturing = String(row.status) === "running" && Boolean(last) && windowIsFresh(last?.started_at);
    return {
      id: row.id,
      name: row.name,
      kind: row.kind,
      locator: row.locator,
      status: row.status,
      errorMessage: row.error_message,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      capturing,
      hasHistory: historyIds.has(String(row.id)),
      lastWindow: last
        ? {
            id: last.id,
            startedAt: last.started_at,
            endedAt: last.ended_at,
            status: last.status,
            decision: last.decision,
            recordingDocumentId: last.recording_document_id,
            title: lastRecording?.title ?? null,
            artist: lastRecording?.artist ?? null,
            offsetMs: last.offset_ms,
            errorMessage: last.error_message,
          }
        : null,
      nowPlaying: play
        ? {
            id: play.id,
            recordingDocumentId: play.recording_document_id,
            title: playRecording?.title ?? null,
            artist: playRecording?.artist ?? null,
            startedAt: play.started_at,
            endedAt: play.ended_at,
          }
        : null,
    };
  });
}

type UsageReportQuery = {
  sourceId?: string;
  recordingDocumentId?: string;
  from?: string;
  to?: string;
  status?: string;
  unknownPage?: string;
  unknownLimit?: string;
};

async function loadUsageReport(user: AuthUser, request: FastifyRequest, paginate: boolean) {
  const queryParams = request.query as UsageReportQuery;
  const from = parseUtc(queryParams.from ?? "");
  const to = parseUtc(queryParams.to ?? "");
  if (!from || !to || to.getTime() <= from.getTime()) {
    throw new HttpError(400, "VALIDATION_ERROR", "O relatório precisa de um período com início e fim válidos.");
  }
  if (queryParams.status && queryParams.status !== "open" && queryParams.status !== "closed") {
    throw new HttpError(400, "VALIDATION_ERROR", "O estado da passagem deve ser open ou closed.");
  }
  if (queryParams.sourceId) await ownedSource(user.organisationId, queryParams.sourceId);

  const sourceRows = await query<SqlRow>(
    queryParams.sourceId
      ? "SELECT id, name FROM monitor_source WHERE organisation_id = ? AND id = ? ORDER BY name"
      : "SELECT id, name FROM monitor_source WHERE organisation_id = ? ORDER BY name",
    queryParams.sourceId ? [user.organisationId, queryParams.sourceId] : [user.organisationId],
  );

  const fromMs = from.getTime();
  const toMs = to.getTime();
  let capturedMs = 0;
  let uncoveredMs = 0;
  for (const source of sourceRows) {
    const totals = coverageInPeriod(await loadCoverageIntervals(String(source.id)), fromMs, toMs);
    capturedMs += totals.capturedMs;
    uncoveredMs += totals.uncoveredMs;
  }
  const periodMs = toMs - fromMs;
  const coverageDenom = periodMs * sourceRows.length;
  const coverage = {
    periodMs,
    sourceCount: sourceRows.length,
    capturedMs,
    uncoveredMs,
    ratio: coverageDenom === 0 ? 0 : capturedMs / coverageDenom,
  };

  const windowFilters = ["w.organisation_id = ?", "w.started_at >= ?", "w.started_at < ?"];
  const windowParams: unknown[] = [user.organisationId, toMysql(from), toMysql(to)];
  if (queryParams.sourceId) {
    windowFilters.push("w.source_id = ?");
    windowParams.push(queryParams.sourceId);
  }
  const windowRows = await query<SqlRow>(
    `SELECT w.id, w.source_id, w.started_at, w.ended_at, w.status, w.decision, w.recording_document_id, s.name AS source_name
     FROM monitor_window w
     JOIN monitor_source s ON s.id = w.source_id
     WHERE ${windowFilters.join(" AND ")}
     ORDER BY w.started_at DESC`,
    windowParams,
  );
  const windows = {
    total: 0,
    accepted: 0,
    unknown: 0,
    ambiguous: 0,
    insufficient_signal: 0,
    failed: 0,
    pending: 0,
  };
  const unknownRows: SqlRow[] = [];
  for (const row of windowRows) {
    windows.total += 1;
    if (row.status === "failed") windows.failed += 1;
    else if (row.status === "pending" || row.status === "processing") windows.pending += 1;
    const decision = row.decision ? String(row.decision) : "";
    if (decision === "accepted") {
      if (!queryParams.recordingDocumentId || String(row.recording_document_id) === queryParams.recordingDocumentId) {
        windows.accepted += 1;
      }
    } else if (decision === "unknown") {
      windows.unknown += 1;
      unknownRows.push(row);
    } else if (decision === "ambiguous") {
      windows.ambiguous += 1;
      unknownRows.push(row);
    } else if (decision === "insufficient_signal") {
      windows.insufficient_signal += 1;
      unknownRows.push(row);
    }
  }

  const airplayFilters = ["a.organisation_id = ?", "a.started_at >= ?", "a.started_at < ?"];
  const airplayParams: unknown[] = [user.organisationId, toMysql(from), toMysql(to)];
  if (queryParams.sourceId) {
    airplayFilters.push("a.source_id = ?");
    airplayParams.push(queryParams.sourceId);
  }
  if (queryParams.recordingDocumentId) {
    airplayFilters.push("a.recording_document_id = ?");
    airplayParams.push(queryParams.recordingDocumentId);
  }
  if (queryParams.status) {
    airplayFilters.push("a.status = ?");
    airplayParams.push(queryParams.status);
  }
  const airplayWhere = airplayFilters.join(" AND ");
  const airplayTotals = await query<SqlRow>(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(TIMESTAMPDIFF(MICROSECOND, a.started_at, a.ended_at) / 1000), 0) AS duration_ms
     FROM airplay a
     WHERE ${airplayWhere}`,
    airplayParams,
  );
  const playCount = Number(airplayTotals[0]?.total ?? 0);
  const identifiedDurationMs = Math.max(0, Math.round(Number(airplayTotals[0]?.duration_ms ?? 0)));
  const limit = paginate ? pageLimit(request) : Math.max(playCount, 1);
  const requestedPage = paginate ? pageNumber(request) : 1;
  const pageCount = playCount === 0 ? 0 : Math.ceil(playCount / limit);
  const page = pageCount === 0 ? 1 : Math.min(requestedPage, pageCount);
  const offset = (page - 1) * limit;
  const playRows = await query<SqlRow>(
    paginate
      ? `SELECT a.*, s.name AS source_name
         FROM airplay a
         JOIN monitor_source s ON s.id = a.source_id
         WHERE ${airplayWhere}
         ORDER BY a.started_at DESC
         LIMIT ? OFFSET ?`
      : `SELECT a.*, s.name AS source_name
         FROM airplay a
         JOIN monitor_source s ON s.id = a.source_id
         WHERE ${airplayWhere}
         ORDER BY a.started_at DESC`,
    paginate ? [...airplayParams, limit, offset] : airplayParams,
  );

  const unknownLimitRaw = Number(queryParams.unknownLimit ?? 10);
  const unknownLimit = paginate
    ? Number.isFinite(unknownLimitRaw) && unknownLimitRaw >= 1
      ? Math.min(Math.floor(unknownLimitRaw), 100)
      : 10
    : Math.max(unknownRows.length, 1);
  const unknownRequested = Number(queryParams.unknownPage ?? 1);
  const unknownTotal = unknownRows.length;
  const unknownPageCount = unknownTotal === 0 ? 0 : Math.ceil(unknownTotal / unknownLimit);
  const unknownPage = unknownPageCount === 0 ? 1 : Math.min(Number.isFinite(unknownRequested) && unknownRequested >= 1 ? Math.floor(unknownRequested) : 1, unknownPageCount);
  const unknownOffset = paginate ? (unknownPage - 1) * unknownLimit : 0;
  const unknownPageRows = paginate ? unknownRows.slice(unknownOffset, unknownOffset + unknownLimit) : unknownRows;

  const recordings = await listRecordings();
  const titles = new Map(
    recordings
      .filter((item) => item.organisationDocumentId === user.organisationDocumentId)
      .map((item) => [item.documentId, item]),
  );
  const recording = queryParams.recordingDocumentId ? titles.get(queryParams.recordingDocumentId) : undefined;

  return {
    from: from.toISOString(),
    to: to.toISOString(),
    filters: {
      sourceId: queryParams.sourceId ?? null,
      sourceName: queryParams.sourceId ? String(sourceRows[0]?.name ?? "") : null,
      recordingDocumentId: queryParams.recordingDocumentId ?? null,
      recordingLabel: recording ? `${recording.title} — ${recording.artist}` : queryParams.recordingDocumentId ?? null,
      status: queryParams.status ?? null,
    },
    coverage,
    windows,
    plays: {
      count: playCount,
      identifiedDurationMs,
    },
    airplays: {
      data: playRows.map((row) => airplayPayload(row, titles)),
      page,
      limit,
      total: playCount,
      pageCount,
    },
    unknowns: {
      data: unknownPageRows.map((row) => unknownPayload(row, titles)),
      page: unknownPage,
      limit: unknownLimit,
      total: unknownTotal,
      pageCount: unknownPageCount,
    },
  };
}

function unknownPayload(
  row: SqlRow,
  titles: Map<string, { title: string; artist: string }>,
) {
  const recording = row.recording_document_id ? titles.get(String(row.recording_document_id)) : undefined;
  return {
    id: row.id,
    sourceId: row.source_id,
    sourceName: row.source_name,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    status: row.status,
    decision: row.decision,
    recordingDocumentId: row.recording_document_id,
    title: recording?.title ?? null,
    artist: recording?.artist ?? null,
  };
}

function airplayPayload(
  row: SqlRow,
  titles: Map<string, { title: string; artist: string }>,
) {
  const recording = titles.get(String(row.recording_document_id));
  const started = new Date(row.started_at as string).getTime();
  const ended = new Date(row.ended_at as string).getTime();
  return {
    id: row.id,
    sourceId: row.source_id,
    sourceName: row.source_name,
    recordingDocumentId: row.recording_document_id,
    title: recording?.title ?? null,
    artist: recording?.artist ?? null,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    durationMs: Number.isFinite(started) && Number.isFinite(ended) ? Math.max(0, ended - started) : null,
    status: row.status,
    windowCount: Number(row.window_count),
  };
}

function parseUtc(value: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toMysql(date: Date): string {
  return date.toISOString().slice(0, 23).replace("T", " ");
}
