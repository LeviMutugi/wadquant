# Hosting guide — share Wadquant with 2 friends

Deploy a private 3-seat instance: **Vercel (web)** + **always-on Python worker** + **managed Postgres**. Estimated infra cost for overnight pipelines: **~$5–15/mo** (worker), plus free tiers for web/DB.

## Critical warning

**Vercel (or Netlify) alone cannot run the worker.**  
Serverless functions time out; free web hosts sleep. The hybrid pipeline needs hours of continuous BRAIN polling, JWT refresh, and biometric handoff. You **must** run `apps/worker` on an always-on host (Render paid starter, Railway Hobby, Hetzner VPS, Fly.io machine, etc.). Render’s free tier spins down after idle — **unsafe** for overnight runs.

---

## Target topology

```
Friends' browsers
       │
       ▼
  Vercel Next.js  ──DATABASE_URL──►  Neon / Supabase Postgres
       ▲
       │  HTTPS + X-Worker-Token
       │
  Always-on worker (Render / Railway / Hetzner)
       │
       ▼
  api.worldquantbrain.com
```

---

## Share with 2 friends (checklist)

Do these in order:

1. **Google Cloud** — OAuth web client; add production redirect URI; add all 3 Google accounts as test users (or publish app).
2. **Postgres** — Neon or Supabase project; copy `DATABASE_URL`.
3. **Secrets** — generate `AUTH_SECRET`, `CREDENTIALS_ENCRYPTION_KEY`, `WORKER_TOKEN` once; reuse everywhere.
4. **Vercel** — import repo, set env vars, deploy `apps/web` (or monorepo root with correct root directory).
5. **Google redirect** — add `https://YOUR-APP.vercel.app/api/auth/callback/google`.
6. **Allowlist / seats** — set `ALLOWED_EMAILS` (or admin UI) to the three emails; confirm `maxBrainAccounts` (default 1).
7. **Worker** — deploy `apps/worker` always-on; set `WADQUANT_API_URL=https://YOUR-APP.vercel.app` and same `WORKER_TOKEN`.
8. **Smoke test** — you sign in → link BRAIN → persona → mock or tiny real run.
9. **Invite** — send friends the Vercel URL (not the worker URL).
10. **Each friend** — Google sign-in → link **their own** BRAIN account → complete persona → add **their own** LLM key → start pipeline.

---

## Step 1 — Generate production secrets

**PowerShell**

```powershell
node -e "console.log('AUTH_SECRET=' + require('crypto').randomBytes(32).toString('base64'))"
node -e "console.log('CREDENTIALS_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('WORKER_TOKEN=' + require('crypto').randomBytes(32).toString('hex'))"
```

**bash**

```bash
echo "AUTH_SECRET=$(openssl rand -base64 32)"
echo "CREDENTIALS_ENCRYPTION_KEY=$(openssl rand -hex 32)"
echo "WORKER_TOKEN=$(openssl rand -hex 32)"
```

Store these in a password manager. You need the **same** encryption key and worker token for the life of the DB.

---

## Step 2 — Postgres (Neon or Supabase)

### Option A: Neon

