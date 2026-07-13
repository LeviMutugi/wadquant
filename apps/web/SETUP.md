# Wadquant Web — local notes

Primary operator docs live at the repo root:

- [../../docs/LOCAL_SETUP.md](../../docs/LOCAL_SETUP.md)
- [../../docs/CREDENTIALS.md](../../docs/CREDENTIALS.md)
- [../../docs/HOSTING.md](../../docs/HOSTING.md)

## Quick web-only run

From repo root (after `pnpm install` + Postgres + `.env`):

```powershell
pnpm db:push
pnpm --filter @wadquant/web dev
```

```bash
pnpm db:push
pnpm --filter @wadquant/web dev
```

Required env (root `.env`): `DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CREDENTIALS_ENCRYPTION_KEY`, `WORKER_TOKEN`. Optional: `ALLOWED_EMAILS`, `BRAIN_MOCK=1`.

Google redirect URI (local): `http://localhost:3000/api/auth/callback/google`
