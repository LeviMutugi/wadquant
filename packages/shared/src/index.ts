/**
 * Shared contracts between apps/web (Next.js) and apps/worker (Python).
 *
 * Python worker should mirror these shapes when leasing/completing jobs
 * and when posting simulation/alpha progress.
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// Enums / constants
// ---------------------------------------------------------------------------

export const JOB_TYPES = [
  "PIPELINE_RUN",
  "SIMULATE_ALPHA",
  "SUBMIT_ALPHA",
  "BRAIN_AUTH",
  "BRAIN_PERSONA_POLL",
  "QUOTA_SYNC",
  "KB_EXTRACT",
] as const;

export const JobTypeSchema = z.enum(JOB_TYPES);
export type JobType = z.infer<typeof JobTypeSchema>;

export const JOB_STATUSES = [
  "PENDING",
  "LEASED",
  "RUNNING",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
] as const;

export const JobStatusSchema = z.enum(JOB_STATUSES);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const PIPELINE_STATUSES = [
  "PENDING",
  "RUNNING",
  "PAUSED",
  "COMPLETED",
  "FAILED",
  "KILLED",
] as const;

export const PipelineStatusSchema = z.enum(PIPELINE_STATUSES);
export type PipelineStatus = z.infer<typeof PipelineStatusSchema>;

export const ALPHA_STATUSES = [
  "DRAFT",
  "QUEUED",
  "SIMULATING",
  "PASSED",
  "FAILED",
  "SUBMIT_QUEUED",
  "SUBMITTED",
  "REJECTED",
  "ERROR",
] as const;

export const AlphaStatusSchema = z.enum(ALPHA_STATUSES);
export type AlphaStatus = z.infer<typeof AlphaStatusSchema>;

export const AUTONOMY_MODES = ["AUTO", "ASSISTED", "MANUAL"] as const;
export const AutonomyModeSchema = z.enum(AUTONOMY_MODES);
export type AutonomyMode = z.infer<typeof AutonomyModeSchema>;

export const LLM_PROVIDERS = [
  "OPENROUTER",
  "GOOGLE_AI_STUDIO",
  "NVIDIA_NIM",
  "DEEPSEEK",
  "MINIMAX",
  "OPENAI",
  "ANTHROPIC",
  "CUSTOM",
] as const;

export const LlmProviderSchema = z.enum(LLM_PROVIDERS);
export type LlmProvider = z.infer<typeof LlmProviderSchema>;

export const PERSONA_STATUSES = [
  "NOT_STARTED",
  "PENDING",
  "COMPLETED",
  "FAILED",
] as const;

export const PersonaStatusSchema = z.enum(PERSONA_STATUSES);
export type PersonaStatus = z.infer<typeof PersonaStatusSchema>;

/** BRAIN simulation instrument settings — NEVER lock to a single region. */
export const SimulationSettingsSchema = z.object({
  instrumentType: z.enum(["EQUITY", "CRYPTO"]).default("EQUITY"),
  region: z.string().min(1), // e.g. USA, EUR, ASI, GLB, CHN, …
  universe: z.string().min(1), // e.g. TOP3000, TOP1000, ILLIQUID_MINVOL1M
  delay: z.union([z.literal(0), z.literal(1)]),
  decay: z.number().min(0).max(20).default(0),
  neutralization: z.string().default("INDUSTRY"),
  truncation: z.number().optional(),
  pasteurization: z.string().optional(),
  unitHandling: z.string().optional(),
  nanHandling: z.string().optional(),
  language: z.enum(["FASTEXPR", "SUPER"]).default("FASTEXPR"),
  visualization: z.boolean().optional(),
});
export type SimulationSettings = z.infer<typeof SimulationSettingsSchema>;

export const PipelineConfigSchema = z.object({
  settings: SimulationSettingsSchema,
  maxSimulations: z.number().int().positive().default(100),
  targetPassCount: z.number().int().positive().optional(),
  generationMethods: z
    .array(z.enum(["LLM", "GP", "MCTS", "TEMPLATE"]))
    .default(["LLM", "TEMPLATE"]),
  correlationThreshold: z.number().min(0).max(1).default(0.7),
  paceToLimitMinusOne: z.boolean().default(true),
  injectExpressions: z.array(z.string()).optional(),
  knowledgeDocIds: z.array(z.string()).optional(),
  llmProvider: LlmProviderSchema.optional(),
  llmModel: z.string().optional(),
  systemPrompt: z.string().optional(),
  userPromptTemplate: z.string().optional(),
});
export type PipelineConfig = z.infer<typeof PipelineConfigSchema>;

