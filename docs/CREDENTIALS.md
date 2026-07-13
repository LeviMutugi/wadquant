# Credentials & API keys

Every secret Wadquant needs, how to obtain it, and where it goes. **Never commit `.env` files.**

Copy templates first:

```powershell
# PowerShell
Copy-Item .env.example .env
Copy-Item apps\worker\.env.example apps\worker\.env
```

```bash
# bash
cp .env.example .env
cp apps/worker/.env.example apps/worker/.env
```

---

## Checklist

| Secret | Used by | Required? |
| --- | --- | --- |
| `DATABASE_URL` | Web (Prisma) | Yes |
| `AUTH_SECRET` | Web (Auth.js) | Yes |
| `AUTH_URL` | Web | Yes (local + prod URL) |
| `GOOGLE_CLIENT_ID` | Web | Yes (unless mock-only UI) |
| `GOOGLE_CLIENT_SECRET` | Web | Yes |
| `CREDENTIALS_ENCRYPTION_KEY` | Web (vault) | Yes |
| `WORKER_TOKEN` | Web + Worker | Yes (same value both sides) |
| `ALLOWED_EMAILS` / seat allowlist | Web | Recommended for 3-user private deploy |
| BRAIN email + password | Per user in UI (or worker standalone env) | Yes for real sims |
| `OPENROUTER_API_KEY` / BYOK keys | Per tenant in UI (or worker env) | Optional; needed for LLM propose |
| `BRAIN_MOCK=1` | Web + Worker | Dev without WorldQuant |

---

## 1. Postgres — `DATABASE_URL`

**What:** Connection string for Prisma.

**Local (docker compose):**

```
postgresql://wadquant:wadquant@localhost:5432/wadquant?schema=public
```

Start DB:

```powershell
docker compose up -d postgres
```

```bash
docker compose up -d postgres
```

**Hosted:** create a Neon or Supabase project → copy the connection string (prefer pooled URL for Vercel; direct URL for migrations if Prisma asks). Paste into Vercel + local `.env` as `DATABASE_URL`.

---

## 2. Auth.js — `AUTH_SECRET` and `AUTH_URL`

### `AUTH_SECRET`

Random string used to sign sessions.

**PowerShell:**

```powershell
# Node (works everywhere Node is installed)
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

**bash:**

```bash
openssl rand -base64 32
# or
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Put the output in `.env`:

```
AUTH_SECRET="paste-here"
```

### `AUTH_URL`

```
# Local
AUTH_URL="http://localhost:3000"

# Production (example)
AUTH_URL="https://wadquant.vercel.app"
```

Must match the public origin users open in the browser.

---

## 3. Google OAuth — `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`

Step-by-step:

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Create or select a project (e.g. `wadquant`).
3. **APIs & Services → OAuth consent screen**
   - User type: **External** (or Internal if Workspace-only).
   - App name: `Wadquant`
   - Support email: yours
   - For testing: add your Google account + your two friends under **Test users** (while app is in Testing).
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**
   - Application type: **Web application**
   - Name: `Wadquant Web`
5. **Authorized JavaScript origins**
   - Local: `http://localhost:3000`
   - Prod: `https://YOUR-APP.vercel.app` (and custom domain if any)
6. **Authorized redirect URIs** (Auth.js Google provider)

   ```
   http://localhost:3000/api/auth/callback/google
   https://YOUR-APP.vercel.app/api/auth/callback/google
   ```

7. Copy **Client ID** → `GOOGLE_CLIENT_ID`  
   Copy **Client secret** → `GOOGLE_CLIENT_SECRET`

If Google sign-in fails with `redirect_uri_mismatch`, the redirect URI above does not exactly match what you registered (scheme, host, path, no trailing slash).

---

## 4. Credential encryption — `CREDENTIALS_ENCRYPTION_KEY`

**What:** 32-byte key as **64 hex characters**. Encrypts BRAIN passwords and LLM API keys at rest (AES-256-GCM).

