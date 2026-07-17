"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* ────────────────────────────────────────────────────────────────────────
 * Types — mirrors the shapes produced by the engine + stored in Prisma
 * ──────────────────────────────────────────────────────────────────────── */

export interface StageInfo {
  name: string;
  status: "pending" | "active" | "completed" | "error" | "paused";
  count?: number;
  meta?: Record<string, unknown>;
  timestamp?: string;
}

export interface AlphaRecord {
  id: string;
  expression: string;
  brainAlphaId?: string | null;
  status: string;
  source?: string; // template | llm | mutation | refine | inject | random
  metrics?: { sharpe?: number; fitness?: number; turnover?: number };
  checks?: Record<string, { result: string; value?: number; limit?: number }>;
  settings?: Record<string, unknown>;
  hash?: string;
  astFingerprint?: string;
  lineageParentId?: string | null;
  createdAt: string;
}

export interface RefineTrackInfo {
  id: string;
  expression: string;
  syntaxBudgetUsed: number;
  syntaxBudgetTotal: number;
  metricBudgetUsed: number;
  metricBudgetTotal: number;
  priority: number;
  abandoned: boolean;
  abandonReason?: string;
  distanceHistory: number[];
}

export interface CorrelationInfo {
  hashDupes: number;
  fpDupes: number;
  nearDupes: number;
  platformCorrelations: {
    alphaId: string;
    selfCorr?: number;
    prodCorr?: number;
    pnlCorr?: number;
  }[];
}

export interface QuotaPoint {
  remaining: number;
  limit?: number;
  timestamp: string;
}

export interface GenerationInfo {
  templateCount: number;
  llmCount: number;
  llmMultiStrandCount: number;
  mutationCount: number;
  randomCount: number;
  injectCount: number;
  refineCount: number;
  llmModel?: string;
  llmProvider?: string;
  fieldsUsed?: string[];
  templatesUsed?: string[];
  mode?: string;
  modeExplicit?: boolean;
}

export interface LlmStatus {
  mode: string | null;
  modeExplicit: boolean | null;
  totalCalls: number;
  totalOk: number;
  totalFailed: number;
  lastCallAt: string | null;
  lastOk: boolean | null;
  lastError: string | null;
  lastErrorType: string | null;
  lastLatencyMs: number | null;
  lastModel: string | null;
  paused: boolean;
  pauseMessage: string | null;
  degraded: boolean;
  degradedMessage: string | null;
}

export interface PipelineEventInfo {
  id: string;
  kind: string;
  level: "info" | "warn" | "error" | string;
  message: string | null;
  meta: Record<string, unknown> | null;
  createdAt: string;
}

export interface PipelineMetrics {
  candidatesGenerated: number;
  simulated: number;
  passed: number;
  failed: number;
  submitted: number;
  refined: number;
  abandoned: number;
  losersMarked: number;
  quotaPaused: boolean;
  passRate: number;
  errors: string[];
}

export interface RunConfig {
  settings?: Record<string, unknown>;
  maxSimulations?: number;
  generationMethods?: string[];
  correlationThreshold?: number;
  llmProvider?: string;
  llmModel?: string;
  systemPrompt?: string;
  userPromptTemplate?: string;
}

export interface TelemetryState {
  runId: string;
  runStatus: string;
  progressPercent: number;
  progressMessage: string;
  config: RunConfig;
  stages: StageInfo[];
  alphas: AlphaRecord[];
  metrics: PipelineMetrics;
  generation: GenerationInfo;
  llmStatus: LlmStatus;
  events: PipelineEventInfo[];
  refineTracks: RefineTrackInfo[];
  correlation: CorrelationInfo;
  quotaTimeline: QuotaPoint[];
  checkFailDistribution: Record<string, number>;
  // sparkline ring buffers
  metricsHistory: {
    timestamp: string;
    simulated: number;
    passed: number;
    submitted: number;
    passRate: number;
  }[];
  sharpeValues: number[];
  fitnessValues: number[];
  turnoverValues: number[];
  loading: boolean;
  error: string | null;
}

const EMPTY_STATE: TelemetryState = {
  runId: "",
  runStatus: "PENDING",
  progressPercent: 0,
  progressMessage: "",
  config: {},
  stages: [],
  alphas: [],
  metrics: {
    candidatesGenerated: 0,
    simulated: 0,
    passed: 0,
    failed: 0,
    submitted: 0,
    refined: 0,
    abandoned: 0,
    losersMarked: 0,
    quotaPaused: false,
    passRate: 0,
    errors: [],
  },
  generation: {
    templateCount: 0,
    llmCount: 0,
    llmMultiStrandCount: 0,
    mutationCount: 0,
    randomCount: 0,
    injectCount: 0,
    refineCount: 0,
  },
  llmStatus: {
    mode: null,
    modeExplicit: null,
    totalCalls: 0,
    totalOk: 0,
    totalFailed: 0,
    lastCallAt: null,
    lastOk: null,
    lastError: null,
    lastErrorType: null,
    lastLatencyMs: null,
    lastModel: null,
    paused: false,
    pauseMessage: null,
    degraded: false,
    degradedMessage: null,
  },
  events: [],
  refineTracks: [],
  correlation: { hashDupes: 0, fpDupes: 0, nearDupes: 0, platformCorrelations: [] },
  quotaTimeline: [],
  checkFailDistribution: {},
  metricsHistory: [],
  sharpeValues: [],
  fitnessValues: [],
  turnoverValues: [],
  loading: true,
  error: null,
};

