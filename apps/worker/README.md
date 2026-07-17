# Wadquant Worker

Always-on Python pipeline worker for WorldQuant BRAIN: authenticate, hybrid-generate alphas, multi-simulate (2–10), score from BRAIN `is.checks` only, dynamically refine, enforce correlation gates + monotone KB, and auto-submit (unless review mode).

## Requirements

- Python 3.11+
- Network access to BRAIN (or `BRAIN_MOCK=1`)

## Install

```bash
cd apps/worker
python -m venv .venv

# Windows
.venv\Scripts\activate

# macOS / Linux
source .venv/bin/activate

pip install -r requirements.txt
pip install -e .
cp .env.example .env
```

## Environment

See [`.env.example`](.env.example). Important vars:

| Variable | Default | Purpose |
|---|---|---|
| `WADQUANT_API_URL` | `http://localhost:3000` | Next.js control plane |
| `WORKER_TOKEN` | — | Sent as `X-Worker-Token` |
| `WORKER_STANDALONE` | `0` | `1` = local SQLite queue (no Next.js) |
| `BRAIN_EMAIL` / `BRAIN_PASSWORD` | — | BRAIN credentials |
| `BRAIN_MOCK` | `0` | Fake simulations for offline testing |
| `BRAIN_RATE_LIMIT_FLOOR` | `1` | Stop sims when remaining ≤ floor |
| `CORR_THRESHOLD` | `0.7` | Self/prod corr gate before submit |
| `OPENROUTER_API_KEY` | — | LLM propose (OpenAI-compatible); required for LLM/Hybrid mode |
| `DEFAULT_GENERATION_MODE` | `HYBRID` | `COMBINATORIAL` \| `LLM` \| `HYBRID` when a run doesn't say explicitly |
| `LLM_FAILURE_POLICY` | `pause` | `pause` \| `fail` \| `fallback_combinatorial` if LLM-only mode fails every call |
| `LLM_MAX_RETRIES` | `3` | Retry attempts (exponential backoff) per LLM call before it's a failure |
| `REVIEW_MODE` | `0` | Never auto-submit; queue for review |

## Run

### Control-plane mode (polls Next.js)

```bash
# .env: WORKER_STANDALONE=0, WADQUANT_API_URL, WORKER_TOKEN, BRAIN_*
python -m wadquant_worker run
```

The worker leases jobs via `GET /api/jobs/lease` and reports:

- `POST /api/jobs/:id/progress`
- `POST /api/jobs/:id/complete`
- `POST /api/jobs/:id/fail`

### Standalone mode (no Next.js)

```bash
# .env: WORKER_STANDALONE=1, BRAIN_MOCK=1 (recommended for first run)
python -m wadquant_worker enqueue pipeline_run --payload "{\"batch_size\": 10, \"refine\": true}"
python -m wadquant_worker run --once
```

Or run a pipeline immediately:

```bash
python -m wadquant_worker pipeline --batch-size 8 --no-submit
```

### Useful CLI commands

```bash
python -m wadquant_worker auth
python -m wadquant_worker auth --resume-persona   # after completing biometrics URL
python -m wadquant_worker simulate "rank(close)" "ts_zscore(volume, 20)"
python -m wadquant_worker jobs
python -m wadquant_worker enqueue simulate_batch --payload "{\"expressions\":[\"rank(close)\"]}"
python -m wadquant_worker enqueue kb_ingest --payload "{\"losers\":[{\"config_hash\":\"abc\"}]}"
python -m wadquant_worker enqueue submit --payload "{\"alpha_ids\":[\"alphaIdHere\"]}"
```

## Job types

| Type | Behavior |
|---|---|
| `pipeline_run` | Full loop: generate → dedupe → multi-sim → score → refine → corr → submit |
| `simulate_batch` | Simulate a provided list of expressions |
| `refine` | Pipeline focused on refine path |
| `submit` | Platform corr + check + submit for given alpha IDs |
| `kb_ingest` | Mark loser hashes/fingerprints (monotone KB) |

Payload knobs (common): `batch_size`, `multi_sim_size` (2–10), `refine`, `submit`, `autonomy` (`auto`|`review`), `region`, `universe`, `fields`, `windows`, BYOK `openrouter_api_key` / `llm_api_key` / `llm_base_url` / `llm_model`.

## Architecture

```
wadquant_brain/          # BRAIN HTTP client, mock, hash cache, fingerprint, rate pacer
wadquant_worker/
  pipeline/              # generator, scoring, refine, correlation, KB, LLM, engine
  api_client.py          # Next.js lease/progress/complete
  standalone.py          # SQLite fallback queue
  worker.py              # always-on loop
  cli.py                 # python -m wadquant_worker
```

### Pipeline flow

1. Generate, per selected mode (`config.generationMethods`: `["TEMPLATE"]` / `["LLM"]` / `["TEMPLATE","LLM"]`):
   - **Combinatorial**: template grid + deterministic mutations + random fill. No LLM calls.
   - **LLM**: every candidate comes from the LLM (optionally multi-strand composites). No template/random fallback —
     if every LLM call fails this run, `LLM_FAILURE_POLICY` decides what happens (pause / fail / fallback).
   - **Hybrid**: an explicit fraction of the batch is reserved for the LLM and that call always happens first,
     before the template grid gets a chance to fill the quota, so the LLM is never silently starved out.
   - If no `generationMethods` is specified at all (legacy payloads), behaves like Hybrid but never fails if no
     LLM is configured — it just runs combinatorial-only, same as before this mode system existed.
2. Dedupe via SHA-256 config hash + AST fingerprint; skip monotone losers
3. Multi-sim compatible batches (2–10 REGULAR alphas)
4. Score with BRAIN `is.checks` only (PASS/FAIL authoritative)
5. Dynamic refine by distance-to-pass × fixability; soft-slope abandon; separate syntax vs metric budgets
6. Correlation: local hash/fingerprint/structure + optional PnL Pearson + platform self/prod corr
7. Auto-submit unless review mode
8. On quota exhaust (`remaining ≤ floor`): pause sims, keep local gen/ranking; sleep until reset

## Persona (biometrics)

If BRAIN returns `401` + `WWW-Authenticate: persona`, `start_session()` returns a `persona_url`. Complete it in a browser, then:

```bash
python -m wadquant_worker auth --resume-persona
```

## Tests

```bash
pytest -q
```

See [TESTING.md](TESTING.md) for module-by-module local testing.
