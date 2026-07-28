import { getConfig } from "@/lib/config";
import { ensureTables, replaceChunksTable } from "@/lib/lancedb";
import { fetchWikiPages, type WikiFetchResult } from "@/lib/wiki";
import { chunkMarkdown, type Chunk } from "@/lib/chunker";
import { createEmbedding } from "@/lib/ollama";
import { acquireSyncLock, releaseSyncLock } from "@/lib/sync-lock";
import { mapWithConcurrency } from "@/lib/concurrency";

const EMBED_CONCURRENCY = 5;

type EmbeddedRow = {
  id: string;
  text: string;
  vector: number[];
  page_id: string;
  page_title: string;
  page_path: string;
  heading_path: string;
};

async function embedChunk(chunk: Chunk): Promise<EmbeddedRow | null> {
  try {
    const vector = await createEmbedding(chunk.text);
    return {
      id: crypto.randomUUID(),
      text: chunk.text,
      vector,
      page_id: chunk.pageId,
      page_title: chunk.pageTitle,
      page_path: chunk.pagePath,
      heading_path: chunk.headingPath,
    };
  } catch {
    return null;
  }
}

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
    let fetchResult: WikiFetchResult;
    try {
      fetchResult = await fetchWikiPages();
    } catch {
      return Response.json(
        {
          error: `wiki.js not reachable at ${config.wikiBaseUrl}${config.wikiGraphqlPath}`,
        },
        { status: 502 }
      );
    }
    const { pages, failedPageIds: pagesFailed } = fetchResult;

    if (pages.length === 0) {
      return Response.json(
        {
          error:
            "wiki.js returned no pages; refusing to wipe the existing index.",
        },
        { status: 422 }
      );
    }

    await ensureTables();

    // Chunk every page up front so we can bail out before touching the
    // index if there's nothing to embed.
    const allChunks: Chunk[] = pages.flatMap((page) =>
      chunkMarkdown({
        pageId: page.id,
        title: page.title,
        path: page.path,
        content: page.content,
      })
    );

    if (allChunks.length === 0) {
      return Response.json(
        {
          error:
            "No chunkable content found in fetched pages; refusing to wipe the existing index.",
        },
        { status: 422 }
      );
    }

    const embedded = await mapWithConcurrency(
      allChunks,
      EMBED_CONCURRENCY,
      embedChunk
    );
    const rows = embedded.filter((row): row is EmbeddedRow => row !== null);
    const chunksFailed = embedded.length - rows.length;

    if (rows.length === 0) {
      return Response.json(
        {
          error: "Embedding failed for every chunk; existing index left unchanged.",
        },
        { status: 502 }
      );
    }

    // Atomically replaces the live `chunks` table via LanceDB's overwrite
    // mode (a single versioned swap) — no separate staging table needed.
    await replaceChunksTable(rows);

    const durationMs = Date.now() - startTime;

    return Response.json({
      stats: {
        pagesIndexed: pages.length,
        pagesFailed,
        chunksCreated: rows.length,
        chunksFailed,
        durationMs,
      },
    });
  } finally {
    releaseSyncLock();
  }
}