/* ────────────────────────────────────────────────────────────────────────
 * Pipeline stages in order
 * ──────────────────────────────────────────────────────────────────────── */


function inferStages(run: Record<string, unknown>, jobMeta: Record<string, unknown>[]): StageInfo[] {
  const runStatus = String(run.status ?? "PENDING");
  const stageNames = ["AUTH", "GENERATE", "DEDUPE", "SIMULATE", "SCORE", "REFINE", "CORR GATE", "SUBMIT"];
  const stageKeys = ["auth", "generate", "dedupe", "simulate", "alpha", "refine", "submit", "done"];

  // Find highest reached stage from job progress meta
  let highestIdx = -1;
  const stageCounts: Record<string, number> = {};

  for (const meta of jobMeta) {
    const stage = String(meta.stage ?? "").toLowerCase();
    const idx = stageKeys.indexOf(stage);
    if (idx > highestIdx) highestIdx = idx;
    if (meta.count !== undefined) stageCounts[stage] = Number(meta.count);
    if (meta.batch_size !== undefined) stageCounts[stage] = Number(meta.batch_size);
    if (meta.passed !== undefined) stageCounts["submit"] = Number(meta.passed);
  }

  return stageNames.map((name, i) => {
    const key = stageKeys[i] ?? "";
    let status: StageInfo["status"] = "pending";
    if (runStatus === "COMPLETED" || runStatus === "KILLED") {
      status = i <= highestIdx ? "completed" : "pending";
    } else if (runStatus === "FAILED") {
      status = i < highestIdx ? "completed" : i === highestIdx ? "error" : "pending";
    } else if (runStatus === "PAUSED") {
      status = i < highestIdx ? "completed" : i === highestIdx ? "paused" : "pending";
    } else if (runStatus === "RUNNING") {
      status = i < highestIdx ? "completed" : i === highestIdx ? "active" : "pending";
    }
    return { name, status, count: stageCounts[key] };
  });
}

/* ────────────────────────────────────────────────────────────────────────
 * Hook
 * ──────────────────────────────────────────────────────────────────────── */