**Generate:**

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# or
openssl rand -hex 32
```

```
CREDENTIALS_ENCRYPTION_KEY="64-hex-chars-here"
```

**Critical:** losing this key makes stored BRAIN/LLM secrets unrecoverable. Back it up offline. Rotating requires re-entering credentials for every user.

---

## 5. Worker token — `WORKER_TOKEN`

Shared secret between Next.js and the Python worker. Sent as HTTP header:

```
X-Worker-Token: <WORKER_TOKEN>
```

**Generate a long random string:**

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

```bash
openssl rand -hex 32
```

Set the **same** value in:

- Root `.env` (web)
- `apps/worker/.env`
- Production: Vercel env **and** Render/Railway/Hetzner worker env

---

## 6. Seat allowlist (3 users)

For a private three-person deploy, restrict Google sign-in to known emails via Auth.js (`apps/web/src/auth.ts` `signIn` callback):

```
ALLOWED_EMAILS="you@gmail.com,friend1@gmail.com,friend2@gmail.com"
```

- Empty / unset → any Google account can sign in (local dev only).
- Set in production on Vercel **and** keep Google OAuth **Test users** in sync while the consent screen is in Testing.

Also configure tenant seat caps (Prisma `Tenant.maxBrainAccounts`, default **1** — each friend links **one** BRAIN account). The Connect BRAIN API rejects new links when the seat cap is hit.

---

## 7. WorldQuant BRAIN credentials

BRAIN has **no API key**. Auth is email + password → JWT cookie (`POST /authentication`). Consultants typically have **persona** biometrics enabled.

### Obtain / use

1. Register / log in at [platform.worldquantbrain.com](https://platform.worldquantbrain.com/).
2. In Wadquant UI → **Connect BRAIN**: enter the same email + password.
3. If the API returns a persona challenge, open the inquiry URL shown in the UI (form: `https://api.worldquantbrain.com/authentication/persona?inquiry=...`), complete biometrics in the browser, then click **I’ve completed biometrics**.
4. Credentials are encrypted with `CREDENTIALS_ENCRYPTION_KEY` and stored per tenant. The worker uses them to authenticate; it does not invent metrics.

### Worker standalone / CLI only

For `WORKER_STANDALONE=1` without the web vault:

```
BRAIN_EMAIL=you@example.com
BRAIN_PASSWORD=your-brain-password
BRAIN_API_URL=https://api.worldquantbrain.com
BRAIN_MOCK=0
```

### Mock (no real BRAIN)

```
BRAIN_MOCK=1
```

Set on **both** web and worker for end-to-end UI/pipeline tests without WorldQuant.

---

## 8. BYOK LLM keys

Each researcher adds their own key in the UI (encrypted). Worker may also read a default OpenRouter key from env for standalone runs.

### OpenRouter (recommended multi-model gateway)

1. Create account at [openrouter.ai](https://openrouter.ai/).
2. Keys: [openrouter.ai/keys](https://openrouter.ai/keys)
3. Paste into Wadquant BYOK panel as provider `OPENROUTER`, or set:

```
OPENROUTER_API_KEY=sk-or-...
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_MODEL=deepseek/deepseek-chat
```

Routes DeepSeek, Gemini proxies, MiniMax, free models, etc. through one key.

### Google AI Studio (Gemini)

1. Open [Google AI Studio](https://aistudio.google.com/apikey).
2. Create API key.
3. In UI: provider `GOOGLE_AI_STUDIO`.

### NVIDIA NIM (often free tier)

1. Open [build.nvidia.com](https://build.nvidia.com/).
2. Create an API key for a NIM endpoint.
3. In UI: provider `NVIDIA_NIM` (or `CUSTOM` with the NIM OpenAI-compatible base URL).

### DeepSeek direct

1. [platform.deepseek.com](https://platform.deepseek.com/)
2. Create API key → provider `DEEPSEEK`.

### MiniMax

1. [minimax.io](https://www.minimax.io/) (or regional console)
2. Create API key → provider `MINIMAX`.

Wadquant does **not** pay for your tokens. Each friend must add their own key.

---

## 9. Optional worker tuning

| Env | Default | Meaning |
| --- | --- | --- |
| `WADQUANT_API_URL` | `http://localhost:3000` | Control plane base URL |
| `WORKER_STANDALONE` | `0` | `1` = local SQLite queue |
| `WORKER_DB_PATH` | `./data/worker.db` | Standalone DB |
| `BRAIN_RATE_LIMIT_FLOOR` | `1` | Stop when remaining ≤ this (limit − 1 pacing) |
| `CORR_THRESHOLD` | `0.7` | Self/prod corr reject gate |
| `MULTI_SIM_SIZE` | `5` | Clamped to 2–10 |
| `DEFAULT_BATCH_SIZE` | `20` | Generate batch size |
| `REVIEW_MODE` | `0` | Force review-before-submit in worker |
| `LOG_LEVEL` | `INFO` | Logging |

---

## Production placement summary

| Variable | Vercel (web) | Worker host | Local `.env` |
| --- | --- | --- | --- |
| `DATABASE_URL` | ✓ | — | ✓ |
| `AUTH_*` / Google | ✓ | — | ✓ |
| `CREDENTIALS_ENCRYPTION_KEY` | ✓ | — (unless worker decrypts locally) | ✓ |
| `WORKER_TOKEN` | ✓ | ✓ same | ✓ both |
| `WADQUANT_API_URL` | — | `https://YOUR-APP.vercel.app` | `http://localhost:3000` |
| `BRAIN_MOCK` | `0` prod | `0` prod | `1` for dry runs |
| BYOK keys | Via UI | Optional env fallback | Optional |

Full deploy steps: [HOSTING.md](HOSTING.md).
