import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql, { type Pool, type ResultSetHeader, type RowDataPacket } from "mysql2/promise";

const currentDir = path.dirname(fileURLToPath(import.meta.url));

export const pool: Pool = mysql.createPool({
  host: process.env.ACR_DATABASE_HOST ?? "mysql",
  port: Number(process.env.ACR_DATABASE_PORT ?? 3306),
  user: process.env.ACR_DATABASE_USER ?? "acr",
  password: process.env.ACR_DATABASE_PASSWORD ?? "acr_local",
  database: process.env.ACR_DATABASE_NAME ?? "acr",
  timezone: "Z",
  waitForConnections: true,
  connectionLimit: 10,
});

export type SqlRow = RowDataPacket;

export async function query<T extends SqlRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await pool.query<T[]>(sql, params);
  return rows;
}

export async function execute(sql: string, params: unknown[] = []): Promise<ResultSetHeader> {
  const [result] = await pool.execute<ResultSetHeader>(sql, params as never[]);
  return result;
}

export function newId(): string {
  return randomUUID();
}

export async function migrate(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id VARCHAR(255) PRIMARY KEY,
      applied_at DATETIME(3) NOT NULL
    )
  `);
  const directory = path.resolve(currentDir, "../migrations");
  const files = readdirSync(directory)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const applied = await query<SqlRow>("SELECT id FROM schema_migrations WHERE id = ?", [file]);
    if (applied.length > 0) continue;
    const sql = readFileSync(path.join(directory, file), "utf8");
    const connection = await mysql.createConnection({
      host: process.env.ACR_DATABASE_HOST ?? "mysql",
      port: Number(process.env.ACR_DATABASE_PORT ?? 3306),
      user: process.env.ACR_DATABASE_USER ?? "acr",
      password: process.env.ACR_DATABASE_PASSWORD ?? "acr_local",
      database: process.env.ACR_DATABASE_NAME ?? "acr",
      timezone: "Z",
      multipleStatements: true,
    });
    try {
      await connection.beginTransaction();
      await connection.query(sql);
      await connection.query("INSERT INTO schema_migrations (id, applied_at) VALUES (?, UTC_TIMESTAMP(3))", [file]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      await connection.end();
    }
  }
}

export function sha256(value: Buffer | string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function asJson(value: unknown): string {
  return JSON.stringify(value);
}
