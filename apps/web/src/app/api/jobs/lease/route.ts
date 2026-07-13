import { NextRequest } from "next/server";
import { assertWorkerAuth, workerUnauthorized } from "@/lib/worker-auth";
import { leaseNextJob } from "@/lib/jobs";

/**
 * GET /api/jobs/lease
 * Headers: X-Worker-Token, X-Worker-Id (optional)
 *
 * Atomically leases next PENDING (or expired LEASED) job.
 * 200: { id, type, tenantId, payload, attempt, leasedUntil }
 * 204: no job available
 */
export async function GET(req: NextRequest) {
  if (!assertWorkerAuth(req)) return workerUnauthorized();

  const workerId =
    req.headers.get("x-worker-id") ?? `worker-${req.headers.get("x-forwarded-for") ?? "local"}`;

  const job = await leaseNextJob(workerId);
  if (!job) {
    return new Response(null, { status: 204 });
  }
  return Response.json(job);
}
