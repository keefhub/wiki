# Runbook Assistant — Design Spec

**Date:** 2026-07-13
**Status:** Draft

## Overview

A RAG-powered chat assistant for querying project knowledge stored in wiki.js. Users ask natural-language questions and get answers grounded in wiki content. Built as a Docker Compose stack with Next.js (frontend + API), Ollama (Mistral 3B for embeddings and LLM), and LanceDB (embedded vector DB). No auth — POC scope.

## Architecture

### Containers (Docker Compose)

| Unit        | Container | Role                                                  |
| ----------- | --------- | ----------------------------------------------------- |
| Next.js App | `app`     | Chat UI + API routes + LanceDB embedded (file-backed) |
| Ollama      | `ollama`  | Embedding generation + LLM inference (Mistral 3B)     |
| wiki.js     | `wiki`    | Source of truth — serves pages via GraphQL API        |

LanceDB runs in-process inside the Next.js container via its Node.js native bindings. Data files persist in a Docker volume (`./data/lancedb`).

### Data Flow: Sync

```
[User triggers sync] → POST /api/sync
  → Fetch all pages from wiki.js GraphQL
  → For each page: chunk (heading-aware, ~500 tokens)
  → For each chunk: embed via Ollama /api/embeddings
  → Store { text, vector, page_id, page_title, page_path } in LanceDB "chunks"
  → Return stats (pages indexed, chunks created, duration)
```

Sync is a full replace: drop and rebuild the `chunks` table. Idempotent.

### Data Flow: Chat

```
[User sends message] → POST /api/chat (SSE stream)
  → Embed user query via Ollama
  → Search LanceDB "chunks" for top-K (K=5) similar vectors
  → Build prompt: system message + retrieved chunks + user query
  → Stream Ollama /api/generate token-by-token via SSE
  → Save turn to LanceDB "threads" table
```

## API Routes

All under `/api/`:

| Route               | Method | Purpose                                                     |
| ------------------- | ------ | ----------------------------------------------------------- |
| `/api/sync`         | POST   | Trigger wiki re-index. Returns JSON with stats.             |
| `/api/chat`         | POST   | Send message, receive SSE stream of assistant reply.        |
| `/api/threads`      | GET    | List thread summaries (id, title, last message, timestamp). |
| `/api/threads/[id]` | GET    | Full message history for a thread.                          |
| `/api/threads`      | POST   | Create a new thread.                                        |
| `/api/health`       | GET    | Health check (LanceDB + Ollama + wiki.js reachability).     |

## LanceDB Schema

### Table: `chunks`

| Column       | Type      | Description                   |
| ------------ | --------- | ----------------------------- |
| `id`         | auto      | Row ID                        |
| `text`       | string    | Chunk content                 |
| `vector`     | float32[] | Embedding from Mistral 3B     |
| `page_id`    | string    | wiki.js page UUID             |
| `page_title` | string    | Human-readable page title     |
| `page_path`  | string    | wiki.js path for linking back |

### Table: `threads`

| Column       | Type      | Description                  |
| ------------ | --------- | ---------------------------- |
| `id`         | auto      | Row ID                       |
| `thread_id`  | string    | UUID grouping turns together |
| `role`       | string    | "user" or "assistant"        |
| `content`    | string    | Message text                 |
| `created_at` | timestamp | When the turn was created    |

## Chunking Strategy

1. Split on `##` and `###` headings (heading-aware — never split mid-section)
2. Target ~500 tokens per chunk
3. If a section exceeds 500 tokens, split on paragraph boundaries
4. Each chunk carries metadata: page title, page path, heading breadcrumb

## Prompt Template

```
System: You are a knowledgeable runbook assistant. Answer questions using
only the provided context. If the context doesn't contain relevant
information, say so. Cite the page title and section when referencing
specific procedures.

Context:
{chunk_1} (from "Page > Section")
{chunk_2} (from "Page > Section")
...

User: {query}
```

## Streaming

Server-Sent Events (SSE) from `/api/chat`:

- `data: {"token":"..."}\n\n` for each token
- `data: [DONE]\n\n` at completion
- Frontend accumulates tokens into the visible assistant message
- Stop button aborts the fetch (client-side)

## Frontend Integration

The UI follows the spec in `RUNBOOK_ASSISTANT_FRONTEND.md`. Key wiring:

### Component Tree

```
AppShell
├── Sidebar
│   ├── NewChatButton        → POST /api/threads
│   ├── ThreadList            → GET /api/threads
│   └── SyncButton            → POST /api/sync
└── ChatPane
    ├── TopBar
    ├── MessageStream
    │   ├── UserMessage
    │   └── AssistantMessage  (streaming via SSE)
    └── Composer              → POST /api/chat (SSE)
```

### Client State

```ts
type ChatState = {
  threads: Thread[];
  activeThreadId: string | null;
  messages: Message[];
  isStreaming: boolean;
  syncStatus: "idle" | "syncing" | "error";
};
```

### Sync Button States

- **Idle:** subtle icon
- **Syncing:** spinner + "Indexing N pages…"
- **Error:** red indicator + retry prompt
- **Complete:** brief green checkmark, then back to idle

## Error Handling

| Scenario                        | Behavior                                                              |
| ------------------------------- | --------------------------------------------------------------------- |
| Ollama unreachable              | 503. Frontend shows "Assistant is unavailable" banner.                |
| wiki.js unreachable during sync | 502 with detail. Sync button shows error.                             |
| Empty wiki (no pages)           | Sync completes with 0 indexed. Chat: "No knowledge base indexed yet." |
| Query matches nothing           | Low-similarity results. Assistant says it lacks info.                 |
| Concurrent syncs                | 409 Conflict: "Sync already in progress."                             |
| Model not pulled                | Clear error: "Run `ollama pull mistral:3b`."                          |
| LanceDB file corruption         | Suggest re-sync as recovery. `chunks` is always replaceable.          |

## Docker Compose Health Checks

| Container | Check                                                  |
| --------- | ------------------------------------------------------ |
| `app`     | `curl /api/health` (checks LanceDB + Ollama + wiki.js) |
| `ollama`  | `ollama list`                                          |
| `wiki`    | GraphQL health endpoint                                |

## File Structure (Next.js App)

```
app/
  layout.tsx              (existing, update metadata)
  page.tsx                (AppShell — main chat UI)
  globals.css             (update with warm-neutral tokens from frontend spec)
  api/
    sync/route.ts         (POST — sync wiki → LanceDB)
    chat/route.ts         (POST — SSE RAG chat)
    threads/route.ts      (GET list, POST create)
    threads/[id]/route.ts (GET history)
    health/route.ts       (GET health check)
lib/
  lancedb.ts              (LanceDB connection + table helpers)
  ollama.ts               (Ollama HTTP client: embed, generate)
  wiki.ts                 (wiki.js GraphQL client: fetch pages)
  chunker.ts              (Markdown chunking logic)
  prompt.ts               (RAG prompt builder)
components/
  chat/
    app-shell.tsx
    sidebar.tsx
    chat-pane.tsx
    composer.tsx
    message-stream.tsx
    user-message.tsx
    assistant-message.tsx
docker-compose.yml
Dockerfile
```

## Out of Scope (POC)

- Authentication / multi-user
- Incremental sync (full replace only)
- Conversation history persistence across container rebuilds (LanceDB volume handles this indirectly)
- Model selection UI (hardcoded to Mistral 3B)
- wiki.js write-back (read-only integration)
