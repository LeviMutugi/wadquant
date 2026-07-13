# @wadquant/web

Next.js App Router UI + API for Wadquant (WorldQuant BRAIN consultant SaaS).

See [SETUP.md](./SETUP.md) for env vars, Google OAuth, and local run.

## Highlights

- Auth.js (NextAuth v5) Google sign-in
- AES-256-GCM credential / LLM key vault
- Postgres job queue leased by the Python worker (`GET /api/jobs/lease`)
- Pipeline console, alphas + checks, lineage, submit queue, quota gauge

## Job contract

Import types from `@wadquant/shared` or `src/lib/job-types.ts`.