1. Sign up at [neon.tech](https://neon.tech/).
2. Create project `wadquant`.
3. Copy the connection string → `DATABASE_URL`.
4. For Vercel, Neon’s **pooled** URL is preferred for the serverless app; use direct URL for `prisma migrate` / `db push` if required.

### Option B: Supabase

1. Sign up at [supabase.com](https://supabase.com/).
2. New project → **Settings → Database → Connection string** (URI).
3. Replace `[YOUR-PASSWORD]`; append `?schema=public` if needed:

```
postgresql://postgres:PASSWORD@db.PROJECT.supabase.co:5432/postgres?schema=public
```

Apply schema from your laptop (with `DATABASE_URL` pointing at hosted DB):

```powershell
pnpm db:push
```

```bash
pnpm db:push
```

---

## Step 3 — Google OAuth for production

1. [Google Cloud Console](https://console.cloud.google.com/) → your Wadquant project.
2. OAuth client (Web) → add:

**Origins**

```
https://YOUR-APP.vercel.app
```

**Redirect URI**

```
https://YOUR-APP.vercel.app/api/auth/callback/google
```

3. Consent screen → **Test users**: your Gmail + friend1 + friend2 (while status is Testing).
4. Keep `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` for Vercel env.

If you later use a custom domain, add that origin + `/api/auth/callback/google` too.

---

## Step 4 — Deploy web on Vercel

1. Push this monorepo to GitHub/GitLab.
2. [vercel.com](https://vercel.com/) → **Add New Project** → import repo.
3. Configure:
   - **Root Directory:** `apps/web` (if the project is Nestled; otherwise set build to use workspace).
   - **Install:** `cd ../.. && pnpm install` may be needed for monorepo — Vercel often uses:
     - Install Command: `pnpm install`
     - Build Command: `pnpm --filter @wadquant/web build` or `pnpm build` from root with correct filter
   - Framework: Next.js
4. Environment variables (Production):

| Name | Value |
| --- | --- |
| `DATABASE_URL` | Neon/Supabase URI |
| `AUTH_SECRET` | generated |
| `AUTH_URL` | `https://YOUR-APP.vercel.app` |
| `GOOGLE_CLIENT_ID` | from Google |
| `GOOGLE_CLIENT_SECRET` | from Google |
| `CREDENTIALS_ENCRYPTION_KEY` | 64 hex |
| `WORKER_TOKEN` | shared secret |
| `BRAIN_MOCK` | `0` |
| `ALLOWED_EMAILS` | `you@gmail.com,friend1@gmail.com,friend2@gmail.com` |

5. Deploy. Note the URL: `https://YOUR-APP.vercel.app`.
6. Revisit Google OAuth and ensure redirect URI matches the final URL exactly.
7. Run `pnpm db:push` against production DB if schema was not applied yet.

### Monorepo tip

If Vercel cannot find packages, set Root Directory to repository root and:

```
Build Command: pnpm --filter @wadquant/shared build && pnpm --filter @wadquant/web build
# or: pnpm build
Output Directory: apps/web/.next
```

Adjust filter names to match `package.json` (`@wadquant/web` vs `web`).

---

## Step 5 — Always-on worker (~$5–15/mo)

Pick one. Goal: process never sleeps; `python -m wadquant_worker` runs forever.

### Option A: Render (Background Worker)

1. [render.com](https://render.com/) → New → **Background Worker** (not free web that sleeps).
2. Connect the same repo.
3. Settings:
   - **Root directory:** `apps/worker`
   - **Build:** `pip install -e .` or `pip install -r requirements.txt`
   - **Start:** `python -m wadquant_worker run`
4. Env:

| Name | Value |
| --- | --- |
| `WADQUANT_API_URL` | `https://YOUR-APP.vercel.app` |
| `WORKER_TOKEN` | **same** as Vercel |
| `BRAIN_MOCK` | `0` |
| `BRAIN_RATE_LIMIT_FLOOR` | `1` |
| `CORR_THRESHOLD` | `0.7` |
| `LOG_LEVEL` | `INFO` |

Optional OpenRouter fallback for standalone-ish proposes: `OPENROUTER_API_KEY` (friends should still use BYOK in UI).

5. Choose a **paid** instance so it does not spin down.

### Option B: Railway

1. [railway.app](https://railway.app/) → New project → Deploy from GitHub.
2. Service root `apps/worker`, start `python -m wadquant_worker run`.
3. Same env vars as Render.
4. Hobby plan is enough for 3 users.

### Option C: Hetzner VPS + Docker/systemd (~€4+/mo)

```bash
# On the VPS (Ubuntu example)
sudo apt update && sudo apt install -y python3.12-venv git
git clone YOUR_REPO wadquant && cd wadquant/apps/worker
python3 -m venv .venv && source .venv/bin/activate
pip install -e .
cat > .env <<'EOF'
WADQUANT_API_URL=https://YOUR-APP.vercel.app
WORKER_TOKEN=paste-same-token
BRAIN_MOCK=0
EOF
```

systemd unit example `/etc/systemd/system/wadquant-worker.service`:

```ini
[Unit]
Description=Wadquant BRAIN worker
After=network.target

[Service]
Type=simple
User=ubuntu
WorkingDirectory=/home/ubuntu/wadquant/apps/worker
EnvironmentFile=/home/ubuntu/wadquant/apps/worker/.env
ExecStart=/home/ubuntu/wadquant/apps/worker/.venv/bin/python -m wadquant_worker run
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now wadquant-worker
sudo journalctl -u wadquant-worker -f
```

---

## Step 6 — Seat caps & invites

| Control | Recommended for 3 friends |
| --- | --- |
| `ALLOWED_EMAILS` | Exactly three Google emails |
| Google test users | Same three accounts |
| `maxBrainAccounts` | `1` per seat (each links own BRAIN) |
| Billing | Optional later; env allowlist is enough for v1 |

Flow per friend:

1. You send `https://YOUR-APP.vercel.app`.
2. They sign in with **their** Google account (must be allowlisted).
3. **Connect BRAIN** with **their** WorldQuant email/password (not yours).
4. Complete **persona** biometrics when prompted.
5. **BYOK** → add OpenRouter / Gemini / NVIDIA key.
6. Configure pipeline (region/universe/delay never locked) → Run.
7. Leave **review before submit** ON until they trust auto-submit.

Do **not** share your BRAIN password or encryption key with friends. Each vault row is tenant-isolated.

---

## Step 7 — Production smoke test

1. Open prod URL → Google sign-in works.
2. Second browser / incognito: friend email on allowlist works; random Gmail fails.
3. Link BRAIN + persona once.
4. Confirm worker logs show successful `lease` calls (not 401).
5. Start a short mock or tiny real batch.
6. Pause/resume from UI.
7. Verify alphas/`is.checks` appear from BRAIN (or mock).
8. Submit queue: review path once before enabling auto-submit overnight.

---

## Env matrix (copy/paste)

### Vercel

```
DATABASE_URL=
AUTH_SECRET=
AUTH_URL=https://YOUR-APP.vercel.app
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
CREDENTIALS_ENCRYPTION_KEY=
WORKER_TOKEN=
BRAIN_MOCK=0
ALLOWED_EMAILS=you@gmail.com,friend1@gmail.com,friend2@gmail.com
```

### Worker host

```
WADQUANT_API_URL=https://YOUR-APP.vercel.app
WORKER_TOKEN=
BRAIN_MOCK=0
BRAIN_RATE_LIMIT_FLOOR=1
CORR_THRESHOLD=0.7
LOG_LEVEL=INFO
```

---

## Cost sketch (3 users)

| Piece | Typical |
| --- | --- |
| Vercel Hobby | Free |
| Neon / Supabase free tier | Free |
| Always-on worker | ~$5–15/mo |
| LLM tokens | Paid by each user (BYOK) |
| BRAIN quota | Each user’s consultant limit |

---

## Troubleshooting production

| Issue | Fix |
| --- | --- |
| OAuth error after deploy | `AUTH_URL` + Google redirect must match final Vercel URL |
| Worker 401 (Jobs stuck) | `WORKER_TOKEN` differs between Vercel and worker. They must match exactly. |
| Job picked up but fails immediately | Missing `CREDENTIALS_ENCRYPTION_KEY` on Vercel/Web service. Without this, the worker cannot decrypt the BRAIN password. |
| Jobs pile up / never start | Worker crashed/slept — check host; upgrade off free spin-down, or check if `WADQUANT_API_URL` is correct. |
| Decrypt errors | `CREDENTIALS_ENCRYPTION_KEY` changed after users saved secrets — re-link BRAIN/LLM |
| Friend cannot sign in | Add email to `ALLOWED_EMAILS` + Google test users |
| Persona / Biometric blocked | Go to `https://brain.worldquant.com`, log in and complete the biometric check. Then return to Wadquant Settings and click "I've completed biometrics". |
| Cold starts kill overnight | Move worker off free web dynos to always-on |

---

## Security notes for operators

- Never put BRAIN passwords in Vercel env for all users — they belong in the per-tenant encrypted vault via UI.
- Rotate `WORKER_TOKEN` only if you can restart web + worker together.
- Prefer HTTPS only; do not expose the worker publicly if it has no need (outbound to Vercel + BRAIN is enough).
- Disclose to friends that BRAIN credentials are stored encrypted on your DB.

When ready for local iteration again, see [LOCAL_SETUP.md](LOCAL_SETUP.md).
