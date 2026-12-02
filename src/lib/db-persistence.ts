import type { NextRequest } from "next/server";
import { neon } from "@neondatabase/serverless";

export const DB_DOCUMENTS = [
  "users.json",
  "transfers.json",
  "config.json",
  "admin_logs.json",
  "video_logs.json",
  "credit_purchases.json",
  "credit_transactions.json",
  "openai_integrations.json",
] as const;

const TABLE = "shorts_db_documents";

type NeonQuery = {
  query: (sql: string, params?: readonly unknown[]) => Promise<Record<string, unknown>[]>;
};

let query: NeonQuery | null = null;
let tableReady = false;
let snapshot = new Map<string, unknown>();
let versions = new Map<string, number>();
let dirty = new Set<string>();
let loaded = false;
let loadError: Error | null = null;

export function isPersistentDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function getQuery(): NeonQuery {
  if (!query) {
    const connectionString = process.env.DATABASE_URL?.trim();
    if (!connectionString) {
      throw new Error("DATABASE_URL is not configured.");
    }
    query = neon(connectionString) as unknown as NeonQuery;
  }
  return query;
}

// Neon 1.x 는 값 자리표시자 쿼리를 sql.query() 로만 실행할 수 있다.
function run(sql: string, params: readonly unknown[] = []): Promise<Record<string, unknown>[]> {
  return getQuery().query(sql, params);
}

async function ensureTable(): Promise<void> {
  if (tableReady) return;
  await run(
    `CREATE TABLE IF NOT EXISTS ${TABLE} (
       key text PRIMARY KEY,
       value jsonb NOT NULL,
       version bigint NOT NULL DEFAULT 1,
       updated_at timestamptz NOT NULL DEFAULT now()
     )`
  );
  tableReady = true;
}

export function readDocument<T>(filename: string): T | undefined {
  return snapshot.has(filename) ? (snapshot.get(filename) as T) : undefined;
}

export function writeDocument(filename: string, data: unknown): void {
  snapshot.set(filename, data);
  dirty.add(filename);
}

async function refreshDocuments(): Promise<void> {
  await ensureTable();
  const rows = await run(
    `SELECT key, value, version FROM ${TABLE} WHERE key = ANY($1)`,
    [[...DB_DOCUMENTS]]
  );
  snapshot = new Map();
  versions = new Map();
  dirty = new Set();
  for (const row of rows) {
    const key = String(row.key);
    snapshot.set(key, row.value);
    versions.set(key, Number(row.version));
  }
  loaded = true;
  loadError = null;
}

export async function loadDocuments(): Promise<void> {
  if (!isPersistentDatabaseConfigured()) return;
  if (loaded) return;
  await refreshDocuments();
}

function mergeDocuments(ours: unknown, theirs: unknown): unknown {
  if (Array.isArray(ours) && Array.isArray(theirs)) {
    const seen = new Set<string>();
    const merged: unknown[] = [];
    for (const item of [...ours, ...theirs]) {
      const id =
        item && typeof item === "object" && "id" in item
          ? String((item as { id: unknown }).id)
          : JSON.stringify(item);
      if (seen.has(id)) continue;
      seen.add(id);
      merged.push(item);
    }
    return merged;
  }
  return ours;
}

async function flushDocument(filename: string): Promise<void> {
  const value = JSON.stringify(snapshot.get(filename) ?? null);
  const expected = versions.get(filename) ?? 0;

  const inserted = await run(
    `INSERT INTO ${TABLE} (key, value, version, updated_at)
     VALUES ($1, $2::jsonb, 1, now())
     ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, version = ${TABLE}.version + 1, updated_at = now()
     WHERE ${TABLE}.version = $3
     RETURNING version`,
    [filename, value, expected]
  );
  if (inserted.length > 0) {
    versions.set(filename, Number(inserted[0].version));
    return;
  }

  const current = await run(
    `SELECT value, version FROM ${TABLE} WHERE key = $1`,
    [filename]
  );
  if (current.length === 0) {
    throw new Error(`Persistent document disappeared during request: ${filename}`);
  }
  const merged = mergeDocuments(snapshot.get(filename), current[0].value);
  snapshot.set(filename, merged);

  const retried = await run(
    `UPDATE ${TABLE}
       SET value = $2::jsonb, version = version + 1, updated_at = now()
     WHERE key = $1 AND version = $3
     RETURNING version`,
    [filename, JSON.stringify(merged), Number(current[0].version)]
  );
  if (retried.length === 0) {
    throw new Error(`Concurrent update could not be reconciled for ${filename}.`);
  }
  versions.set(filename, Number(retried[0].version));
}

export async function flushDocuments(): Promise<void> {
  if (!isPersistentDatabaseConfigured() || loadError) return;
  const pending = [...dirty];
  dirty.clear();
  for (const filename of pending) {
    await flushDocument(filename);
  }
}

type RouteHandler = (
  req: NextRequest,
  ctx?: unknown
) => Promise<Response> | Response;

export function withPersistedDb(handler: RouteHandler): RouteHandler {
  return async (req, ctx) => {
    if (!isPersistentDatabaseConfigured()) {
      return handler(req, ctx);
    }
    try {
      await refreshDocuments();
    } catch (err) {
      loadError = err instanceof Error ? err : new Error(String(err));
      console.error("[db-persistence] load failed", loadError);
      return new Response(
        JSON.stringify({ error: "저장소에 접근할 수 없습니다. 잠시 후 다시 시도해주세요." }),
        { status: 503, headers: { "content-type": "application/json; charset=utf-8" } }
      );
    }
    try {
      return await handler(req, ctx);
    } finally {
      try {
        await flushDocuments();
      } catch (err) {
        console.error("[db-persistence] flush failed", err);
      }
    }
  };
}

export function resetPersistenceStateForTests(): void {
  snapshot = new Map();
  versions = new Map();
  dirty = new Set();
  loaded = false;
  loadError = null;
  tableReady = false;
  query = null;
}
