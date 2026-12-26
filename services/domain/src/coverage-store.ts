import { mergeIntervals, type Interval } from "./coverage.js";
import { newId, pool, query, type SqlRow } from "./db.js";

function millis(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  const parsed = new Date(String(value).includes("T") ? String(value) : `${String(value).replace(" ", "T")}Z`);
  return parsed.getTime();
}

function toMysql(ms: number): string {
  return new Date(ms).toISOString().slice(0, 23).replace("T", " ");
}

function asInterval(row: SqlRow): Interval {
  return { startedAt: millis(row.started_at), endedAt: millis(row.ended_at) };
}

export async function loadCoverageIntervals(sourceId: string): Promise<Interval[]> {
  const rows = await query<SqlRow>(
    "SELECT started_at, ended_at FROM coverage_interval WHERE source_id = ? ORDER BY started_at",
    [sourceId],
  );
  return rows.map(asInterval);
}

export async function recordCoverageWindow(
  organisationId: string,
  sourceId: string,
  startedAt: Date,
  endedAt: Date,
): Promise<void> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<SqlRow[]>(
      "SELECT started_at, ended_at FROM coverage_interval WHERE source_id = ? ORDER BY started_at FOR UPDATE",
      [sourceId],
    );
    const merged = mergeIntervals([
      ...rows.map(asInterval),
      { startedAt: startedAt.getTime(), endedAt: endedAt.getTime() },
    ]);
    await connection.query("DELETE FROM coverage_interval WHERE source_id = ?", [sourceId]);
    for (const interval of merged) {
      await connection.query(
        `INSERT INTO coverage_interval
          (id, organisation_id, source_id, started_at, ended_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [newId(), organisationId, sourceId, toMysql(interval.startedAt), toMysql(interval.endedAt)],
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function backfillCoverageIntervals(): Promise<void> {
  const existing = await query<SqlRow>("SELECT COUNT(*) AS total FROM coverage_interval");
  if (Number(existing[0]?.total ?? 0) > 0) return;
  const windows = await query<SqlRow>(
    "SELECT organisation_id, source_id, started_at, ended_at FROM monitor_window ORDER BY source_id, started_at",
  );
  const grouped = new Map<string, { organisationId: string; intervals: Interval[] }>();
  for (const row of windows) {
    const sourceId = String(row.source_id);
    const current = grouped.get(sourceId) ?? { organisationId: String(row.organisation_id), intervals: [] };
    current.intervals.push(asInterval(row));
    grouped.set(sourceId, current);
  }
  for (const [sourceId, group] of grouped) {
    for (const interval of mergeIntervals(group.intervals)) {
      await query(
        `INSERT INTO coverage_interval
          (id, organisation_id, source_id, started_at, ended_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [newId(), group.organisationId, sourceId, toMysql(interval.startedAt), toMysql(interval.endedAt)],
      );
    }
  }
}
