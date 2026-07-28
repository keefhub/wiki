# Runbook Assistant

A RAG-powered chat assistant for querying project knowledge stored in wiki.js. Users ask natural-language questions and get answers grounded in wiki content, powered by Ollama — `nomic-embed-text` for embeddings and `mistral` for LLM inference.

> For a detailed system architecture reference (file-by-file index, request flows, data model), see [ARCHITECTURE.md](ARCHITECTURE.md).

## Architecture

The stack runs as three Docker containers:

| Container | Image             | Role                                           |
| --------- | ----------------- | ---------------------------------------------- |
| `app`     | Next.js + LanceDB | Chat UI, API routes, embedded vector database  |
| `ollama`  | ollama/ollama     | Embeddings (`nomic-embed-text`) + LLM inference (`mistral`) |
| `wiki`    | requarks/wiki:2   | Source of truth — serves pages via GraphQL API |

LanceDB runs in-process inside the `app` container. Data files persist at `./data/lancedb` via a mounted volume.

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/install/)
- Node.js 20+ (for local development only)
- At least 4 GB of RAM available for the Ollama container

## Local Development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a `.env.local` file from the example:

   ```bash
   cp .env.example .env.local
   ```

   Adjust variables as needed. By default, the app expects Ollama on `http://localhost:11434` and wiki.js on `http://localhost:3001`.

3. Start the development server:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) to view the app.

## Docker

Start the full stack with Docker Compose:

```bash
docker compose up --build -d
```

This builds the `app` container and starts all three services. The first run will pull the Ollama and wiki.js images.

Once started, pull both models inside the Ollama container — the embedding model and the inference model:

```bash
docker compose exec ollama ollama pull nomic-embed-text
docker compose exec ollama ollama pull mistral
```

To stop:

```bash
docker compose down
```

To stop and remove volumes (clears Ollama models and wiki data):

```bash
docker compose down -v
```

## Syncing the Knowledge Base

After editing pages in wiki.js, trigger a re-index by sending a `POST` request to the sync endpoint:

```bash
curl -X POST http://localhost:3000/api/sync
```

The sync:

1. Fetches all pages from wiki.js via GraphQL
2. Chunks each page (heading-aware, ~500 tokens)
3. Embeds each chunk via Ollama (`nomic-embed-text`)
4. Rebuilds the LanceDB `chunks` table (full replace — idempotent)

Returns JSON with stats: pages indexed, chunks created, and duration.

> **Note:** Sync is manual only. There is no auto-sync or webhook integration in this POC.

## Troubleshooting

| Status | Scenario                        | Behavior / Fix                                                        |
| ------ | ------------------------------- | --------------------------------------------------------------------- |
| 503    | Ollama unreachable              | Frontend shows "Assistant is unavailable" banner.                     |
| 502    | wiki.js unreachable during sync | Sync button shows error.                                              |
| —      | Empty wiki (no pages)           | Sync completes with 0 indexed. Chat: "No knowledge base indexed yet." |
| —      | Query matches nothing           | Low-similarity results. Assistant says it lacks info.                 |
| 409    | Concurrent syncs                | "Sync already in progress."                                           |
| —      | Model not pulled                | Clear error: run `ollama pull nomic-embed-text` (embeddings) and `ollama pull mistral` (inference). |
| —      | LanceDB file corruption         | Suggest re-sync as recovery. `chunks` is always replaceable.          |
