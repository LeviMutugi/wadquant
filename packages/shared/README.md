# @wadquant/shared

Zod schemas and TypeScript types shared by `apps/web` and `apps/worker`.

## Job lease contract

Worker polls:

```
GET /api/jobs/lease
Header: X-Worker-Token: <WORKER_TOKEN>
Header: X-Worker-Id: <optional>
```

- `200` → `LeasedJob` (`id`, `type`, `tenantId`, `payload`, `attempt`, `leasedUntil`)
- `204` → no work

Then:

- `POST /api/jobs/:id/progress` — `JobProgressBody`
- `POST /api/jobs/:id/complete` — `JobCompleteBody`
- `POST /api/jobs/:id/fail` — `JobFailBody`

Payload shapes by `type`: `PIPELINE_RUN`, `SIMULATE_ALPHA`, `SUBMIT_ALPHA`, `BRAIN_AUTH`, `BRAIN_PERSONA_POLL`, `QUOTA_SYNC`, `KB_EXTRACT`.

Python should mirror these field names exactly.
