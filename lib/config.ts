export type AppConfig = {
  ollamaBaseUrl: string;
  ollamaModel: string;
  wikiBaseUrl: string;
  wikiGraphqlPath: string;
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
    ollamaModel: requireEnv("OLLAMA_MODEL", "mistral:3b"),
    wikiBaseUrl: requireEnv("WIKI_BASE_URL", "http://localhost:3001"),
    wikiGraphqlPath: requireEnv("WIKI_GRAPHQL_PATH", "/graphql"),
    lancedbPath: requireEnv("LANCEDB_PATH", "./data/lancedb"),
  };
}
