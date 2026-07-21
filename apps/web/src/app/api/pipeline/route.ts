import { NextRequest } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";
import { enqueueJob } from "@/lib/jobs";
import { isBrainMock } from "@/lib/worker-auth";
import { buildKnowledgeContext } from "@/lib/kb-extract";
import { PipelineConfigSchema } from "@wadquant/shared";

/**
 * GET /api/pipeline — list recent runs
 * POST /api/pipeline — start a new pipeline run
 * Body: {
 *   brainAccountId?: string,
 *   config: PipelineConfig,
 *   autonomyMode?: "AUTO"|"ASSISTED"|"MANUAL",
 *   reviewBeforeSubmit?: boolean,  // default false
 *   autoSubmit?: boolean,          // default false
 * }
 */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const runs = await prisma.pipelineRun.findMany({
    where: { tenantId: tenant.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return Response.json({ runs });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const body = z
    .object({
      brainAccountId: z.string().optional(),
      config: PipelineConfigSchema,
      autonomyMode: z.enum(["AUTO", "ASSISTED", "MANUAL"]).default("AUTO"),
      reviewBeforeSubmit: z.boolean().default(false),
      autoSubmit: z.boolean().default(false),
    })
    .parse(await req.json());

  let brainAccountId = body.brainAccountId;
  if (!brainAccountId) {
    const first = await prisma.brainAccount.findFirst({
      where: { tenantId: tenant.id },
      orderBy: { createdAt: "asc" },
    });
    brainAccountId = first?.id;
  }

  if (!brainAccountId && !isBrainMock()) {
    return Response.json(
      { error: "Connect a BRAIN account first" },
      { status: 400 }
    );
  }

  // Validate LLM Key if LLM generation is requested
  if (body.config.generationMethods?.includes("LLM")) {
    const provider = body.config.llmProvider;
    if (!provider) {
      return Response.json(
        { error: "Please select an LLM provider." },
        { status: 400 }
      );
    }
    const hasLlmKey = await prisma.llmKey.findFirst({
      where: { tenantId: tenant.id, provider },
    });
    if (!hasLlmKey) {
      return Response.json(
        { error: `Missing ${provider} API Key. Please add a key for this provider on the LLM Keys page.` },
        { status: 400 }
      );
    }
  }

  // Resolve selected knowledge docs into the bounded text block the worker will
  // append to the LLM prompt — every provider reads the same field, so a doc
  // enabled here reaches OpenRouter, Gemini, NVIDIA NIM, DeepSeek, MiniMax,
  // OpenAI, Anthropic, and custom endpoints alike.
  let knowledgeContext: string | undefined;
  const knowledgeDocIds = body.config.knowledgeDocIds;
  if (knowledgeDocIds?.length) {
    const docs = await prisma.knowledgeDoc.findMany({
      where: { id: { in: knowledgeDocIds }, tenantId: tenant.id, status: "READY" },
      select: { filename: true, extractedText: true },
    });
    const usable = docs.filter(
      (d): d is { filename: string; extractedText: string } => !!d.extractedText
    );
    if (usable.length) {
      knowledgeContext = buildKnowledgeContext(usable);
    }
  }

  const run = await prisma.pipelineRun.create({
    data: {
      tenantId: tenant.id,
      brainAccountId: brainAccountId ?? null,
      status: "PENDING",
      config: body.config as unknown as Prisma.InputJsonValue,
      autonomyMode: body.autonomyMode,
      reviewBeforeSubmit: body.reviewBeforeSubmit,
      autoSubmit: body.autoSubmit,
      paused: false,
      startedAt: new Date(),
    },
  });

  // Inject expressions as draft alphas
  const injects = body.config.injectExpressions ?? [];
  for (const expr of injects) {
    await prisma.alpha.create({
      data: {
        tenantId: tenant.id,
        expression: expr,
        settings: body.config.settings as unknown as Prisma.InputJsonValue,
        status: "QUEUED",
      },
    });
  }

  await enqueueJob({
    tenantId: tenant.id,
    type: "PIPELINE_RUN",
    pipelineRunId: run.id,
    payload: {
      pipelineRunId: run.id,
      brainAccountId: brainAccountId ?? null,
      tenantId: tenant.id,
      config: body.config,
      autonomyMode: body.autonomyMode,
      reviewBeforeSubmit: body.reviewBeforeSubmit,
      autoSubmit: body.autoSubmit,
      mock: isBrainMock(),
      knowledgeContext,
    } as unknown as Prisma.InputJsonValue,
  });

  if (isBrainMock()) {
    // Seed a bit of fake progress for UI testing
    await prisma.pipelineRun.update({
      where: { id: run.id },
      data: { status: "RUNNING", progressPercent: 5, progressMessage: "Mock pipeline started" },
    });
    const alpha = await prisma.alpha.create({
      data: {
        tenantId: tenant.id,
        expression: "rank(ts_delta(close, 5))",
        settings: body.config.settings as unknown as Prisma.InputJsonValue,
        status: "SIMULATING",
        hash: `mock-${run.id.slice(0, 8)}`,
      },
    });
    await prisma.simulation.create({
      data: {
        pipelineRunId: run.id,
        alphaId: alpha.id,
        status: "RUNNING",
        rateLimitRemaining: 4999,
      },
    });
  }

  return Response.json({ run });
}
