const TOKEN_ESTIMATE_RATIO = 350 / 500; // ~350 words per 500 tokens
const MAX_TOKENS = 500;

function estimateTokens(text: string): number {
  const words = text.split(/\s+/).length;
  return Math.round(words / TOKEN_ESTIMATE_RATIO);
}

export type ChunkInput = {
  pageId: string;
  title: string;
  path: string;
  content: string;
};

export type Chunk = {
  text: string;
  pageId: string;
  pageTitle: string;
  pagePath: string;
  headingPath: string;
};

export function chunkMarkdown(input: ChunkInput): Chunk[] {
  const { pageId, title, path, content } = input;
  const chunks: Chunk[] = [];

  // Split on ## or ### headings
  const headingRegex = /^(#{2,3})\s+(.+)$/gm;
  let lastIndex = 0;
  let lastHeading = "Introduction";
  let match: RegExpExecArray | null;

  const sections: Array<{ heading: string; text: string }> = [];

  while ((match = headingRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      const preceding = content.slice(lastIndex, match.index).trim();
      if (preceding) {
        sections.push({ heading: lastHeading, text: preceding });
      }
    }
    lastHeading = match[2].trim();
    lastIndex = match.index;
  }

  // Remaining content after last heading
  const remaining = content.slice(lastIndex).trim();
  if (remaining) {
    sections.push({ heading: lastHeading, text: remaining });
  }

  for (const section of sections) {
    if (estimateTokens(section.text) <= MAX_TOKENS) {
      chunks.push({
        text: section.text,
        pageId,
        pageTitle: title,
        pagePath: path,
        headingPath: section.heading,
      });
    } else {
      // Split oversized sections on paragraph boundaries
      const paragraphs = section.text.split(/\n\n+/);
      let currentChunk = "";
      for (const para of paragraphs) {
        const candidate = currentChunk ? `${currentChunk}\n\n${para}` : para;
        if (estimateTokens(candidate) > MAX_TOKENS && currentChunk) {
          chunks.push({
            text: currentChunk,
            pageId,
            pageTitle: title,
            pagePath: path,
            headingPath: section.heading,
          });
          currentChunk = para;
        } else {
          currentChunk = candidate;
        }
      }
      if (currentChunk) {
        chunks.push({
          text: currentChunk,
          pageId,
          pageTitle: title,
          pagePath: path,
          headingPath: section.heading,
        });
      }
    }
  }

  return chunks;
}
