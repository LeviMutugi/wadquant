import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/pipeline/:id/telemetry
 *
 * Single endpoint powering the entire Pipeline Command Center.
 * Returns run state, all alphas, jobs with progress meta, quota timeline,
 * and aggregated stats — all from real stored data.
 */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const { session, error } = await requireSession();
  if (error) return error;
  const { id } = await ctx.params;

  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 403 });

  const run = await prisma.pipelineRun.findFirst({
    where: { id, tenantId: tenant.id },
  });
  if (!run) return Response.json({ error: "Not found" }, { status: 404 });

  // Parallel fetch all related data
  const [simulations, jobs, quotaSnapshots, events] = await Promise.all([
    prisma.simulation.findMany({
      where: { pipelineRunId: id },
      orderBy: { createdAt: "desc" },
      include: { alpha: true },
      take: 500,
    }),
    prisma.job.findMany({
      where: { pipelineRunId: id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        type: true,
        status: true,
        progressMsg: true,
        progressPct: true,
        result: true,
        createdAt: true,
        updatedAt: true,
      },
      take: 50,
    }),
    prisma.quotaSnapshot.findMany({
      where: { tenantId: tenant.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.pipelineEvent.findMany({
      where: { pipelineRunId: id },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
  ]);

  // Extract alpha records from simulations
  let alphas = simulations
    .filter((s) => s.alpha)
    .map((s) => s.alpha!)
    .filter((a, i, arr) => arr.findIndex((x) => x.id === a.id) === i); // dedupe

  // Fallback healing: If simulations are empty, fetch alphas created for this tenant since run started
  if (alphas.length === 0) {
    const foundAlphas = await prisma.alpha.findMany({
      where: {
        tenantId: tenant.id,
        createdAt: { gte: run.createdAt },
      },
      orderBy: { createdAt: "desc" },
    });

    if (foundAlphas.length > 0) {
      await Promise.all(
        foundAlphas.map(async (a) => {
          const existingSim = await prisma.simulation.findFirst({
            where: { pipelineRunId: id, alphaId: a.id },
          });
          if (!existingSim) {
            await prisma.simulation.create({
              data: {
                pipelineRunId: id,
                alphaId: a.id,
                status: a.status === "PASSED" || a.status === "SUBMITTED" ? "COMPLETE" : (a.status === "FAILED" || a.status === "ERROR" ? "FAIL" : "PENDING"),
              },
            }).catch(() => {});
          }
        })
      );

      // Reload simulations with alphas
      const reSimulations = await prisma.simulation.findMany({
        where: { pipelineRunId: id },
        orderBy: { createdAt: "desc" },
        include: { alpha: true },
        take: 500,
      });
      alphas = reSimulations
        .filter((s) => s.alpha)
        .map((s) => s.alpha!)
        .filter((a, i, arr) => arr.findIndex((x) => x.id === a.id) === i);
    }
  }

  // Extract job progress meta for stage inference
  const jobMetas: Record<string, unknown>[] = [];
  for (const job of jobs) {
    // Parse progressMsg for stage info
    if (job.progressMsg) {
      const parts = job.progressMsg.split(" ");
      const stage = parts[0] ?? "";
      const meta: Record<string, unknown> = { stage };
      for (const part of parts.slice(1)) {
        const [k, v] = part.split("=");
        if (k && v !== undefined) {
          meta[k] = isNaN(Number(v)) ? v : Number(v);
        }
      }
      jobMetas.push(meta);
    }
    // Parse result JSON for completion data
    if (job.result && typeof job.result === "object") {
      const result = job.result as Record<string, unknown>;
      if (result.candidates_generated !== undefined) {
        jobMetas.push({
          stage: "generate",
          count: result.candidates_generated,
          batch_size: result.candidates_generated,
        });
      }
    }
  }

  // Aggregate stats from job results
  let candidatesGenerated = 0;
  let abandoned = 0;
  let losersMarked = 0;
  let quotaPaused = false;
  let llmPaused = false;
  const errors: string[] = [];
  const refineTracks: unknown[] = [];

  for (const job of jobs) {
    if (job.result && typeof job.result === "object") {
      const r = job.result as Record<string, unknown>;
      if (typeof r.candidates_generated === "number") candidatesGenerated = Math.max(candidatesGenerated, r.candidates_generated);
      if (typeof r.abandoned === "number") abandoned = Math.max(abandoned, r.abandoned);
      if (typeof r.losers_marked === "number") losersMarked = Math.max(losersMarked, r.losers_marked);
      if (r.quota_paused === true) quotaPaused = true;
      if (r.llm_paused === true) llmPaused = true;
      if (Array.isArray(r.errors)) {
        for (const e of r.errors) {
          if (typeof e === "string" && !errors.includes(e)) errors.push(e);
        }
      }
    }
  }

  // Generation summary — prefer the final persisted job.result (survives
  // after the run), fall back to the last "generate" event meta while running.
  let generation: Record<string, unknown> | null = null;
  for (const job of jobs) {
    if (job.result && typeof job.result === "object") {
      const r = job.result as Record<string, unknown>;
      if (r.generation && typeof r.generation === "object") generation = r.generation as Record<string, unknown>;
    }
  }

  // LLM activity — derived from the persisted event log, not just the
  // latest snapshot, so "is the LLM actually running" has a real answer.
  const llmCallEvents = events.filter((e) => e.kind === "llm_call");
  const generateEvent = events.find((e) => e.kind === "generate");
  const pauseEvent = events.find((e) => e.kind === "llm_pause");
  const degradedEvent = events.find((e) => e.kind === "llm_degraded" || e.kind === "llm_fallback");
  const lastCall = llmCallEvents[0];
  const lastCallMeta = (lastCall?.meta as Record<string, unknown>) ?? {};
  const generateMeta = (generateEvent?.meta as Record<string, unknown>) ?? {};
  const totalOk = llmCallEvents.filter((e) => (e.meta as Record<string, unknown> | null)?.ok === true).length;

  const llmStatus = {
    mode: (generateMeta.generationMode as string) ?? (generation?.mode as string) ?? null,
    modeExplicit: (generateMeta.generationModeExplicit as boolean) ?? (generation?.modeExplicit as boolean) ?? null,
    totalCalls: llmCallEvents.length,
    totalOk,
    totalFailed: llmCallEvents.length - totalOk,
    lastCallAt: lastCall?.createdAt ?? null,
    lastOk: (lastCallMeta.ok as boolean) ?? null,
    lastError: (lastCallMeta.error as string) ?? null,
    lastErrorType: (lastCallMeta.errorType as string) ?? null,
    lastLatencyMs: (lastCallMeta.latencyMs as number) ?? null,
    lastModel: (lastCallMeta.model as string) ?? null,
    paused: Boolean(pauseEvent),
    pauseMessage: pauseEvent?.message ?? null,
    degraded: Boolean(degradedEvent),
    degradedMessage: degradedEvent?.message ?? null,
  };

  // Correlation info from alphas checks
  const platformCorrelations: { alphaId: string; selfCorr?: number; prodCorr?: number }[] = [];
  for (const alpha of alphas) {
    if (alpha.checks && typeof alpha.checks === "object") {
      const checks = alpha.checks as Record<string, unknown>;
      const selfCorr = checks["SELF_CORRELATION"];
      const prodCorr = checks["PROD_CORRELATION"];
      if (selfCorr || prodCorr) {
        platformCorrelations.push({
          alphaId: alpha.id,
          selfCorr: selfCorr && typeof selfCorr === "object" ? (selfCorr as Record<string, unknown>).value as number : undefined,
          prodCorr: prodCorr && typeof prodCorr === "object" ? (prodCorr as Record<string, unknown>).value as number : undefined,
        });
      }
    }
  }

  return Response.json({
    run,
    alphas,
    simulations: simulations.map((s) => ({
      id: s.id,
      status: s.status,
      rateLimitRemaining: s.rateLimitRemaining,
      error: s.error,
      createdAt: s.createdAt,
      alphaId: s.alphaId,
    })),
    jobs: jobs.map((j) => ({
      id: j.id,
      type: j.type,
      status: j.status,
      progressMsg: j.progressMsg,
      progressPct: j.progressPct,
    })),
    jobMetas,
    quotaSnapshots,
    candidatesGenerated,
    abandoned,
    losersMarked,
    quotaPaused,
    llmPaused,
    errors,
    refineTracks,
    generation,
    llmStatus,
    events: events.map((e) => ({
      id: e.id,
      kind: e.kind,
      level: e.level,
      message: e.message,
      meta: e.meta,
      createdAt: e.createdAt,
    })),
    correlation: {
      hashDupes: 0, // These are local to the worker process, shown via meta
      fpDupes: 0,
      nearDupes: 0,
      platformCorrelations,
    },
  });
}
