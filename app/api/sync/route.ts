import { getConfig } from "@/lib/config";
import { getDb, ensureTables, dropChunksTable } from "@/lib/lancedb";
import { fetchWikiPages } from "@/lib/wiki";
import { chunkMarkdown } from "@/lib/chunker";
import { createEmbedding } from "@/lib/ollama";
import { acquireSyncLock, releaseSyncLock } from "@/lib/sync-lock";

export async function POST() {
  if (!acquireSyncLock()) {
    return Response.json(
      { error: "Sync already in progress." },
      { status: 409 }
    );
  }

  const startTime = Date.now();

  try {
    const config = getConfig();

    // Fetch pages from wiki.js
    let pages;
    try {
      pages = await fetchWikiPages();
    } catch {
      return Response.json(
        {
          error: `wiki.js not reachable at ${config.wikiBaseUrl}${config.wikiGraphqlPath}`,
        },
        { status: 502 }
      );
    }

    // Ensure tables exist
    await ensureTables();

    // Drop and recreate chunks table
    await dropChunksTable();

    // Recreate chunks table with schema
    const conn = await getDb();
    const table = await conn.createTable("chunks", [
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

    // Chunk and embed each page
    let totalChunks = 0;
    for (const page of pages) {
      const chunks = chunkMarkdown({
        pageId: page.id,
        title: page.title,
        path: page.path,
        content: page.content,
      });

      for (const chunk of chunks) {
        const vector = await createEmbedding(chunk.text);
        await table.add([
          {
            id: crypto.randomUUID(),
            text: chunk.text,
            vector,
            page_id: chunk.pageId,
            page_title: chunk.pageTitle,
            page_path: chunk.pagePath,
            heading_path: chunk.headingPath,
          },
        ]);
        totalChunks++;
      }
    }

    const durationMs = Date.now() - startTime;

    return Response.json({
      stats: {
        pagesIndexed: pages.length,
        chunksCreated: totalChunks,
        durationMs,
      },
    });
  } finally {
    releaseSyncLock();
  }
}
