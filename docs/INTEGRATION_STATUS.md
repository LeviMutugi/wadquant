# Integration status (v1 completion pass)

Verified and patched so **web ↔ worker ↔ shared** contracts line up. Correlation / fields explorer UI remains intentionally light; job lease, pipeline start, and BRAIN connect paths are wired end-to-end.

## Verified (no real Google / BRAIN required)

| Check | Result |
| --- | --- |
| Worker unit tests (`pytest`) | **36 passed** (includes `PIPELINE_RUN` uppercase mapping) |
| Mock standalone pipeline (`python -m wadquant_worker pipeline --batch-size 6 --no-submit`) | **OK** — generate → sim → refine with mock checks |
| `@wadquant/shared` build | **OK** |
| Prisma client `generate` | **OK** |
| `pnpm --filter @wadquant/web build` | **OK** (all job/brain/pipeline API routes present) |
| Env examples agreement | **Aligned** — root, `apps/web`, `apps/worker` share `WORKER_TOKEN`, `BRAIN_MOCK`, `DATABASE_URL` / `WADQUANT_API_URL` |
| `scripts/dev.ps1` / `dev.sh` | **Fixed** — create `apps/web/.env`, sync `WORKER_TOKEN` web→worker, mock flag on all three env files |

## Fixes applied in this pass

1. **Job type mapping** — Worker now handles web enums (`PIPELINE_RUN`, `BRAIN_AUTH`, `SUBMIT_ALPHA`, `QUOTA_SYNC`, …) as well as standalone lowercase names. Knowledge base docs are no longer a job type — `/api/knowledge` extracts text synchronously and `/api/pipeline` resolves `knowledgeDocIds` into the `PIPELINE_RUN` payload directly.
2. **Progress / complete bodies** — Worker sends `JobProgressBody` (`message`, `percent`, `pipelineRunId`, `alphaUpdates`) and `JobCompleteBody` (`{ result, message }`). Complete route also accepts flat legacy payloads.
3. **BRAIN credentials** — Worker fetches `/api/internal/brain-credentials`; posts auth outcome to `/api/internal/brain-status`.
4. **Payload normalize** — Nested web `config.settings` flattened for the generator; `reviewBeforeSubmit` / `autoSubmit` / `autonomyMode` respected.
5. **Submit jobs** — Include `brainAlphaId` in submit-queue enqueue payloads.
6. **Alphas to DB** — Worker reports alphas via `progress.alphaUpdates` (session `/api/alphas` is UI-only).
7. **Env / scripts** — Added `apps/web/.env.example`; matched default `WORKER_TOKEN`; scripts sync tokens.

## Requires real credentials / Docker

| Capability | Needs |
| --- | --- |
| Google sign-in | `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET` |
| Encrypted BRAIN vault | `CREDENTIALS_ENCRYPTION_KEY` (64 hex chars) |
| Live BRAIN sim / submit / persona | `BRAIN_MOCK=0` + linked account + biometric completion |
| BYOK LLM generation | Key in dashboard (or `OPENROUTER_API_KEY` on worker) |
| Postgres schema push | Docker Desktop running → `docker compose up -d postgres` then `pnpm db:push` |

**Note (this machine):** Docker Desktop was not running during verification. A Postgres process answered on `:5432` but rejected `wadquant/wadquant` credentials (`P1000`). Start compose Postgres (or point `DATABASE_URL` at a working DB) before full UI+lease smoke.

## Smoke-test commands (Windows PowerShell)

```powershell
cd d:\Shi\my_shi\Skepsi\Wadquant

# 1) Env (once)
Copy-Item .env.example .env -ErrorAction SilentlyContinue
Copy-Item apps\web\.env.example apps\web\.env -ErrorAction SilentlyContinue
Copy-Item apps\worker\.env.example apps\worker\.env -ErrorAction SilentlyContinue
# Set matching WORKER_TOKEN + CREDENTIALS_ENCRYPTION_KEY + AUTH_SECRET in apps/web/.env and apps/worker/.env
# For local UI without BRAIN: BRAIN_MOCK=1

# 2) Worker tests + mock pipeline
cd apps\worker
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"   # if needed
pytest -q
python -m wadquant_worker pipeline --batch-size 6 --no-submit
cd ..\..

# 3) Shared + Prisma + web build (Docker Postgres recommended)
docker compose up -d postgres
pnpm install
pnpm --filter @wadquant/shared build
pnpm db:push
pnpm --filter @wadquant/web build

# 4) Full local stack (web + worker + Postgres)
.\scripts\dev.ps1 -Mock

# 5) Lease API (with web running)
$token = ((Get-Content apps\web\.env | Where-Object { $_ -match '^WORKER_TOKEN=' }) -replace '^WORKER_TOKEN=','' -replace '"','').Trim()
Invoke-WebRequest -Headers @{ "X-Worker-Token" = $token } -Uri http://localhost:3000/api/jobs/lease -Method GET
# Empty queue → HTTP 204; wrong token → 401
```

After Google OAuth is configured: open http://localhost:3000 → sign in → Connect BRAIN (mock OK) → start a pipeline → confirm worker logs show `Leased job … type=PIPELINE_RUN` and dashboard progress updates.
