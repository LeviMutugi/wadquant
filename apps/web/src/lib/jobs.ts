import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";

const LEASE_SECONDS = 120;

/**
 * Atomically lease the next PENDING job (or expired LEASED job).
 * Worker: GET /api/jobs/lease  Header: X-Worker-Token
 *
 * Response 200:
 *   { id, type, tenantId, payload, attempt, leasedUntil }
 * Response 204: no jobs available
 */
export async function leaseNextJob(workerId: string) {
  const now = new Date();
  const leasedUntil = new Date(now.getTime() + LEASE_SECONDS * 1000);

  // Use interactive transaction for atomic claim
  return prisma.$transaction(async (tx) => {
    const candidates = await tx.job.findMany({
      where: {
        OR: [
          { status: "PENDING" },
          { status: "LEASED", leasedUntil: { lt: now } },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: 5,
    });

    for (const job of candidates) {
      const updated = await tx.job.updateMany({
        where: {
          id: job.id,
          OR: [
            { status: "PENDING" },
            { status: "LEASED", leasedUntil: { lt: now } },
          ],
        },
        data: {
          status: "LEASED",
          leasedUntil,
          leasedBy: workerId,
          attempt: { increment: 1 },
        },
      });
      if (updated.count === 1) {
        const leased = await tx.job.findUniqueOrThrow({ where: { id: job.id } });
        return {
          id: leased.id,
          type: leased.type,
          tenantId: leased.tenantId,
          payload: leased.payload as Record<string, unknown>,
          attempt: leased.attempt,
          leasedUntil: leased.leasedUntil!.toISOString(),
        };
      }
    }
    return null;
  });
}

export async function enqueueJob(opts: {
  tenantId: string;
  type: string;
  payload: Prisma.InputJsonValue;
  pipelineRunId?: string;
}) {
  return prisma.job.create({
    data: {
      tenantId: opts.tenantId,
      type: opts.type,
      payload: opts.payload,
      pipelineRunId: opts.pipelineRunId,
      status: "PENDING",
    },
  });
}
