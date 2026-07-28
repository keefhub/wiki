export type AppConfig = {
  ollamaBaseUrl: string;
  ollamaModel: string;
  ollamaEmbedModel: string;
  ollamaGenerateTimeoutMs: number;
  wikiBaseUrl: string;
  wikiGraphqlPath: string;
  wikiApiToken: string | undefined;
  lancedbPath: string;
};

function requireEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getConfig(): AppConfig {
  return {
    ollamaBaseUrl: requireEnv("OLLAMA_BASE_URL", "http://localhost:11434"),
    ollamaModel: requireEnv("OLLAMA_MODEL", "mistral"),
    ollamaEmbedModel: requireEnv("OLLAMA_EMBED_MODEL", "nomic-embed-text:v1.5"),
    // Idle timeout (reset on every streamed chunk), not a total-duration
    // cap. CPU-only Ollama inference can spend minutes silently evaluating
    // the prompt before the first token streams back, so this needs to
    // cover that worst-case silent gap, not a typical HTTP timeout.
    ollamaGenerateTimeoutMs: Number(
      requireEnv("OLLAMA_GENERATE_TIMEOUT_MS", "600000")
    ),
    wikiBaseUrl: requireEnv("WIKI_BASE_URL", "http://localhost:3001"),
    wikiGraphqlPath: requireEnv("WIKI_GRAPHQL_PATH", "/graphql"),
    wikiApiToken: process.env.WIKI_API_TOKEN,
    lancedbPath: requireEnv("LANCEDB_PATH", "./data/lancedb"),
  };
}
