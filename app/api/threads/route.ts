import { getDb } from "@/lib/lancedb";
import { v4 as uuidv4 } from "uuid";

export async function POST() {
  const id = uuidv4();
  return Response.json({ id });
}

export async function GET() {
  const conn = await getDb();
  const tables = await conn.tableNames();

  if (!tables.includes("threads")) {
    return Response.json({ threads: [] });
  }

  const threadsTable = await conn.openTable("threads");
  const rows = await threadsTable.query().toArray();

  // Group rows by thread_id
  const grouped = new Map<
    string,
    Array<{ role: string; content: string; created_at: string }>
  >();

  for (const row of rows) {
    const tid = row.thread_id as string;
    if (!grouped.has(tid)) {
      grouped.set(tid, []);
    }
    grouped.get(tid)!.push({
      role: row.role as string,
      content: row.content as string,
      created_at: row.created_at as string,
    });
  }

  const threads = Array.from(grouped.entries())
    .map(([id, messages]) => {
      // Sort by created_at ascending
      messages.sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );

      const lastMsg = messages[messages.length - 1];
      const firstUserMsg = messages.find((m) => m.role === "user");

      return {
        id,
        title: firstUserMsg
          ? (firstUserMsg.content as string).slice(0, 60)
          : "Untitled",
        lastMessage: (lastMsg.content as string).slice(0, 100),
        updatedAt: lastMsg.created_at as string,
      };
    })
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );

  return Response.json({ threads });
}
