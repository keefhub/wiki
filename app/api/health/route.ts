/**
 * Health check scenarios:
 * - All dependencies reachable → 200 { status: "ok", ollama: true, wiki: true, lancedb: true }
 * - One or more unreachable → 200 { status: "degraded", ollama: false, wiki: true, lancedb: true }
 * - LanceDB read failure → 200 { status: "error", ollama: ..., wiki: ..., lancedb: false }
 */
import { getConfig } from "@/lib/config";
import { ensureTables, getDb } from "@/lib/lancedb";

export async function GET() {
  const config = getConfig();
  const result = { ollama: false, wiki: false, lancedb: false };

  // Check Ollama
  try {
    const ollamaRes = await fetch(`${config.ollamaBaseUrl}/api/tags`, {
      signal: AbortSignal.timeout(5000),
    });
    result.ollama = ollamaRes.ok;
  } catch {
    result.ollama = false;
  }

  // Check wiki.js
  try {
    const wikiRes = await fetch(
      `${config.wikiBaseUrl}${config.wikiGraphqlPath}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: "{ __typename }" }),
        signal: AbortSignal.timeout(5000),
      }
    );
    result.wiki = wikiRes.ok;
  } catch {
    result.wiki = false;
  }

  // Check LanceDB
  try {
    await ensureTables();
    await getDb();
    result.lancedb = true;
  } catch {
    result.lancedb = false;
  }

  const allOk = result.ollama && result.wiki && result.lancedb;
  const anyFailed = !result.ollama || !result.wiki || !result.lancedb;

  return Response.json({
    status: allOk ? "ok" : anyFailed ? "degraded" : "error",
    ...result,
  });
}
