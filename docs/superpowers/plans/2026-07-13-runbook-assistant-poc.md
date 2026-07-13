# Runbook Assistant POC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a POC runbook assistant that answers project/runbook questions from wiki.js content using Ollama Mistral 3B and embedded LanceDB, with manual sync triggered on wiki updates.

**Architecture:** Next.js hosts both the UI and API routes. The API layer fetches wiki.js pages via GraphQL, chunks and embeds content through Ollama, and stores vectors in embedded LanceDB. Chat uses RAG retrieval and streams responses via SSE to the frontend.

**Tech Stack:** Next.js 16.2.10, React 19.2.4, TypeScript 5, Tailwind 4, `@lancedb/lancedb`, Ollama, wiki.js GraphQL, Docker Compose.

## Global Constraints

- POC scope only: no authentication or multi-user access.
- wiki.js is the single source of truth and is read-only from this app.
- Sync is manually triggered on wiki updates; no automatic/polling sync.
- Vector store is embedded LanceDB in the app container, persisted at `./data/lancedb`.
- LLM and embedding model is `mistral:3b` via Ollama.
- Retrieval defaults to top-K = 5 and chunk size target ~500 tokens, heading-aware.
- Sync behavior is full replace for the `chunks` table (drop and rebuild), idempotent by design.
- API errors must use explicit status codes: 503 Ollama unreachable, 502 wiki.js unreachable, 409 concurrent sync.
- Must verify Next.js v16 behavior against local docs in `node_modules/next/dist/docs` before writing any Next.js-specific code (routing, streaming Response APIs).
- Keep implementation DRY and YAGNI; each task ends with passing verification and a commit.

---

### Task 1: Environment and Dependency Baseline

**Files:**

- Modify: `package.json`
- Create: `.env.example`
- Create: `lib/config.ts`

**Interfaces:**

- Consumes: none.
- Produces:
  - `getConfig(): { ollamaBaseUrl: string; ollamaModel: string; wikiBaseUrl: string; wikiGraphqlPath: string; lancedbPath: string }`

- [ ] **Step 1: Verify Next.js version-specific docs before coding.**

Run: `ls node_modules/next/dist/docs`
Expected: directory listing including `01-app`, `02-pages`, `03-architecture`, `04-community`, `index.md`.

- [ ] **Step 2: Install runtime dependencies.**

Run:

```bash
npm install @lancedb/lancedb graphql-request graphql react-markdown react-syntax-highlighter uuid zustand
```

Expected: install completes without errors; `package.json` and `package-lock.json` updated.

- [ ] **Step 3: Install dev dependency for syntax highlighter typing.**

Run:

```bash
npm install --save-dev @types/react-syntax-highlighter
```

Expected: package added under `devDependencies`.

- [ ] **Step 4: Add `.env.example` with explicit variables.**

```
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=mistral:3b
WIKI_BASE_URL=http://localhost:3001
WIKI_GRAPHQL_PATH=/graphql
LANCEDB_PATH=./data/lancedb
```

- [ ] **Step 5: Add typed config loader in `lib/config.ts`.**

```ts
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
```

- [ ] **Step 6: Verify baseline app still builds.**

Run: `npm run build`
Expected: build succeeds with no type errors.

- [ ] **Step 7: Commit.**

```bash
git add package.json package-lock.json .env.example lib/config.ts
git commit -m "chore: add runbook assistant dependencies and typed env config"
```

---

### Task 2: Core Back-end Adapters and Health Endpoint

**Files:**

- Create: `lib/lancedb.ts`
- Create: `lib/wiki.ts`
- Create: `lib/ollama.ts`
- Create: `app/api/health/route.ts`

**Interfaces:**

- Consumes: `getConfig()` from `lib/config.ts` (Task 1).
- Produces:
  - `getDb(): Promise<LanceDbConnection>`
  - `ensureTables(): Promise<void>` — creates `chunks` and `threads` tables if missing, matching the schema in the design spec (`docs/superpowers/specs/2026-07-13-runbook-assistant-design.md`).
  - `fetchWikiPages(): Promise<Array<{ id: string; title: string; path: string; content: string }>>`
  - `createEmbedding(input: string): Promise<number[]>`
  - `streamCompletion(payload: { prompt: string }): AsyncIterable<string>`

- [ ] **Step 1: Define manual health check scenarios.**

Document (as a code comment in the route file) the three scenarios the route must handle: all dependencies reachable → `200 ok`; one or more unreachable → `200` with `status: "degraded"` and per-dependency booleans; LanceDB read failure → `status: "error"`.