// ---------------------------------------------------------------------------
// Job payloads (worker ↔ web contract)
// ---------------------------------------------------------------------------

export const PipelineRunJobPayloadSchema = z.object({
  pipelineRunId: z.string(),
  /** Null allowed in BRAIN_MOCK when no account is linked yet */
  brainAccountId: z.string().nullable(),
  tenantId: z.string(),
  config: PipelineConfigSchema,
  autonomyMode: AutonomyModeSchema,
  reviewBeforeSubmit: z.boolean(),
  autoSubmit: z.boolean().optional(),
  mock: z.boolean().optional(),
});
export type PipelineRunJobPayload = z.infer<typeof PipelineRunJobPayloadSchema>;

export const SimulateAlphaJobPayloadSchema = z.object({
  pipelineRunId: z.string(),
  alphaId: z.string(),
  brainAccountId: z.string(),
  tenantId: z.string(),
  expression: z.string(),
  settings: SimulationSettingsSchema,
  mock: z.boolean().optional(),
});
export type SimulateAlphaJobPayload = z.infer<typeof SimulateAlphaJobPayloadSchema>;

export const SubmitAlphaJobPayloadSchema = z.object({
  alphaId: z.string(),
  /** BRAIN platform alpha id — required for real submit */
  brainAlphaId: z.string().nullable().optional(),
  brainAccountId: z.string().nullable(),
  tenantId: z.string(),
  force: z.boolean().default(false),
  mock: z.boolean().optional(),
});
export type SubmitAlphaJobPayload = z.infer<typeof SubmitAlphaJobPayloadSchema>;

export const BrainAuthJobPayloadSchema = z.object({
  brainAccountId: z.string(),
  tenantId: z.string(),
  reason: z.enum(["CONNECT", "REAUTH", "PERSONA_COMPLETE"]).default("CONNECT"),
});
export type BrainAuthJobPayload = z.infer<typeof BrainAuthJobPayloadSchema>;

export const QuotaSyncJobPayloadSchema = z.object({
  brainAccountId: z.string(),
  tenantId: z.string(),
});
export type QuotaSyncJobPayload = z.infer<typeof QuotaSyncJobPayloadSchema>;

export const KbExtractJobPayloadSchema = z.object({
  knowledgeDocId: z.string(),
  tenantId: z.string(),
  filename: z.string(),
  kind: z.enum(["TXT", "MD", "PDF"]),
});
export type KbExtractJobPayload = z.infer<typeof KbExtractJobPayloadSchema>;

export const JobPayloadSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("PIPELINE_RUN"), data: PipelineRunJobPayloadSchema }),
  z.object({ type: z.literal("SIMULATE_ALPHA"), data: SimulateAlphaJobPayloadSchema }),
  z.object({ type: z.literal("SUBMIT_ALPHA"), data: SubmitAlphaJobPayloadSchema }),
  z.object({ type: z.literal("BRAIN_AUTH"), data: BrainAuthJobPayloadSchema }),
  z.object({ type: z.literal("BRAIN_PERSONA_POLL"), data: BrainAuthJobPayloadSchema }),
  z.object({ type: z.literal("QUOTA_SYNC"), data: QuotaSyncJobPayloadSchema }),
  z.object({ type: z.literal("KB_EXTRACT"), data: KbExtractJobPayloadSchema }),
]);
export type JobPayload = z.infer<typeof JobPayloadSchema>;

// ---------------------------------------------------------------------------
// Worker API shapes
// ---------------------------------------------------------------------------

/** GET /api/jobs/lease — response when a job is leased */
export const LeasedJobSchema = z.object({
  id: z.string(),
  type: JobTypeSchema,
  tenantId: z.string(),
  payload: z.record(z.unknown()),
  attempt: z.number().int(),
  /** ISO-8601 timestamp from Date.toISOString() */
  leasedUntil: z.string(),
});
export type LeasedJob = z.infer<typeof LeasedJobSchema>;

