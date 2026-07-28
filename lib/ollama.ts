import { getConfig } from "./config";

export async function createEmbedding(input: string): Promise<number[]> {
  const config = getConfig();
  const response = await fetch(`${config.ollamaBaseUrl}/api/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.ollamaEmbedModel, prompt: input }),
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    throw new Error(`Ollama embedding failed: ${response.status}`);
  }

  const data = (await response.json()) as { embedding: number[] };
  return data.embedding;
}

export async function* streamCompletion(payload: {
  prompt: string;
}): AsyncGenerator<string> {
  const config = getConfig();

  // An idle timeout (reset on every chunk received) rather than an absolute
  // one: CPU-only Ollama inference can spend minutes silently evaluating the
  // prompt before the first token streams back, so a fixed total-duration
  // deadline aborts mid-response instead of only on a genuine hang.
  const controller = new AbortController();
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const resetIdleTimer = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(
      () => controller.abort(),
      config.ollamaGenerateTimeoutMs
    );
  };
  resetIdleTimer();

  try {
    const response = await fetch(`${config.ollamaBaseUrl}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.ollamaModel,
        prompt: payload.prompt,
        stream: true,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Ollama generate failed: ${response.status}`);
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error("No response body from Ollama");

    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      resetIdleTimer();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line) as { response?: string; done?: boolean };
          if (parsed.response) {
            yield parsed.response;
          }
        } catch {
          // Skip unparseable lines
        }
      }
    }
  } finally {
    clearTimeout(idleTimer);
  }
}
