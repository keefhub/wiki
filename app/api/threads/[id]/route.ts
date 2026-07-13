import { getDb } from "@/lib/lancedb";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const conn = await getDb();
  const tables = await conn.tableNames();

  if (!tables.includes("threads")) {
    return Response.json({ messages: [] });
  }

  const threadsTable = await conn.openTable("threads");
  const rows = await threadsTable.query().toArray();

  const messages = rows
    .filter((r) => (r.thread_id as string) === id)
    .sort(
      (a, b) =>
        new Date(a.created_at as string).getTime() -
        new Date(b.created_at as string).getTime()
    )
    .map((r) => ({
      id: r.id as string,
      role: r.role as string,
      content: r.content as string,
      created_at: r.created_at as string,
    }));

  return Response.json({ messages });
}
