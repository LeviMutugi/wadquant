# Architecture

Short system map for operators. Matches the Wadquant product plan: multi-tenant Next.js control plane + always-on Python worker + WorldQuant BRAIN API.

## High-level diagram

```mermaid
flowchart TB
  subgraph ui [Next.js UI]
    authUI[Google_Auth]
    brainLink[BRAIN_Connect_Persona]
    pipelineUI[Pipeline_Controls]
    lineage[Lineage_and_Checks]
  end

  subgraph api [Next.js API + Prisma]
    tenants[Tenants_Seats_Caps]
    vaultAPI[Credential_Vault]
    jobsAPI[Job_Orchestration]
    kbAPI[KB_Upload_API]
  end

  subgraph worker [Python Worker]
    brainClient[BRAIN_Client]
    gen[Hybrid_Generator]
    sim[MultiSim_Quota_Pacer]
    refine[Dynamic_Refine_Prioritizer]
    submitter[Submit_Gate]
    learner[Monotone_KB_Updater]
  end

  subgraph data [Data]
    pg[(Postgres)]
    vec[(pgvector_KB)]
  end

  ui --> api
  api --> pg
  worker -->|X-Worker-Token lease/progress| api
  worker --> brainClient
  brainClient --> WQ[WorldQuant_BRAIN_API]
  gen --> sim --> refine --> submitter
  refine --> gen
  learner --> vec
  sim --> pg
```

## Dual auth

```mermaid
flowchart LR
  user[Researcher] --> google[Google_OAuth_Wadquant]
  google --> tenant[Tenant_Seat]
  tenant --> vault[Encrypted_BRAIN_Vault]
  vault --> brainAuth[POST_/authentication]
  brainAuth --> persona[Browser_Persona_Challenge]
  persona --> jwt[JWT_Cookie_Session]
  jwt --> workers[Python_Pipeline_Worker]
```

| Layer | Mechanism | Purpose |
| --- | --- | --- |
| App | Auth.js + Google OAuth | Seat / allowlist access to Wadquant |
| BRAIN | Email + password → JWT cookie | Talk to `api.worldquantbrain.com` |
| Persona | Browser biometric inquiry | Required for consultants; UI handoff |
| Worker | `X-Worker-Token` header | Internal job lease API only |

## Process boundaries

| Process | Runtime | Hosting | Responsibility |
| --- | --- | --- | --- |
| `apps/web` | Node / Next.js | Vercel (or any Node host) | UI, Auth.js, Prisma, encrypted vault, Postgres job queue API |
| `apps/worker` | Python 3.11+ | Always-on VM/container | BRAIN client, generate/sim/refine/submit, KB monotone updates |
| Postgres | Docker / Neon / Supabase | Managed DB | Tenants, secrets ciphertext, alphas, jobs |
| Redis | Optional | Docker / Upstash | Not required for v1 job lease (Postgres-backed) |

**Vercel cannot run `apps/worker`.** Overnight autonomy needs a process that never sleeps.

## Job contract (web ↔ worker)

Shared types live in `packages/shared` (Zod). Worker mirrors these shapes in Python.

**Auth:** every worker call sends `X-Worker-Token: $WORKER_TOKEN` (same value as web env).

| Method | Path | Role |
| --- | --- | --- |
| `GET` | `/api/jobs/lease` | Atomically lease next `PENDING` job (`204` / empty = idle) |
| `POST` | `/api/jobs/:id/progress` | Progress + optional alpha/sim/quota side-effects |
| `POST` | `/api/jobs/:id/complete` | Mark success |
| `POST` | `/api/jobs/:id/fail` | Mark failure (`retryable` optional) |

**Job types — control plane** (`packages/shared` / Prisma `Job.type`):

- `PIPELINE_RUN` — full hybrid batch loop
- `SIMULATE_ALPHA` — single / batch sim
- `SUBMIT_ALPHA` — submit gate + BRAIN `POST /alphas/{id}/submit`
- `BRAIN_AUTH` / `BRAIN_PERSONA_POLL` — session + biometric handoff
- `QUOTA_SYNC` — snapshot `X-Ratelimit-*`

**Job types — worker standalone CLI** (`python -m wadquant_worker enqueue …`):

