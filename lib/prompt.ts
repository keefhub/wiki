export function buildRagPrompt(input: {
  query: string;
  contexts: Array<{ pageTitle: string; headingPath: string; text: string }>;
}): string {
  const contextBlock = input.contexts
    .map((c) => `${c.text}\n(from "${c.pageTitle} > ${c.headingPath}")`)
    .join("\n\n");

  return `System: You are a knowledgeable runbook assistant. Answer questions using
only the provided context. If the context doesn't contain relevant
information, say so. Cite the page title and section when referencing
specific procedures.

Context:
${contextBlock}

User: ${input.query}`;
}
