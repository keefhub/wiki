import * as lancedb from "@lancedb/lancedb";
import { getConfig } from "./config";

let db: lancedb.Connection | null = null;

export async function getDb(): Promise<lancedb.Connection> {
  if (!db) {
    db = await lancedb.connect(getConfig().lancedbPath);
  }
  return db;
}

export async function ensureTables(): Promise<void> {
  const conn = await getDb();
  const tables = await conn.tableNames();

  if (!tables.includes("chunks")) {
    await conn.createTable("chunks", [
      {
        id: "",
        text: "",
        vector: new Array(4096).fill(0),
        page_id: "",
        page_title: "",
        page_path: "",
        heading_path: "",
      },
    ]);
  }

  if (!tables.includes("threads")) {
    await conn.createTable("threads", [
      {
        id: "",
        thread_id: "",
        role: "",
        content: "",
        created_at: "",
      },
    ]);
  }
}

export async function dropChunksTable(): Promise<void> {
  const conn = await getDb();
  const tables = await conn.tableNames();
  if (tables.includes("chunks")) {
    await conn.dropTable("chunks");
  }
}