- `pipeline_run`, `simulate_batch`, `refine`, `submit`, `kb_ingest`

These lowercase CLI names are for `WORKER_STANDALONE=1` SQLite queues. When leased from Next.js, expect the shared UPPERCASE types above. `kb_ingest` is standalone-only (marks loser hashes into the monotone KB) — it has no uppercase web counterpart.

**Knowledge base docs (`/api/knowledge`) are not a job at all.** Text extraction (txt/md/pdf → plaintext) runs synchronously inside the Next.js upload route, because the worker is a separate process/host with no access to `apps/web`'s local `uploads/` filesystem. `PipelineRun.config.knowledgeDocIds` names which READY docs to include; `/api/pipeline` resolves them into a bounded `knowledgeContext` string and puts it straight on the `PIPELINE_RUN` job payload, which the worker appends to the LLM prompt for every provider.

**Key web API routes (implemented under `apps/web/src/app/api`):**

| Area | Paths |
| --- | --- |
| Auth | `/api/auth/[...nextauth]` |
| BRAIN | `/api/brain/connect`, `/api/brain/persona/complete`, `/api/brain/status` |
| Jobs | `/api/jobs/lease`, `/api/jobs/:id/progress\|complete\|fail` |
| Pipeline | `/api/pipeline`, `/api/pipeline/:id` |
| Alphas | `/api/alphas`, `/api/alphas/:id`, `/api/alphas/lineage` |
| Submit | `/api/submit-queue`, `/api/submit-queue/:id` |
| BYOK | `/api/llm-keys` |
| KB | `/api/knowledge`, `/api/knowledge/:id` |
| Quota | `/api/quota` |
| Settings | `/api/settings` |
| Worker internals | `/api/internal/brain-credentials`, `/api/internal/llm-keys`, `/api/internal/mock/progress` |

Worker env pointing at the control plane:

- `WADQUANT_API_URL` (default `http://localhost:3000`)
- `WORKER_TOKEN`

Standalone fallback: `WORKER_STANDALONE=1` uses local SQLite (`WORKER_DB_PATH`) so the worker can be tested without Next.js. Default entrypoint: `python -m wadquant_worker` or `python -m wadquant_worker run`.

## Pipeline loop (v1)

1. Hybrid generate N (templates + GP/mutations + optional LLM propose via BYOK).
2. Dedupe SHA-256 config hash + AST fingerprint → never resim losers.
3. Multi-sim batches of **2–10** compatible expressions (same type/region/delay/language).
4. Poll with `Retry-After`; ingest **only** BRAIN metrics / `is.checks`.
5. Score: distance-to-pass × fixability + improvement slope; soft-slope abandon on limbo.
6. Correlation gates: hash/fingerprint → optional local PnL Pearson → platform self/prod corr (default threshold `0.7`).
7. Auto-submit if autonomy allows and checks PASS; else review queue.
8. Quota: pace to **limit − 1** (`BRAIN_RATE_LIMIT_FLOOR=1`). On exhaust, keep generating locally and sleep until reset.
9. KB updates monotonically (idea priors + loser hashes; no verbatim winning expression reuse).

## Trust boundaries

| Data | Who sees it | Storage |
| --- | --- | --- |
| Google session | Web only | Auth.js cookies / DB account rows |
| BRAIN password | Web encrypts; worker decrypts via vault handoff / job payload path | AES-256-GCM (`CREDENTIALS_ENCRYPTION_KEY`) |
| LLM API keys | Per-tenant BYOK | Same encryption key |
| Alpha expressions / checks | Tenant-scoped rows | Postgres |
| Worker token | Ops secret | Env on web + worker only |

## Metrics rule

LLMs **never** invent Sharpe/Fitness/turnover/pass-fail. Authoritative sources:

1. `GET /alphas/{id}` → `is.checks[]`, `is.sharpe`, …
2. `GET /alphas/{id}/check` and `/correlations/self` + `/correlations/prod` before submit
3. `POST /alphas/{id}/submit` + poll

## Related docs

- [LOCAL_SETUP.md](LOCAL_SETUP.md) — run and test locally
- [CREDENTIALS.md](CREDENTIALS.md) — obtain every secret
- [HOSTING.md](HOSTING.md) — production deploy + invite 2 friends
