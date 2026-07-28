import * as lancedb from "@lancedb/lancedb";
import { getConfig } from "./config";

let db: lancedb.Connection | null = null;

const CHUNKS_TABLE = "chunks";

export async function getDb(): Promise<lancedb.Connection> {
  if (!db) {
    db = await lancedb.connect(getConfig().lancedbPath);
  }
  return db;
}

export async function ensureTables(): Promise<void> {
  const conn = await getDb();
  const tables = await conn.tableNames();

  if (!tables.includes("threads")) {
    const table = await conn.createTable("threads", [
      {
        id: "",
        thread_id: "",
        role: "",
        content: "",
        created_at: "",
      },
    ]);
    // The row above only exists to infer the schema; it isn't real data.
    await table.delete("id = ''");
  }
}

export type ChunkRow = {
  id: string;
  text: string;
  vector: number[];
  page_id: string;
  page_title: string;
  page_path: string;
  heading_path: string;
};

/**
 * Atomically replaces the `chunks` table with a fresh set of rows sized to
 * the real embedding dimension. LanceDB OSS doesn't support renameTable
 * (Cloud-only), so this uses createTable's "overwrite" mode instead, which
 * is itself an atomic version swap: in-flight reads keep seeing the prior
 * table version until this call completes.
 */
export async function replaceChunksTable(rows: ChunkRow[]): Promise<void> {
  const conn = await getDb();
  await conn.createTable(CHUNKS_TABLE, rows, { mode: "overwrite" });
}
