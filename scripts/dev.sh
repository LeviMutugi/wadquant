#!/usr/bin/env bash
# Start Postgres (Docker), Next.js web, and Python worker for local Wadquant development.
# Usage:
#   ./scripts/dev.sh
#   ./scripts/dev.sh --mock
#   ./scripts/dev.sh --skip-worker
#   ./scripts/dev.sh --no-docker

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SKIP_WORKER=0
SKIP_WEB=0
MOCK=0
NO_DOCKER=0

for arg in "$@"; do
  case "$arg" in
    --skip-worker) SKIP_WORKER=1 ;;
    --skip-web) SKIP_WEB=1 ;;
    --mock) MOCK=1 ;;
    --no-docker) NO_DOCKER=1 ;;
    -h|--help)
      echo "Usage: $0 [--mock] [--skip-worker] [--skip-web] [--no-docker]"
      exit 0
      ;;
  esac
done

step() { printf '\n==> %s\n' "$*"; }

step "Wadquant local stack (root: $ROOT)"

if [[ ! -f "$ROOT/.env" && -f "$ROOT/.env.example" ]]; then
  cp "$ROOT/.env.example" "$ROOT/.env"
  echo "Created .env from .env.example — edit secrets before Google/BRAIN use."
fi
if [[ ! -f "$ROOT/apps/web/.env" ]]; then
  if [[ -f "$ROOT/apps/web/.env.example" ]]; then
    cp "$ROOT/apps/web/.env.example" "$ROOT/apps/web/.env"
    echo "Created apps/web/.env from example."
  elif [[ -f "$ROOT/.env" ]]; then
    cp "$ROOT/.env" "$ROOT/apps/web/.env"
    echo "Created apps/web/.env from root .env."
  fi
fi
if [[ ! -f "$ROOT/apps/worker/.env" && -f "$ROOT/apps/worker/.env.example" ]]; then
  cp "$ROOT/apps/worker/.env.example" "$ROOT/apps/worker/.env"
  echo "Created apps/worker/.env from example."
fi

# Sync WORKER_TOKEN from web/root → worker
web_token=""
if [[ -f "$ROOT/apps/web/.env" ]]; then
  web_token=$(grep '^WORKER_TOKEN=' "$ROOT/apps/web/.env" | head -1 | cut -d= -f2- | tr -d '"' | tr -d "'")
fi
if [[ -z "$web_token" && -f "$ROOT/.env" ]]; then
  web_token=$(grep '^WORKER_TOKEN=' "$ROOT/.env" | head -1 | cut -d= -f2- | tr -d '"' | tr -d "'")
fi
if [[ -n "$web_token" && -f "$ROOT/apps/worker/.env" ]]; then
  if grep -q '^WORKER_TOKEN=' "$ROOT/apps/worker/.env"; then
    sed -i.bak "s/^WORKER_TOKEN=.*/WORKER_TOKEN=$web_token/" "$ROOT/apps/worker/.env" && rm -f "$ROOT/apps/worker/.env.bak"
  else
    printf '\nWORKER_TOKEN=%s\n' "$web_token" >> "$ROOT/apps/worker/.env"
  fi
fi

if [[ "$MOCK" -eq 1 ]]; then
  step "Ensuring BRAIN_MOCK=1 in env files"
  for f in "$ROOT/.env" "$ROOT/apps/web/.env" "$ROOT/apps/worker/.env"; do
    if [[ -f "$f" ]]; then
      if grep -q '^BRAIN_MOCK=' "$f"; then
        sed -i.bak 's/^BRAIN_MOCK=.*/BRAIN_MOCK=1/' "$f" && rm -f "$f.bak"
      else
        printf '\nBRAIN_MOCK=1\n' >> "$f"
      fi
    fi
  done
fi

if [[ "$NO_DOCKER" -eq 0 ]]; then
  step "Starting Postgres via Docker Compose"
  docker compose up -d postgres
  echo "Waiting for Postgres..."
  for i in $(seq 1 30); do
    if docker compose exec -T postgres pg_isready -U wadquant -d wadquant >/dev/null 2>&1; then
      echo "Postgres is ready on localhost:5432"
      break
    fi
    sleep 1
  done
fi

if command -v pnpm >/dev/null 2>&1; then
  step "Prisma db:push (best-effort)"
  pnpm db:push || echo "db:push skipped/failed — run manually when Prisma schema exists."
fi

PIDS=()
cleanup() {
  step "Stopping children: ${PIDS[*]:-}"
  for pid in "${PIDS[@]:-}"; do
    kill "$pid" 2>/dev/null || true
  done
}
trap cleanup EXIT INT TERM

if [[ "$SKIP_WEB" -eq 0 ]]; then
  step "Starting Next.js (pnpm dev)"
  (cd "$ROOT" && pnpm dev) &
  PIDS+=($!)
fi

if [[ "$SKIP_WORKER" -eq 0 ]]; then
  step "Starting Python worker"
  PY="$ROOT/apps/worker/.venv/bin/python"
  if [[ ! -x "$PY" ]]; then
    PY="${PYTHON:-python3}"
  fi
  (cd "$ROOT/apps/worker" && "$PY" -m wadquant_worker run) &
  PIDS+=($!)
fi

echo
echo "Web:    http://localhost:3000"
echo "Worker: leasing jobs from WADQUANT_API_URL (see apps/worker/.env)"
echo "Press Ctrl+C to stop."
echo

wait