/** POST /api/jobs/:id/progress — body */
export const JobProgressBodySchema = z.object({
  message: z.string().optional(),
  percent: z.number().min(0).max(100).optional(),
  meta: z.record(z.unknown()).optional(),
  // Optional side-effects the worker may report
  pipelineRunId: z.string().optional(),
  pipelineStatus: PipelineStatusSchema.optional(),
  alphaUpdates: z
    .array(
      z.object({
        alphaId: z.string().optional(),
        brainAlphaId: z.string().optional(),
        expression: z.string().optional(),
        settings: z.record(z.unknown()).optional(),
        metrics: z.record(z.unknown()).optional(),
        /** BRAIN is.checks — object or array; never invent client-side */
        checks: z.unknown().optional(),
        status: AlphaStatusSchema.optional(),
        lineageParentId: z.string().nullable().optional(),
        hash: z.string().optional(),
        astFingerprint: z.string().optional(),
        pnlVector: z.array(z.number()).optional(),
      })
    )
    .optional(),
  simulationUpdates: z
    .array(
      z.object({
        simulationId: z.string().optional(),
        alphaId: z.string().optional(),
        status: z.string().optional(),
        rateLimitRemaining: z.number().optional(),
        error: z.string().nullable().optional(),
      })
    )
    .optional(),
  quota: z
    .object({
      brainAccountId: z.string(),
      remaining: z.number(),
      limit: z.number().optional(),
      resetAt: z.string().datetime().optional(),
      raw: z.record(z.unknown()).optional(),
    })
    .optional(),
});
export type JobProgressBody = z.infer<typeof JobProgressBodySchema>;

export const JobCompleteBodySchema = z.object({
  result: z.record(z.unknown()).optional(),
  message: z.string().optional(),
});
export type JobCompleteBody = z.infer<typeof JobCompleteBodySchema>;

/** POST /api/internal/brain-status — worker updates after BRAIN_AUTH */
export const BrainStatusUpdateSchema = z.object({
  brainAccountId: z.string(),
  personaStatus: PersonaStatusSchema.optional(),
  lastAuthError: z.string().nullable().optional(),
  ok: z.boolean().optional(),
});
export type BrainStatusUpdate = z.infer<typeof BrainStatusUpdateSchema>;

export const JobFailBodySchema = z.object({
  error: z.string(),
  retryable: z.boolean().default(false),
});
export type JobFailBody = z.infer<typeof JobFailBodySchema>;

/** Stored is.checks shape from BRAIN — never invent these client-side */
export const AlphaChecksSchema = z.record(z.unknown());
export type AlphaChecks = z.infer<typeof AlphaChecksSchema>;

export const DEFAULT_MAX_BRAIN_ACCOUNTS = 1;

export const LLM_PROVIDER_INFO: Record<
  LlmProvider,
  { label: string; notes: string; docsUrl?: string }
> = {
  OPENROUTER: {
    label: "OpenRouter",
    notes: "Multi-model gateway; bring your own key.",
    docsUrl: "https://openrouter.ai/docs",
  },
  GOOGLE_AI_STUDIO: {
    label: "Google AI Studio (Gemini)",
    notes: "Gemini models via AI Studio API key.",
    docsUrl: "https://aistudio.google.com/apikey",
  },
  NVIDIA_NIM: {
    label: "NVIDIA NIM",
    notes: "Free tier available for many NIM endpoints.",
    docsUrl: "https://build.nvidia.com/",
  },
  DEEPSEEK: {
    label: "DeepSeek",
    notes: "DeepSeek chat / reasoner APIs.",
    docsUrl: "https://platform.deepseek.com/",
  },
  MINIMAX: {
    label: "MiniMax",
    notes: "MiniMax LLM API.",
    docsUrl: "https://www.minimax.io/",
  },
  OPENAI: {
    label: "OpenAI",
    notes: "Optional direct OpenAI key.",
    docsUrl: "https://platform.openai.com/api-keys",
  },
  ANTHROPIC: {
    label: "Anthropic",
    notes: "Optional direct Anthropic key.",
    docsUrl: "https://console.anthropic.com/settings/keys",
  },
  CUSTOM: {
    label: "Custom",
    notes: "Any OpenAI-compatible base URL + key.",
  },
};