export function usePipelineTelemetry(runId: string | null) {
  const [state, setState] = useState<TelemetryState>(EMPTY_STATE);
  const historyRef = useRef<TelemetryState["metricsHistory"]>([]);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchTelemetry = useCallback(async () => {
    if (!runId) return;
    try {
      const res = await fetch(`/api/pipeline/${runId}/telemetry`);
      if (!res.ok) {
        setState((s) => ({ ...s, loading: false, error: `HTTP ${res.status}` }));
        return;
      }
      const data = await res.json();
      const run = data.run ?? {};
      const alphas: AlphaRecord[] = (data.alphas ?? []).map((a: Record<string, unknown>) => ({
        id: String(a.id ?? ""),
        expression: String(a.expression ?? ""),
        brainAlphaId: a.brainAlphaId as string | null,
        status: String(a.status ?? "DRAFT"),
        source: inferSource(a),
        metrics: a.metrics as AlphaRecord["metrics"],
        checks: a.checks as AlphaRecord["checks"],
        settings: a.settings as Record<string, unknown>,
        hash: a.hash as string | undefined,
        astFingerprint: a.astFingerprint as string | undefined,
        lineageParentId: a.lineageParentId as string | null | undefined,
        createdAt: String(a.createdAt ?? ""),
      }));

      const passCount = alphas.filter((a) => a.status === "PASSED" || a.status === "SUBMITTED").length;
      const failCount = alphas.filter((a) => a.status === "FAILED" || a.status === "ERROR").length;
      const simCount = alphas.length;
      const submittedCount = alphas.filter((a) => a.status === "SUBMITTED").length;

      // Check failure distribution
      const checkDist: Record<string, number> = {};
      for (const a of alphas) {
        if (a.checks) {
          for (const [name, check] of Object.entries(a.checks)) {
            if (check && typeof check === "object" && "result" in check && check.result === "FAIL") {
              checkDist[name] = (checkDist[name] ?? 0) + 1;
            }
          }
        }
      }

      // Source counts
      const sourceCounts = {
        templateCount: 0,
        llmCount: 0,
        llmMultiStrandCount: 0,
        mutationCount: 0,
        randomCount: 0,
        injectCount: 0,
        refineCount: 0,
      };
      for (const a of alphas) {
        const src = (a.source ?? "template").toLowerCase();
        if (src === "template") sourceCounts.templateCount++;
        else if (src === "llm") sourceCounts.llmCount++;
        else if (src === "llm_multi_strand") {
          sourceCounts.llmCount++;
          sourceCounts.llmMultiStrandCount++;
        } else if (src === "mutation") sourceCounts.mutationCount++;
        else if (src === "random") sourceCounts.randomCount++;
        else if (src === "inject") sourceCounts.injectCount++;
        else if (src === "refine") sourceCounts.refineCount++;
      }

      // Metric value arrays (for sparklines)
      const sharpes: number[] = [];
      const fitnesses: number[] = [];
      const turnovers: number[] = [];
      for (const a of alphas) {
        if (a.metrics?.sharpe != null) sharpes.push(Number(a.metrics.sharpe));
        if (a.metrics?.fitness != null) fitnesses.push(Number(a.metrics.fitness));
        if (a.metrics?.turnover != null) turnovers.push(Number(a.metrics.turnover));
      }

      // Job progress meta for stage inference
      const jobMetas: Record<string, unknown>[] = (data.jobMetas ?? []) as Record<string, unknown>[];

      // Config
      const config: RunConfig = typeof run.config === "object" && run.config ? run.config as RunConfig : {};

      // Quota timeline
      const quotaTimeline: QuotaPoint[] = (data.quotaSnapshots ?? []).map((q: Record<string, unknown>) => ({
        remaining: Number(q.remaining ?? 0),
        limit: q.limit != null ? Number(q.limit) : undefined,
        timestamp: String(q.createdAt ?? ""),
      }));

      // Refine tracks from job result
      const refineTracks: RefineTrackInfo[] = (data.refineTracks ?? []) as RefineTrackInfo[];

      // Correlation info
      const correlation: CorrelationInfo = data.correlation ?? { hashDupes: 0, fpDupes: 0, nearDupes: 0, platformCorrelations: [] };

      // LLM activity — real call-by-call status, not a static enabled flag
      const llmStatus: LlmStatus = data.llmStatus ?? EMPTY_STATE.llmStatus;
      const events: PipelineEventInfo[] = (data.events ?? []) as PipelineEventInfo[];
      const generationSummary = (data.generation ?? {}) as Record<string, unknown>;

      // Metrics history ring buffer (max 60 pts)
      const now = new Date().toISOString();
      const historyPt = {
        timestamp: now,
        simulated: simCount,
        passed: passCount,
        submitted: submittedCount,
        passRate: simCount > 0 ? (passCount / simCount) * 100 : 0,
      };
      historyRef.current = [...historyRef.current.slice(-59), historyPt];

      setState({
        runId,
        runStatus: String(run.status ?? "PENDING"),
        progressPercent: Number(run.progressPercent ?? 0),
        progressMessage: String(run.progressMessage ?? ""),
        config,
        stages: inferStages(run, jobMetas),
        alphas,
        metrics: {
          candidatesGenerated: Number(data.candidatesGenerated ?? alphas.length),
          simulated: simCount,
          passed: passCount,
          failed: failCount,
          submitted: submittedCount,
          refined: sourceCounts.refineCount,
          abandoned: Number(data.abandoned ?? 0),
          losersMarked: Number(data.losersMarked ?? 0),
          quotaPaused: Boolean(data.quotaPaused),
          passRate: simCount > 0 ? (passCount / simCount) * 100 : 0,
          errors: (data.errors ?? []) as string[],
        },
        generation: {
          ...sourceCounts,
          llmModel: config.llmModel,
          llmProvider: config.llmProvider,
          mode: (generationSummary.mode as string) ?? llmStatus.mode ?? undefined,
          modeExplicit: (generationSummary.modeExplicit as boolean) ?? llmStatus.modeExplicit ?? undefined,
        },
        llmStatus,
        events,
        refineTracks,
        correlation,
        quotaTimeline,
        checkFailDistribution: checkDist,
        metricsHistory: historyRef.current,
        sharpeValues: sharpes,
        fitnessValues: fitnesses,
        turnoverValues: turnovers,
        loading: false,
        error: null,
      });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err instanceof Error ? err.message : "Fetch failed" }));
    }
  }, [runId]);

  useEffect(() => {
    if (!runId) {
      setState(EMPTY_STATE);
      return;
    }
    setState((s) => ({ ...s, loading: true, runId }));
    fetchTelemetry();

    // Dynamic poll interval based on status
    function startPolling() {
      if (intervalRef.current) clearInterval(intervalRef.current);
      intervalRef.current = setInterval(() => {
        setState((s) => {
          const isTerminal = ["COMPLETED", "FAILED", "KILLED"].includes(s.runStatus);
          if (isTerminal && intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
          }
          return s;
        });
        fetchTelemetry();
      }, 2500);
    }

    startPolling();
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [runId, fetchTelemetry]);

  return state;
}

/* ────────────────────────────────────────────────────────────────────────
 * Helpers
 * ──────────────────────────────────────────────────────────────────────── */

function inferSource(alpha: Record<string, unknown>): string {
  // Try to get source from settings meta or hash pattern
  if (alpha.settings && typeof alpha.settings === "object") {
    const s = alpha.settings as Record<string, unknown>;
    if (s.source) return String(s.source);
  }
  // Infer from lineage
  if (alpha.lineageParentId) return "refine";
  return "template";
}
