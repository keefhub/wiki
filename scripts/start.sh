#!/usr/bin/env bash
# Brings up the full Runbook Assistant stack (app + ollama + wiki) via Docker Compose,
# waits for Ollama to be healthy, and pulls the required models.
set -euo pipefail

cd "$(dirname "$0")/.."

MODEL="${OLLAMA_MODEL:-mistral}"
EMBED_MODEL="${OLLAMA_EMBED_MODEL:-nomic-embed-text:v1.5}"

# Fall back to Docker Desktop's Windows binaries if `docker` isn't on PATH
# (happens in WSL when Docker Desktop's WSL integration is disabled for
# this distro). Enabling integration in Docker Desktop > Settings >
# Resources > WSL Integration is the preferred long-term fix.
DOCKER_DESKTOP_BIN="/mnt/c/Program Files/Docker/Docker/resources/bin"
if ! command -v docker &>/dev/null && [[ -d "$DOCKER_DESKTOP_BIN" ]]; then
  export PATH="$PATH:$DOCKER_DESKTOP_BIN"
fi

if ! command -v docker &>/dev/null; then
  echo "Error: docker is not installed or not on PATH." >&2
  exit 1
fi

if ! docker compose version &>/dev/null; then
  echo "Error: 'docker compose' plugin is not available." >&2
  exit 1
fi

echo "==> Building and starting containers (app, ollama, wiki)..."
docker compose up --build -d

echo "==> Waiting for ollama to become healthy..."
for _ in $(seq 1 60); do
  status="$(docker compose ps --format '{{.Health}}' ollama 2>/dev/null || true)"
  if [[ "$status" == "healthy" ]]; then
    break
  fi
  sleep 2
done

if [[ "${status:-}" != "healthy" ]]; then
  echo "Warning: ollama did not report healthy in time; attempting model pulls anyway." >&2
fi

echo "==> Pulling embedding model '$EMBED_MODEL' (skips if already present)..."
docker compose exec -T ollama ollama pull "$EMBED_MODEL"

echo "==> Pulling inference model '$MODEL' (skips if already present)..."
docker compose exec -T ollama ollama pull "$MODEL"

echo "==> Waiting for app to become healthy..."
for _ in $(seq 1 60); do
  status="$(docker compose ps --format '{{.Health}}' app 2>/dev/null || true)"
  if [[ "$status" == "healthy" ]]; then
    break
  fi
  sleep 2
done

echo "==> Stack is up."
echo "    App:   http://localhost:3000"
echo "    Wiki:  http://localhost:3001"
echo "    Ollama: http://localhost:11434"
echo ""
echo "Next step: sync the knowledge base with:"
echo "    curl -X POST http://localhost:3000/api/sync"
