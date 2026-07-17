# Local setup & testing

Run Wadquant end-to-end on your machine: Postgres, Next.js web, Python worker. Commands are given for **Windows PowerShell** and **bash**.

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 20+ | [nodejs.org](https://nodejs.org/) |
| pnpm | 9+ | `npm install -g pnpm@9` |
| Python | 3.11+ | [python.org](https://www.python.org/) — ensure `pip` on PATH |
| Docker Desktop | recent | For Postgres (and optional Redis) |
| Git | any | Clone / pull |

Verify:

```powershell
node -v
pnpm -v
python --version
docker --version
```

```bash
node -v
pnpm -v
python3 --version
docker --version
```

---

## 1. Clone and install

```powershell
cd d:\Shi\my_shi\Skepsi\Wadquant
pnpm install
```

```bash
cd /path/to/Wadquant
pnpm install
```

### Python worker

```powershell
cd apps\worker
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
# or: pip install -r requirements.txt
cd ..\..
```

```bash
cd apps/worker
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
# or: pip install -r requirements.txt
cd ../..
```

---

## 2. Environment files

```powershell
Copy-Item .env.example .env
Copy-Item apps\web\.env.example apps\web\.env
Copy-Item apps\worker\.env.example apps\worker\.env
# WORKER_TOKEN must match across apps/web/.env and apps/worker/.env
```

```bash
cp .env.example .env
cp apps/web/.env.example apps/web/.env
cp apps/worker/.env.example apps/worker/.env
# WORKER_TOKEN must match across apps/web/.env and apps/worker/.env
```

Generate secrets (see [CREDENTIALS.md](CREDENTIALS.md)), then set at minimum:

**Root `.env` / `apps/web/.env`** (Next.js loads `apps/web/.env`)

```
DATABASE_URL="postgresql://wadquant:wadquant@localhost:5432/wadquant?schema=public"
AUTH_SECRET="<generated>"
AUTH_URL="http://localhost:3000"
GOOGLE_CLIENT_ID="<from Google Cloud>"
GOOGLE_CLIENT_SECRET="<from Google Cloud>"
CREDENTIALS_ENCRYPTION_KEY="<64 hex chars>"
WORKER_TOKEN="<same long random string>"
BRAIN_MOCK=1
```

**`apps/worker/.env`**

```
WADQUANT_API_URL=http://localhost:3000
WORKER_TOKEN=<same as root>
BRAIN_MOCK=1
WORKER_STANDALONE=0
```

For Google OAuth local redirect, register:

`http://localhost:3000/api/auth/callback/google`

---

## 3. Start Postgres

```powershell
docker compose up -d postgres
docker compose ps
```

```bash
docker compose up -d postgres
docker compose ps
```

Optional Redis (not required for v1 Postgres job queue):

```powershell
docker compose up -d redis
```

Health: Postgres listens on `localhost:5432` with user/password/db `wadquant`.

---

## 4. Database schema

Once Prisma is available under `apps/web`:

```powershell
pnpm db:push
# optional demo data
pnpm db:seed
# optional GUI
pnpm db:studio
```

```bash
pnpm db:push
pnpm db:seed
pnpm db:studio
```

If `db:push` fails, confirm `DATABASE_URL`, Docker is up, and `apps/web/prisma/schema.prisma` exists (sibling web agent).

---

## 5. Run everything together

### Recommended: helper scripts

**PowerShell**

```powershell
.\scripts\dev.ps1
```

**bash**

```bash
chmod +x scripts/dev.sh
./scripts/dev.sh
```

**Make** (Git Bash / WSL / macOS / Linux)

```bash
make dev
```

These start Docker Postgres (if needed), the Next.js app, and the Python worker.

### Manual (three terminals)

**Terminal A — Postgres** (if not already up)

```powershell
docker compose up -d postgres
```

**Terminal B — Web**

```powershell
pnpm dev
```

**Terminal C — Worker**

```powershell
cd apps\worker
.\.venv\Scripts\Activate.ps1
python -m wadquant_worker run
# equivalent default: python -m wadquant_worker
```

```bash
cd apps/worker
source .venv/bin/activate
python -m wadquant_worker run
```

Open **http://localhost:3000**. Dashboard routes live under `/dashboard/*` after Google sign-in.

Stop scripts with `Ctrl+C`. Stop containers:

```powershell
docker compose down
```

---

## 6. Test every part

### A. Infrastructure

```powershell
docker compose ps
# Expect postgres healthy
Test-NetConnection localhost -Port 5432
```

```bash
docker compose ps
nc -zv localhost 5432   # or: pg_isready -h localhost -U wadquant
```

### B. Shared package

```powershell
pnpm --filter @wadquant/shared build
```

```bash
pnpm --filter @wadquant/shared build
```

### C. Web app (unit / lint / build)

```powershell
pnpm lint
pnpm --filter @wadquant/web build
# or if package name is still "web":
pnpm --filter web build
```

Smoke UI:

1. Open http://localhost:3000 → Google sign-in
2. Land on `/dashboard`
3. Walk pages: `/dashboard/brain`, `/dashboard/llm`, `/dashboard/pipeline`, `/dashboard/alphas`, `/dashboard/quota`
4. Confirm no server 500s; Settings shows seat cap / `BRAIN_MOCK` flag via `/api/settings`

### D. Auth + allowlist

1. Register Google OAuth (CREDENTIALS.md).
2. Sign in with an allowlisted email → success.
3. Sign in with a non-allowlisted email → rejected (when allowlist is configured).

### E. BRAIN connect + persona (real account)

Set `BRAIN_MOCK=0` on web and worker, restart.

1. UI → Connect BRAIN → email/password.
2. If persona required → open inquiry URL → complete biometrics → **I’ve completed biometrics**.
3. UI status shows connected / session valid.
4. Worker logs show successful auth (no 401 loop).

### F. Mock pipeline (no WorldQuant)

Keep `BRAIN_MOCK=1`.

1. Add a BYOK key **or** skip LLM and use template/inject-only.
2. Start a pipeline run (auto-submit ON or review mode).
3. Confirm jobs appear: worker leases via `GET /api/jobs/lease`.
4. Alphas table fills with fake `is.checks` PASS/FAIL (never hand-edited).
5. Quota gauge updates from mock rate-limit headers / snapshots.
6. Pause / resume / kill from UI; worker respects pause.

### G. Worker unit tests

```powershell
cd apps\worker
.\.venv\Scripts\Activate.ps1
pytest -q
pytest --cov=wadquant_brain --cov=wadquant_worker -q
```

```bash
cd apps/worker
source .venv/bin/activate
pytest -q
pytest --cov=wadquant_brain --cov=wadquant_worker -q
```

Module-level suites: `tests/test_hash_cache.py`, `test_fingerprint.py`, `test_rate_limit.py`, `test_scoring.py`, `test_mock_pipeline.py`. Full guide: [`apps/worker/TESTING.md`](../apps/worker/TESTING.md).

### H. Worker standalone (no Next.js)

```powershell
cd apps\worker
# apps/worker/.env → WORKER_STANDALONE=1, BRAIN_MOCK=1
python -m wadquant_worker pipeline --batch-size 6 --no-submit
python -m wadquant_worker enqueue pipeline_run --payload "{\"batch_size\":5,\"refine\":true,\"submit\":false}"
python -m wadquant_worker run --once --standalone
python -m wadquant_worker jobs
python -m wadquant_worker auth
python -m wadquant_worker simulate "rank(close)" "force_pass_alpha"
```

```bash
cd apps/worker
# same .env flags
python -m wadquant_worker pipeline --batch-size 6 --no-submit
python -m wadquant_worker enqueue pipeline_run --payload '{"batch_size":5,"refine":true,"submit":false}'
python -m wadquant_worker run --once --standalone
python -m wadquant_worker jobs
```

Uses SQLite at `WORKER_DB_PATH` (default `./data/worker.db`). Mock cues: `force_pass` / `force_fail` / `syntax_error` in expressions; email `*+persona@test.local` triggers persona in mock auth.

### I. Job lease API (integration)

With web + worker running and `WORKER_TOKEN` matched:

```powershell
$token = (Get-Content .env | Where-Object { $_ -match '^WORKER_TOKEN=' }) -replace '^WORKER_TOKEN=','' -replace '"',''
Invoke-RestMethod -Headers @{ "X-Worker-Token" = $token.Trim() } -Uri http://localhost:3000/api/jobs/lease
```

```bash
TOKEN=$(grep '^WORKER_TOKEN=' .env | cut -d= -f2- | tr -d '"')
curl -s -H "X-Worker-Token: $TOKEN" http://localhost:3000/api/jobs/lease
```

- Empty queue → `204` or JSON with null/empty job.
- Wrong token → `401`.

### J. Real multi-sim (careful — spends quota)

1. `BRAIN_MOCK=0`, linked BRAIN account, persona complete.
2. Inject a trivial expression **or** run a tiny batch (`maxSimulations` low).
3. Confirm child sims appear on BRAIN platform and in Wadquant alphas with live `is.checks`.
4. Confirm remaining quota never goes below floor (`BRAIN_RATE_LIMIT_FLOOR=1`).

### K. Submit path

1. Use review-before-submit ON first.
2. Force an alpha that passed checks into the submit queue → approve.
3. Optionally toggle auto-submit for unattended runs.
4. Confirm `POST /alphas/{id}/submit` progress in UI / worker logs.

### L. KB upload

1. Upload a small `.txt` / `.md` / `.pdf` on the Fields / KB page — extraction runs inline, no job queue involved; the doc should flip to `READY` in the response.
2. On the Pipeline page, open **AI & Model Config** → enable LLM → toggle **Use knowledge base** and confirm the doc appears and is selectable.
3. Start a run and check worker logs / prompt playground: the doc's text should be appended to the LLM user prompt (or substituted at `{knowledge}` if the template defines it).

### M. BYOK LLM

1. Add OpenRouter (or Gemini / NVIDIA) key in UI.
2. Enable LLM in pipeline generation methods.
3. Confirm proposals appear; metrics still only from BRAIN after sim.

---

## 7. Useful pnpm scripts (root)

| Script | Action |
| --- | --- |
| `pnpm dev` | Web only (`next dev`) |
| `pnpm build` | Build shared + web |
| `pnpm db:push` | Prisma schema push |
| `pnpm db:studio` | Prisma Studio |
| `pnpm db:seed` | Seed demo data |
| `pnpm lint` | ESLint web |

Exact filter package names may be `@wadquant/web` or `web` depending on `apps/web/package.json` — check with `pnpm -r list --depth -1`.

---

## 8. Troubleshooting

| Symptom | Likely fix |
| --- | --- |
| `ECONNREFUSED 5432` | `docker compose up -d postgres` |
| Prisma P1001 | Wrong `DATABASE_URL` or DB not healthy |
| Google `redirect_uri_mismatch` | Add exact callback URI in Google Cloud |
| Worker “invalid WORKER_TOKEN” | Mismatch between root `.env` and `apps/worker/.env` |
| Worker idle forever | No jobs — start a pipeline in UI; or `WORKER_STANDALONE=1` |
| Persona loop | Complete biometric URL in browser; click complete in UI; re-auth job |
| Rate limit / 429 | Worker should sleep until reset; check floor env |
| Vercel deploy works but no overnight runs | Worker not hosted always-on — see [HOSTING.md](HOSTING.md) |
| `pnpm --filter @wadquant/web` not found | Confirm `apps/web/package.json` name is `@wadquant/web`; run `pnpm install` |
| Python module not found | Activate venv; `pip install -e .` from `apps/worker` |
| Sign-in rejected | Email missing from `ALLOWED_EMAILS` (or clear it for local unrestricted) |
| Lease always 204 | Start a pipeline in UI so a `PIPELINE_RUN` job is enqueued |
| Docker “port already in use” | Stop local Postgres on 5432 or change compose ports |

---

## 9. Mock vs real matrix

| Goal | `BRAIN_MOCK` | Google OAuth | BRAIN creds | LLM key |
| --- | --- | --- | --- | --- |
| UI layout only | 1 | Optional | No | No |
| Jobs + mock pipeline | 1 | Yes | No | Optional |
| Real sim / submit | 0 | Yes | Yes + persona | Optional |
| Overnight autonomy | 0 | Yes | Yes | Recommended |

Next: [HOSTING.md](HOSTING.md) to share a link with two friends.
