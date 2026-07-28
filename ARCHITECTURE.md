# System Architecture

> Runbook Assistant — a RAG chat app over wiki.js content, using Ollama (`nomic-embed-text` for embeddings, `mistral` for inference) and LanceDB as the embedded vector store.
>
> **Agent note:** This file is indexed for fast lookup. Use the **File Index** table below to jump straight to the file that owns a concept instead of grepping the whole tree. Only read the source file itself if you need implementation detail beyond what's summarized here.

## Index

- [Quick Facts](#quick-facts)
- [File Index](#file-index) — path → responsibility → key exports (read this first)
- [Runtime Topology](#runtime-topology) — 3 containers
- [Request Flows](#request-flows) — sync flow, chat flow
- [Data Model (LanceDB)](#data-model-lancedb)
- [Config / Env Vars](#config--env-vars)
- [Frontend State](#frontend-state)
- [Related Docs](#related-docs)

## Quick Facts

|                             |                                                            |
| --------------------------- | ---------------------------------------------------------- |
| Framework                   | Next.js 16 (App Router), React 19                          |
| Language                    | TypeScript                                                 |
| Vector DB                   | LanceDB (embedded, file-backed at `./data/lancedb`)        |
| Embeddings                  | Ollama running `nomic-embed-text`, reached over HTTP       |
| LLM (inference)             | Ollama running `mistral`, reached over HTTP                |
| Source of truth for content | wiki.js (GraphQL API)                                      |
| State mgmt (frontend)       | Zustand (`lib/store.ts`)                                   |
| Styling                     | Tailwind CSS v4                                            |
| Package manager             | npm                                                        |
| Local dev                   | `npm run dev`                                              |
| Full stack                  | `npm run stack:up` / `stack:down` (wraps `docker compose`) |

## File Index

Read this table before opening files. It tells you which file to open for a given concern.

### Backend / lib

| File                                 | Responsibility                                                                                                                         | Key exports                                                                          |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [lib/config.ts](lib/config.ts)       | Central env-var config loader, throws if a required var is missing and has no fallback                                                 | `getConfig()`, `AppConfig`                                                           |
| [lib/lancedb.ts](lib/lancedb.ts)     | LanceDB connection singleton + schema bootstrap for `threads`; atomic `chunks` table replacement via LanceDB's overwrite mode (renameTable is Cloud-only, not available in OSS) | `getDb()`, `ensureTables()`, `replaceChunksTable()`                                  |
| [lib/wiki.ts](lib/wiki.ts)           | GraphQL client for wiki.js; fetches page list then each page's content (concurrency-limited), reports per-page failures                | `fetchWikiPages()`, `WikiFetchResult`                                                |
| [lib/chunker.ts](lib/chunker.ts)     | Heading-aware markdown chunker (~500 token target, splits on `#`/`##`/`###`, falls back to paragraph splitting for oversized sections) | `chunkMarkdown()`, `Chunk`                                                           |
| [lib/ollama.ts](lib/ollama.ts)       | HTTP client for Ollama: embeddings (`/api/embeddings`, `nomic-embed-text`) and streaming completions (`/api/generate`, `mistral`)      | `createEmbedding()`, `streamCompletion()` (async generator)                          |
| [lib/prompt.ts](lib/prompt.ts)       | Builds the RAG prompt string from retrieved chunks + user query                                                                        | `buildRagPrompt()`                                                                   |
| [lib/sync-lock.ts](lib/sync-lock.ts) | In-memory mutex so only one `/api/sync` run happens at a time (single-process only, not distributed)                                   | `acquireSyncLock()`, `releaseSyncLock()`                                             |
| [lib/concurrency.ts](lib/concurrency.ts) | Concurrency-limited `Promise.all`-style mapper, used to bound parallel Ollama/wiki.js requests during sync                        | `mapWithConcurrency()`                                                               |
| [lib/store.ts](lib/store.ts)         | Zustand store + data-fetching actions for the frontend (threads, messages, SSE chat streaming, sync trigger)                           | `useChatStore`, `createThread()`, `selectThread()`, `sendMessage()`, `triggerSync()` |

### API routes (`app/api/**/route.ts`)

| Route                                                              | Method         | Responsibility                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------ | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [app/api/sync/route.ts](app/api/sync/route.ts)                     | `POST`         | Full reindex: fetch wiki pages (concurrency-limited) → chunk → embed chunks via Ollama (concurrency-limited) → atomically overwrite `chunks` sized to the real embedding dimension. Guarded by `sync-lock`. Refuses to touch the index if wiki.js returns zero pages, there's no chunkable content, or every embedding call fails. Returns `{ stats: { pagesIndexed, pagesFailed, chunksCreated, chunksFailed, durationMs } }`. `409` if a sync is already running, `502` if wiki.js unreachable or all embeddings fail, `422` if there's nothing to index. |
| [app/api/chat/route.ts](app/api/chat/route.ts)                     | `POST`         | RAG chat turn: embed query → vector search top-5 `chunks` → build prompt → stream tokens from Ollama as SSE (`data: {token}\n\n`, terminated by `data: [DONE]`) → persist user+assistant messages to `threads` table. `503` if Ollama unreachable.                |
| [app/api/threads/route.ts](app/api/threads/route.ts)               | `POST` / `GET` | `POST` creates a new thread id (uuid, no row until first message). `GET` lists all threads, grouped/derived from `threads` table rows (title = first user message, sorted by `updated_at` desc).                                                                  |
| [app/api/threads/[id]/route.ts](app/api/threads/%5Bid%5D/route.ts) | `GET`          | Returns all messages for one `thread_id`, sorted ascending by `created_at`.                                                                                                                                                                                       |
| [app/api/health/route.ts](app/api/health/route.ts)                 | `GET`          | Liveness/readiness probe: pings Ollama (`/api/tags`), wiki.js (GraphQL `{ __typename }`), and LanceDB (`ensureTables`). Used by Docker healthchecks.                                                                                                              |

### Frontend (`components/chat/**`)

| File                                                                           | Responsibility                                                                                 |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| [components/chat/app-shell.tsx](components/chat/app-shell.tsx)                 | Top-level layout; fetches thread list on mount; renders `Sidebar` + `ChatPane`.                |
| [components/chat/sidebar.tsx](components/chat/sidebar.tsx)                     | Conversation history list, new-chat action.                                                    |
| [components/chat/chat-pane.tsx](components/chat/chat-pane.tsx)                 | Active thread view: message stream + composer.                                                 |
| [components/chat/message-stream.tsx](components/chat/message-stream.tsx)       | Scrollable list of messages.                                                                   |
| [components/chat/user-message.tsx](components/chat/user-message.tsx)           | User bubble rendering.                                                                         |
| [components/chat/assistant-message.tsx](components/chat/assistant-message.tsx) | Assistant message rendering (markdown/code via `react-markdown` + `react-syntax-highlighter`). |
| [components/chat/composer.tsx](components/chat/composer.tsx)                   | Message input box, calls `sendMessage()` from the store.                                       |

### Entry points / infra

| File                                                                      | Responsibility                                                                                                                                              |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [app/layout.tsx](app/layout.tsx)                                          | Root HTML layout, fonts, global providers.                                                                                                                  |
| [app/page.tsx](app/page.tsx)                                              | Renders `AppShell` at `/`.                                                                                                                                  |
| [next.config.ts](next.config.ts)                                          | Marks `@lancedb/lancedb` as a server external package (native binary, must not be bundled).                                                                 |
| [Dockerfile](Dockerfile)                                                  | 3-stage build (deps → build → run) for the `app` container; runs as non-root `nextjs` user; healthcheck hits `/api/health`.                                 |
| [docker-compose.yml](docker-compose.yml)                                  | Defines `app`, `ollama`, `wiki` services, their env vars, volumes (`ollama-models`, `wiki-data`, `./data/lancedb`), and healthchecks/`depends_on` ordering. |
| [scripts/start.sh](scripts/start.sh) / [scripts/stop.sh](scripts/stop.sh) | `docker compose up`/`down` wrapper; waits for `ollama` health, pulls the model, waits for `app` health.                                                     |

## Runtime Topology

```mermaid
flowchart LR
    subgraph app_container["app container (Next.js)"]
        UI["React UI\n(components/chat/*)"]
        API["API routes\n(app/api/*)"]
        LDB[("LanceDB\n(embedded, ./data/lancedb)")]
        UI --> API
        API --> LDB
    end
    Ollama["ollama container\nnomic-embed-text (embeddings)\nmistral (LLM)"]
    Wiki["wiki container\nrequarks/wiki:2 (GraphQL)"]

    API -- "embeddings + generate" --> Ollama
    API -- "GraphQL (sync only)" --> Wiki
```

Three Docker Compose services (see [docker-compose.yml](docker-compose.yml)):

| Service  | Image                               | Port      | Role                                       |
| -------- | ----------------------------------- | --------- | ------------------------------------------ |
| `app`    | built from [Dockerfile](Dockerfile) | 3000      | Next.js UI + API routes + embedded LanceDB |
| `ollama` | `ollama/ollama`                     | 11434     | Embeddings (`nomic-embed-text`) + LLM inference (`mistral`) |
| `wiki`   | `requarks/wiki:2`                   | 3001→3000 | Source-of-truth content via GraphQL        |

LanceDB is **not** a separate service — it's an in-process embedded database inside `app`, persisted to a bind-mounted volume.

## Request Flows

### Sync flow (`POST /api/sync`)

1. Acquire in-process lock ([lib/sync-lock.ts](lib/sync-lock.ts)); `409` if already syncing.
2. [lib/wiki.ts](lib/wiki.ts) `fetchWikiPages()` — GraphQL list + per-page fetch against wiki.js, concurrency-limited via [lib/concurrency.ts](lib/concurrency.ts); `502` on total failure, failed individual pages are reported in `pagesFailed` rather than silently dropped. `422` if zero pages come back (refuses to wipe the existing index).
3. For each page: [lib/chunker.ts](lib/chunker.ts) `chunkMarkdown()` splits by heading (~500 tokens/chunk). `422` if there's no chunkable content.
4. [lib/ollama.ts](lib/ollama.ts) `createEmbedding()` embeds all chunks with `nomic-embed-text`, concurrency-limited; per-chunk failures are counted in `chunksFailed` and skipped rather than aborting the whole sync. `502` if every embedding call fails.
5. [lib/lancedb.ts](lib/lancedb.ts) `replaceChunksTable()` atomically replaces the `chunks` table with the embedded rows via LanceDB's `createTable(..., { mode: "overwrite" })` — a single versioned swap, sized to the real embedding dimension. In-flight reads keep seeing the prior version until the call completes.
6. Returns `{ stats: { pagesIndexed, pagesFailed, chunksCreated, chunksFailed, durationMs } }`; lock released in `finally`.

### Chat flow (`POST /api/chat`, SSE)

1. Validate `threadId` + `content`.
2. Embed the query via `createEmbedding()`; `503` if Ollama unreachable.
3. Vector search `chunks` table, top 5 by similarity.
4. [lib/prompt.ts](lib/prompt.ts) `buildRagPrompt()` builds a single prompt string from query + retrieved contexts.
5. [lib/ollama.ts](lib/ollama.ts) `streamCompletion()` streams tokens from Ollama; each token is forwarded to the client as an SSE `data:` event; stream ends with `data: [DONE]`.
6. On completion, both the user message and full assistant reply are persisted as two rows in the `threads` table.
7. Frontend: [lib/store.ts](lib/store.ts) `sendMessage()` reads the SSE stream and appends tokens to the last assistant message in Zustand state; supports `AbortController` cancellation.

## Data Model (LanceDB)

Two tables, bootstrapped by [lib/lancedb.ts](lib/lancedb.ts) `ensureTables()`:

**`chunks`** — one row per indexed content chunk (rebuilt wholesale on every sync via an atomic overwrite, see [Sync flow](#sync-flow-post-apisync))
| Column | Type | Notes |
|---|---|---|
| `id` | string | uuid |
| `text` | string | chunk content |
| `vector` | float[N] | embedding; dimension is derived from the actual Ollama model output at sync time, not hardcoded |
| `page_id` | string | wiki.js page id |
| `page_title` | string | |
| `page_path` | string | |
| `heading_path` | string | nearest heading the chunk was split from |

**`threads`** — one row per chat message (append-only)
| Column | Type | Notes |
|---|---|---|
| `id` | string | uuid |
| `thread_id` | string | groups messages into a conversation |
| `role` | string | `"user"` \| `"assistant"` |
| `content` | string | |
| `created_at` | string | ISO timestamp, used for ordering |

Threads and their titles/previews are derived on read in [app/api/threads/route.ts](app/api/threads/route.ts) — there is no separate thread metadata table.

## Config / Env Vars

All resolved by [lib/config.ts](lib/config.ts) `getConfig()`. Each has a local-dev fallback; missing values with no fallback throw at request time.

| Var                 | Default (fallback)                                        | Used by                          |
| ------------------- | --------------------------------------------------------- | -------------------------------- |
| `OLLAMA_BASE_URL`   | `http://localhost:11434` (compose: `http://ollama:11434`) | [lib/ollama.ts](lib/ollama.ts)   |
| `OLLAMA_MODEL`      | `mistral`                                                 | [lib/ollama.ts](lib/ollama.ts) — LLM inference (`/api/generate`) |
| `OLLAMA_EMBED_MODEL` | `nomic-embed-text:v1.5`                                  | [lib/ollama.ts](lib/ollama.ts) — embeddings (`/api/embeddings`) |
| `OLLAMA_GENERATE_TIMEOUT_MS` | `600000` (10 min)                                | [lib/ollama.ts](lib/ollama.ts) — idle timeout, reset on every streamed chunk (not a total-duration cap); CPU-only inference can be silent for minutes during prompt eval before the first token streams back |
| `WIKI_BASE_URL`     | `http://localhost:3001` (compose: `http://wiki:3000`)     | [lib/wiki.ts](lib/wiki.ts)       |
| `WIKI_GRAPHQL_PATH` | `/graphql`                                                | [lib/wiki.ts](lib/wiki.ts)       |
| `WIKI_API_TOKEN`    | none (optional)                                            | [lib/wiki.ts](lib/wiki.ts) — sent as a Bearer token; required because wiki.js's `pages.single`/`singleByPath` resolvers check `manage:pages`/`delete:pages`, not `read:pages`, so anonymous/Guest reads can never satisfy them regardless of page rules |
| `LANCEDB_PATH`      | `./data/lancedb`                                          | [lib/lancedb.ts](lib/lancedb.ts) |

## Frontend State

[lib/store.ts](lib/store.ts) is the single Zustand store. Key slices:

- `threads`, `activeThreadId`, `messages` — conversation data
- `isStreaming`, `abortController` — in-flight chat request control
- `syncStatus` (`idle`/`syncing`/`complete`/`error`) — drives the sync button UI
- `sendError` — surfaced when `/api/chat` fails

Data-fetching actions (`createThread`, `selectThread`, `sendMessage`, `triggerSync`) live alongside the store and call the API routes directly with `fetch`; `sendMessage` hand-parses the SSE stream (no library).

## Related Docs

- [README.md](README.md) — setup, prerequisites, local dev, Docker, troubleshooting table
- [RUNBOOK_ASSISTANT_FRONTEND.md](RUNBOOK_ASSISTANT_FRONTEND.md) — frontend design system spec (colors, typography, layout, motion)
- [docs/superpowers/specs/2026-07-13-runbook-assistant-design.md](docs/superpowers/specs/2026-07-13-runbook-assistant-design.md) — original design spec
- [docs/superpowers/plans/2026-07-13-runbook-assistant-poc.md](docs/superpowers/plans/2026-07-13-runbook-assistant-poc.md) — implementation plan
- [AGENTS.md](AGENTS.md) — Next.js version warning: this repo pins a Next.js version with breaking API changes vs. training data; consult `node_modules/next/dist/docs/` before writing Next.js-specific code