- [ ] **Step 2: Implement `lib/lancedb.ts`.**

Connect to the embedded LanceDB at `getConfig().lancedbPath`. Define the `chunks` table schema (`id`, `text`, `vector: number[]`, `page_id`, `page_title`, `page_path`) and `threads` table schema (`id`, `thread_id`, `role`, `content`, `created_at`) per the design spec. `ensureTables()` creates tables only if they don't already exist (idempotent).

- [ ] **Step 3: Implement `lib/wiki.ts`.**

Use `graphql-request` to query wiki.js at `${wikiBaseUrl}${wikiGraphqlPath}`. Query `pages { list { id, path, title } }` then fetch each page's rendered content via the `pages.single(id)` query (or the equivalent field available in the deployed wiki.js GraphQL schema — verify against a running instance or wiki.js's published API docs before finalizing field names). Map results to `{ id, title, path, content }`.

- [ ] **Step 4: Implement `lib/ollama.ts`.**

`createEmbedding(input)` — POST to `${ollamaBaseUrl}/api/embeddings` with `{ model: ollamaModel, prompt: input }`, return `response.embedding`.

`streamCompletion({ prompt })` — POST to `${ollamaBaseUrl}/api/generate` with `{ model: ollamaModel, prompt, stream: true }`, return an async generator yielding each parsed `response` token from the newline-delimited JSON stream.

- [ ] **Step 5: Implement `app/api/health/route.ts`.**

`GET` handler that pings Ollama (`GET /api/tags`), wiki.js (GraphQL introspection or a trivial query), and LanceDB (`ensureTables()`), returning:

```json
{ "status": "ok" | "degraded" | "error", "ollama": true, "wiki": true, "lancedb": true }
```

- [ ] **Step 6: Run verification.**

Run: `npm run dev` (background), then:

```bash
curl -s http://localhost:3000/api/health
```

Expected: `200` with JSON body containing `status`, `ollama`, `wiki`, `lancedb` keys. If Ollama/wiki.js are not running locally, `status` should be `"degraded"` with the corresponding boolean `false` — this is acceptable for this task; full connectivity is verified in later tasks once services are running.

- [ ] **Step 7: Commit.**

```bash
git add lib/lancedb.ts lib/wiki.ts lib/ollama.ts app/api/health/route.ts
git commit -m "feat: add lancedb, wiki, and ollama adapters plus health endpoint"
```

---

### Task 3: Chunking and Manual Sync Pipeline

**Files:**

- Create: `lib/chunker.ts`
- Create: `lib/sync-lock.ts`
- Create: `app/api/sync/route.ts`
- Test: `lib/chunker.test.ts`

**Interfaces:**

- Consumes: `fetchWikiPages()`, `createEmbedding()`, `ensureTables()`, `getDb()` (Task 2).
- Produces:
  - `chunkMarkdown(input: { pageId: string; title: string; path: string; content: string }): Array<{ text: string; pageId: string; pageTitle: string; pagePath: string; headingPath: string }>`
  - `acquireSyncLock(): boolean`
  - `releaseSyncLock(): void`

- [ ] **Step 1: Write failing unit tests for chunk boundaries.**

```ts
import { describe, it, expect } from "vitest"; // or project's configured test runner
import { chunkMarkdown } from "./chunker";

describe("chunkMarkdown", () => {
  it("splits on heading boundaries", () => {
    const content = "## Section A\ntext a\n\n## Section B\ntext b";
    const chunks = chunkMarkdown({
      pageId: "p1",
      title: "Page",
      path: "/p1",
      content,
    });
    expect(chunks).toHaveLength(2);
    expect(chunks[0].headingPath).toBe("Section A");
    expect(chunks[1].headingPath).toBe("Section B");
  });

  it("splits oversized sections by paragraph", () => {
    const bigParagraph = "word ".repeat(600);
    const content = `## Big Section\n${bigParagraph}\n\nSecond paragraph.`;
    const chunks = chunkMarkdown({
      pageId: "p1",
      title: "Page",
      path: "/p1",
      content,
    });
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.pageId).toBe("p1");
      expect(c.pageTitle).toBe("Page");
      expect(c.pagePath).toBe("/p1");
    }
  });

  it("retains metadata on every chunk", () => {
    const content = "## Only Section\nshort text";
    const chunks = chunkMarkdown({
      pageId: "abc",
      title: "T",
      path: "/t",
      content,
    });
    expect(chunks[0]).toMatchObject({
      pageId: "abc",
      pageTitle: "T",
      pagePath: "/t",
    });
  });
});
```

Note: if the project has no test runner configured yet, install `vitest` as a dev dependency (`npm install --save-dev vitest`) and add a `"test": "vitest run"` script to `package.json` as part of this step.

- [ ] **Step 2: Run tests to verify they fail.**

Run: `npm test`
Expected: FAIL — `chunker.ts` does not exist yet.

- [ ] **Step 3: Implement `lib/chunker.ts`.**

Split markdown on `##`/`###` headings first; for any resulting section exceeding ~500 tokens (~350 words), further split on blank-line paragraph boundaries. Attach `pageId`, `pageTitle`, `pagePath`, and `headingPath` (the heading text) to every chunk.

