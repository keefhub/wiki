import { buildRagPrompt } from "@/lib/prompt";
import { getDb } from "@/lib/lancedb";
import { createEmbedding, streamCompletion } from "@/lib/ollama";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    threadId?: string;
    content?: string;
  };
  const { threadId, content } = body;

  if (!content || typeof content !== "string" || content.trim().length === 0) {
    return Response.json({ error: "Content is required" }, { status: 400 });
  }

  if (!threadId || typeof threadId !== "string") {
    return Response.json({ error: "threadId is required" }, { status: 400 });
  }

  // Embed the query
  let vector: number[];
  try {
    vector = await createEmbedding(content);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const unreachable =
      err instanceof Error &&
      (err.name === "TimeoutError" ||
        err.name === "AbortError" ||
        "cause" in err); // fetch connection errors carry a cause
    return Response.json(
      { error: `Embedding failed: ${message}` },
      { status: unreachable ? 503 : 502 }
    );
  }

  // Search for relevant context
  const conn = await getDb();
  const tables = await conn.tableNames();
  const contexts: Array<{
    pageTitle: string;
    headingPath: string;
    text: string;
  }> = [];

  if (tables.includes("chunks")) {
    try {
      const chunksTable = await conn.openTable("chunks");
      const results = await chunksTable.search(vector).limit(5).toArray();

      for (const row of results) {
        contexts.push({
          pageTitle: row.page_title as string,
          headingPath: row.heading_path as string,
          text: row.text as string,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return Response.json(
        {
          error: `Search index not ready — run a sync first. (${message})`,
        },
        { status: 503 }
      );
    }
  }

  const prompt = buildRagPrompt({ query: content, contexts });

  // Create SSE stream
  const stream = new ReadableStream({
    async start(controller) {
      let fullResponse = "";

      try {
        for await (const token of streamCompletion({ prompt })) {
          fullResponse += token;
          controller.enqueue(
            new TextEncoder().encode(
              `data: ${JSON.stringify({ token })}\n\n`
            )
          );
        }

        controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));

        // Persist user message and assistant reply to threads table
        const threadsTable = await conn.openTable("threads");
        const now = new Date().toISOString();

        await threadsTable.add([
          {
            id: crypto.randomUUID(),
            thread_id: threadId,
            role: "user",
            content,
            created_at: now,
          },
          {
            id: crypto.randomUUID(),
            thread_id: threadId,
            role: "assistant",
            content: fullResponse,
            created_at: new Date().toISOString(),
          },
        ]);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        controller.enqueue(
          new TextEncoder().encode(
            `data: ${JSON.stringify({ error: `Stream failed: ${message}` })}\n\n`
          )
        );
        controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
      }

      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
