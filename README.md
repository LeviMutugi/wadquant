# Wadquant

Multi-tenant SaaS for WorldQuant BRAIN consultants.

```
apps/web/      Next.js UI + API (Auth.js, Prisma, job queue)
apps/worker/   Python BRAIN / pipeline worker
packages/shared/  Shared Zod job contracts
```

## Quick start (web)

See [apps/web/SETUP.md](apps/web/SETUP.md).

```bash
docker compose up -d postgres
cp .env.example apps/web/.env   # fill Google OAuth + keys
pnpm install
pnpm --filter @wadquant/shared build
pnpm db:push
pnpm dev
```