- [ ] **Step 4: Run tests to verify they pass.**

Run: `npm test`
Expected: PASS — all 3 tests green.

- [ ] **Step 5: Implement `lib/sync-lock.ts`.**

Simple in-memory module-level boolean flag (acceptable for single-process POC): `acquireSyncLock()` returns `false` if already locked, else sets the flag and returns `true`. `releaseSyncLock()` clears the flag.

- [ ] **Step 6: Implement `app/api/sync/route.ts`.**

`POST` handler: call `acquireSyncLock()`; if `false`, return `409` with `{ "error": "Sync already in progress." }`. Otherwise: fetch pages via `fetchWikiPages()`, drop and recreate the `chunks` table, chunk each page via `chunkMarkdown()`, embed each chunk via `createEmbedding()`, insert rows into `chunks`. On completion (success or failure), call `releaseSyncLock()`. On wiki.js fetch failure, return `502` with `{ "error": "wiki.js not reachable at {url}" }`. On success, return `200` with `{ "stats": { "pagesIndexed": N, "chunksCreated": M, "durationMs": D } }`.

- [ ] **Step 7: Verify sync endpoint manually.**

Run: `npm run dev`, then:

```bash
curl -s -X POST http://localhost:3000/api/sync
```

Expected: JSON response with `stats.pagesIndexed`, `stats.chunksCreated`, `stats.durationMs` (or a `502` if wiki.js isn't reachable in the dev environment — acceptable at this stage, note it in the report).

- [ ] **Step 8: Verify concurrent sync behavior.**

Run:

```bash
for i in 1 2 3; do curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:3000/api/sync & done; wait
```

Expected: exactly one `200` (or `502`) and the rest `409`.

- [ ] **Step 9: Commit.**

```bash
git add lib/chunker.ts lib/chunker.test.ts lib/sync-lock.ts app/api/sync/route.ts package.json
git commit -m "feat: implement manual wiki sync with chunking, embeddings, and lock"
```

---

### Task 4: RAG Chat and Thread APIs

**Files:**

- Create: `lib/prompt.ts`
- Create: `app/api/chat/route.ts`
- Create: `app/api/threads/route.ts`
- Create: `app/api/threads/[id]/route.ts`

**Interfaces:**

- Consumes: `createEmbedding()`, `streamCompletion()` (Task 2); LanceDB vector search and `threads` table writes (Task 2).
- Produces:
  - `buildRagPrompt(input: { query: string; contexts: Array<{ pageTitle: string; headingPath: string; text: string }> }): string`
  - `POST /api/chat` request body: `{ threadId: string; content: string }`
  - `GET /api/threads` response body: `{ threads: Array<{ id: string; title: string; lastMessage: string; updatedAt: string }> }`

- [ ] **Step 1: Implement `lib/prompt.ts`.**

```ts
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
```

- [ ] **Step 2: Implement `app/api/chat/route.ts`.**

`POST` handler accepting `{ threadId, content }`. Flow: if `content` is empty, return `400`. Embed `content` via `createEmbedding()`. Search the `chunks` table for top-5 nearest vectors. If Ollama is unreachable, return `503`. If no chunks exist (empty index), skip retrieval and note in the prompt that no context is available. Build the prompt via `buildRagPrompt()`. Stream the response from `streamCompletion()` as SSE: each token as `data: {"token":"..."}\n\n`, ending with `data: [DONE]\n\n`. Persist the user message and the accumulated assistant reply to the `threads` table with `thread_id`, `role`, `content`, `created_at`.

- [ ] **Step 3: Implement `app/api/threads/route.ts`.**

`POST`: generate a new `thread_id` via `uuid` (v4), return `{ id }`. `GET`: query the `threads` table, group rows by `thread_id`, return one summary per thread: `{ id, title (first user message, truncated to 60 chars), lastMessage, updatedAt }`, sorted by most recent activity.

- [ ] **Step 4: Implement `app/api/threads/[id]/route.ts`.**

`GET`: query the `threads` table filtered by `thread_id`, return all rows ordered by `created_at` ascending as `{ messages: Array<{ role, content, created_at }> }`.

- [ ] **Step 5: Verify chat streaming.**

Run:

```bash
curl -N -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"threadId":"t1","content":"How do I restart service X?"}'
```

Expected: a sequence of `data: {"token":"..."}` lines terminated by `data: [DONE]`.

- [ ] **Step 6: Verify route error paths.**

- Empty index: `curl` a chat request against a freshly initialized (unsynced) DB — expect the assistant's reply text to state it has no indexed knowledge (not an HTTP error).
- Ollama down: stop Ollama (or point `OLLAMA_BASE_URL` at an invalid port), send a chat request — expect `503`.
- Confirm `/api/threads` and `/api/threads/[id]` return well-formed JSON matching the shapes above.

- [ ] **Step 7: Commit.**

```bash
git add lib/prompt.ts app/api/chat/route.ts app/api/threads/route.ts "app/api/threads/[id]/route.ts"
git commit -m "feat: add rag chat sse endpoint and thread management apis"
```

---

### Task 5: Chat UI Shell and Theming

**Files:**

- Modify: `app/page.tsx`
- Modify: `app/layout.tsx`
- Modify: `app/globals.css`
- Create: `lib/store.ts`
- Create: `components/chat/app-shell.tsx`
- Create: `components/chat/sidebar.tsx`
- Create: `components/chat/chat-pane.tsx`
- Create: `components/chat/composer.tsx`
- Create: `components/chat/message-stream.tsx`
- Create: `components/chat/user-message.tsx`
- Create: `components/chat/assistant-message.tsx`

**Interfaces:**

- Consumes: `/api/threads`, `/api/threads/[id]`, `/api/chat`, `/api/sync` (Tasks 3–4).
- Produces:
  - `ChatState`: `{ threads: Thread[]; activeThreadId: string | null; messages: Message[]; isStreaming: boolean; syncStatus: 'idle' | 'syncing' | 'error' }`
  - Store actions: `createThread()`, `selectThread(id: string)`, `sendMessage(content: string)`, `triggerSync()`

- [ ] **Step 1: Implement warm-neutral theme tokens in `app/globals.css`.**

Add the CSS custom properties from `RUNBOOK_ASSISTANT_FRONTEND.md` (light and dark `--bg`, `--panel`, `--surface`, `--surface-2`, `--text`, `--text-muted`, `--border`, `--accent`, `--accent-strong`, `--focus`, `--danger`) under `:root` and a `@media (prefers-color-scheme: dark)` block, replacing the current placeholder `--background`/`--foreground` tokens.

- [ ] **Step 2: Implement `lib/store.ts` with Zustand.**

```ts
import { create } from "zustand";

export type Thread = {
  id: string;
  title: string;
  lastMessage: string;
  updatedAt: string;
};
export type Message = { role: "user" | "assistant"; content: string };

type ChatState = {
  threads: Thread[];
  activeThreadId: string | null;
  messages: Message[];
  isStreaming: boolean;
  syncStatus: "idle" | "syncing" | "error";
  setThreads: (threads: Thread[]) => void;
  setActiveThread: (id: string | null) => void;
  setMessages: (messages: Message[]) => void;
  appendMessage: (message: Message) => void;
  setStreaming: (value: boolean) => void;
  setSyncStatus: (value: ChatState["syncStatus"]) => void;
};

export const useChatStore = create<ChatState>((set) => ({
  threads: [],
  activeThreadId: null,
  messages: [],
  isStreaming: false,
  syncStatus: "idle",
  setThreads: (threads) => set({ threads }),
  setActiveThread: (id) => set({ activeThreadId: id }),
  setMessages: (messages) => set({ messages }),
  appendMessage: (message) =>
    set((s) => ({ messages: [...s.messages, message] })),
  setStreaming: (value) => set({ isStreaming: value }),
  setSyncStatus: (value) => set({ syncStatus: value }),
}));
```

Data-fetching actions (`createThread`, `selectThread`, `sendMessage`, `triggerSync`) are implemented as plain async functions in this file that call the store's setters — full SSE wiring for `sendMessage` happens in Task 6; in this task, implement `createThread` (POST `/api/threads`) and `selectThread` (GET `/api/threads/[id]`, populate `messages`) only. Leave `sendMessage` and `triggerSync` as stubs that log "not yet implemented" — Task 6 replaces them.

- [ ] **Step 3: Build `components/chat/sidebar.tsx`.**

Render thread list grouped by Today/Yesterday/Previous 7 days/Older (per `RUNBOOK_ASSISTANT_FRONTEND.md`), a "New Chat" button calling `createThread()`, and a sync button placeholder (wired fully in Task 6).

- [ ] **Step 4: Build `components/chat/chat-pane.tsx`, `message-stream.tsx`, `user-message.tsx`, `assistant-message.tsx`.**

`chat-pane.tsx` renders a top bar (thread title) and mounts `message-stream.tsx`, which maps `messages` from the store to `user-message.tsx` (right-aligned bubble) or `assistant-message.tsx` (left-aligned block, plain text for now — markdown rendering added in Task 6).

- [ ] **Step 5: Build `components/chat/composer.tsx`.**

Sticky textarea + send button. Enter sends (calls `sendMessage` stub), Shift+Enter inserts newline, send disabled when input is empty.

- [ ] **Step 6: Build `components/chat/app-shell.tsx` and wire `app/page.tsx`.**

`app-shell.tsx` composes `sidebar.tsx` (aside) + `chat-pane.tsx` (main) in the two-pane grid layout from the frontend spec. Replace the boilerplate content in `app/page.tsx` with `<AppShell />`. Update `app/layout.tsx` metadata title/description to reflect "Runbook Assistant".

- [ ] **Step 7: Verify responsive behavior.**

Run: `npm run dev`, open `http://localhost:3000` in a browser, resize to desktop (>=1024px), tablet (768–1023px), and mobile (<768px) widths.
Expected: two-pane layout on desktop; sidebar collapses/becomes drawer on tablet/mobile per spec. No console errors.

- [ ] **Step 8: Commit.**

```bash
git add app/page.tsx app/layout.tsx app/globals.css lib/store.ts components/chat
git commit -m "feat: build runbook chat ui shell with state and theming"
```

---

### Task 6: SSE Streaming UX, Sync UX, and Error States

**Files:**

- Modify: `components/chat/composer.tsx`
- Modify: `components/chat/assistant-message.tsx`
- Modify: `components/chat/sidebar.tsx`
- Modify: `components/chat/message-stream.tsx`
- Modify: `lib/store.ts`

**Interfaces:**

- Consumes: `/api/chat` SSE stream, `/api/sync` (Tasks 3–4); `ChatState` (Task 5).
- Produces:
  - `sendMessage(content: string)` — full SSE implementation replacing the Task 5 stub.
  - `triggerSync()` — full implementation replacing the Task 5 stub.

- [ ] **Step 1: Implement `sendMessage` SSE parsing in `lib/store.ts`.**

Use `fetch` with an `AbortController`; append the user message immediately via `appendMessage`; set `isStreaming: true`; read the response body via `response.body.getReader()`, decode chunks, split on `\n\n`, parse each `data: ...` line, append/accumulate tokens into a running assistant message (update the last message in `messages` incrementally); on `[DONE]`, finalize and set `isStreaming: false`. Store the `AbortController` in state so a stop action can call `.abort()`.

- [ ] **Step 2: Add stop button to `components/chat/composer.tsx`.**

Show a stop button instead of send while `isStreaming` is true; clicking it aborts the in-flight fetch.

- [ ] **Step 3: Render markdown and code highlighting in `components/chat/assistant-message.tsx`.**

Use `react-markdown` for the message body and `react-syntax-highlighter` for fenced code blocks (via a custom `code` renderer passed to `react-markdown`'s `components` prop).

- [ ] **Step 4: Implement `triggerSync` in `lib/store.ts` and wire the sync button in `components/chat/sidebar.tsx`.**

`triggerSync()` sets `syncStatus: "syncing"`, calls `POST /api/sync`, sets `syncStatus: "error"` on non-2xx or network failure, else `"idle"` after briefly showing success (e.g., 2 seconds) — per the sync button state spec (idle/syncing/error/complete).

- [ ] **Step 5: Add empty/loading/error/disconnected states to `components/chat/message-stream.tsx`.**

Empty thread: warm welcome message + 3–5 suggested prompt chips. Loading: skeleton lines. Error: inline error block with retry action (re-invoke `sendMessage` with the last user content). Disconnected (health check failing): persistent banner.

- [ ] **Step 6: Verify full UI flow manually.**

- Send a message, confirm tokens appear incrementally (not all at once).
- Click stop mid-stream, confirm the request aborts and the composer re-enables.
- Trigger sync, confirm the button cycles idle → syncing → success/error → idle.
- Disconnect Ollama and confirm the disconnected banner appears.

- [ ] **Step 7: Commit.**

```bash
git add components/chat lib/store.ts
git commit -m "feat: add streaming, sync ux, and error states"
```

---

### Task 7: Dockerization, Operational README, and Final Verification

**Files:**

- Create: `docker-compose.yml`
- Create: `Dockerfile`
- Modify: `README.md`

**Interfaces:**

- Consumes: `app/api/health/route.ts` (Task 2), `.env.example` (Task 1).
- Produces: a runnable three-container stack (`app`, `ollama`, `wiki`) with health checks and a documented operational workflow.

- [ ] **Step 1: Create `Dockerfile` for the Next.js app.**

Multi-stage build: install dependencies, `npm run build`, run `npm start` in the final stage. Expose port 3000.

- [ ] **Step 2: Create `docker-compose.yml`.**

Three services:

- `app`: builds from local `Dockerfile`, depends on `ollama` and `wiki`, env vars pointing at service hostnames (`OLLAMA_BASE_URL=http://ollama:11434`, `WIKI_BASE_URL=http://wiki:3000`), volume `./data/lancedb:/app/data/lancedb`, healthcheck `curl -f http://localhost:3000/api/health`.
- `ollama`: `ollama/ollama` image, volume for model cache, healthcheck `ollama list`.
- `wiki`: `requarks/wiki` image (or the project's chosen wiki.js image/tag), healthcheck against its GraphQL endpoint.

- [ ] **Step 3: Add restart policies.**

`restart: unless-stopped` on all three services.

- [ ] **Step 4: Update `README.md`.**

Add sections: "Local Development" (`npm install`, `.env.local` from `.env.example`, `npm run dev`), "Docker" (`docker compose up --build`), "Syncing the Knowledge Base" (when/how to trigger `/api/sync` after a wiki.js edit), and a troubleshooting table mapping `502`/`503`/`409` responses to causes and fixes (mirroring the Error Handling table in `docs/superpowers/specs/2026-07-13-runbook-assistant-design.md`).

- [ ] **Step 5: Run final verification matrix.**

```bash
npm run lint
npm run build
docker compose up --build -d
curl -s http://localhost:3000/api/health
curl -s -X POST http://localhost:3000/api/sync
curl -N -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"threadId":"final","content":"Summarize rollback for service Y"}'
docker compose down
```

Expected: lint passes, build succeeds, health check returns `200`, sync returns stats, chat streams tokens ending in `[DONE]`.

- [ ] **Step 6: Commit.**

```bash
git add docker-compose.yml Dockerfile README.md
git commit -m "chore: dockerize runbook assistant and document operations"
```

---

## Spec Coverage Self-Review

- Architecture and containers: Tasks 1, 2, 7.
- Manual sync, full-replace index: Task 3.
- RAG chat with top-K retrieval and SSE: Tasks 4, 6.
- Thread APIs and chat history: Task 4.
- Frontend shell and warm-neutral theme: Task 5.
- UI states for sync/stream/error/empty/disconnected: Task 6.
- Health checks and operational runbook: Tasks 2, 7.
- Out-of-scope constraints (no auth, no write-back, no auto-sync): enforced via Global Constraints; not implemented as tasks.

**Placeholder scan:** no TBD/TODO markers present.
**Type consistency:** `ChatState`, `Thread`, `Message`, and route contracts are consistent across Tasks 4–6.

## Task Sequencing

Sequential: Task 1 → 2 → 3 → 4 → 5 → 6 → 7. Each task's interfaces depend on the prior task's outputs.

## Notes for the Controller

- If wiki.js's actual GraphQL schema differs from the assumed `pages.list`/`pages.single` shape, pause at Task 2 Step 3 and adjust `fetchWikiPages()` against the real schema (introspect with a running wiki.js instance) before proceeding.
- If `@lancedb/lancedb` native bindings fail to install or load in this environment, stop and escalate — do not silently swap vector stores.
