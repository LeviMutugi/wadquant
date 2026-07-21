"use client";

import { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { AlertTriangle } from "lucide-react";
import { PipelineCommandCenter } from "@/components/viz/pipeline-command-center";
import { PipelineRunConfig, PROVIDER_MODELS, type GenerationMode, type KnowledgeDocSummary } from "@/components/pipeline-run-config";
import { PipelinePromptPlayground } from "@/components/pipeline-prompt-playground";

type Run = {
  id: string;
  status: string;
  progressPercent: number | null;
  progressMessage: string | null;
  autoSubmit: boolean;
  reviewBeforeSubmit: boolean;
  paused: boolean;
  error: string | null;
  createdAt: string;
};

type LlmKey = {
  id: string;
  provider: string;
  label: string | null;
};

export function PipelineConsole() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [region, setRegion] = useState("USA");
  const [universe, setUniverse] = useState("TOP3000");
  const [delay, setDelay] = useState("1");
  const [decay, setDecay] = useState("0");
  const [neutralization, setNeutralization] = useState("INDUSTRY");
  const [language, setLanguage] = useState<"FASTEXPR" | "SUPER">("FASTEXPR");
  const [inject, setInject] = useState("");
  const [autoSubmit, setAutoSubmit] = useState(false);
  const [reviewBeforeSubmit, setReviewBeforeSubmit] = useState(false);
  const [maxSims, setMaxSims] = useState("100");
  const [loading, setLoading] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  /* --- Key availability & selection states --- */
  const [storedKeys, setStoredKeys] = useState<LlmKey[]>([]);
  const [generationMode, setGenerationMode] = useState<GenerationMode>("COMBINATORIAL");
  const [selectedProvider, setSelectedProvider] = useState("");
  const [llmModel, setLlmModel] = useState("");
  const [customModel, setCustomModel] = useState("");

  /* --- Knowledge base states --- */
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDocSummary[]>([]);
  const [useKnowledgeBase, setUseKnowledgeBase] = useState(false);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);

  /* --- Prompt Engineering Playground states --- */
  const [systemPrompt, setSystemPrompt] = useState(
    "You are a quantitative researcher writing WorldQuant BRAIN FASTEXPR alphas.\nReturn ONLY a JSON array of expression strings. No markdown."
  );
  const [userPromptTemplate, setUserPromptTemplate] = useState(
    "Propose {n} diverse REGULAR FASTEXPR alpha expressions for region={region}.\nPrefer fields from: {fields}.\nUse operators like ts_delta, ts_rank, ts_zscore, group_rank, rank.\n{feedback}"
  );
  const [activePreset, setActivePreset] = useState("Default Quant");

  /* --- Settings Tab Navigation --- */
  const [activeTab, setActiveTab] = useState<"params" | "llm">("params");

  const loadKeys = useCallback(async () => {
    try {
      const res = await fetch("/api/llm-keys");
      if (res.ok) {
        const data = await res.json();
        setStoredKeys(data.keys || []);
        if (data.keys && data.keys.length > 0) {
          setGenerationMode("HYBRID");
          const firstKey = data.keys[0];
          setSelectedProvider(firstKey.provider);
          if (firstKey.provider === "CUSTOM") {
            setLlmModel("custom");
          } else {
            const models = PROVIDER_MODELS[firstKey.provider] || [];
            setLlmModel(models[0]?.value ?? "");
          }
        }
      }
    } catch (err) {
      console.error("Failed to load LLM keys:", err);
    }
  }, []);

  const loadKnowledgeDocs = useCallback(async () => {
    try {
      const res = await fetch("/api/knowledge");
      if (res.ok) {
        const data = await res.json();
        setKnowledgeDocs(data.docs || []);
      }
    } catch (err) {
      console.error("Failed to load knowledge docs:", err);
    }
  }, []);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/pipeline");
    if (res.ok) {
      const data = await res.json();
      setRuns(data.runs);
      if (!activeId && data.runs[0]) setActiveId(data.runs[0].id);
    }
  }, [activeId]);

  useEffect(() => {
    loadKeys();
    loadKnowledgeDocs();
    refresh();
  }, [loadKeys, loadKnowledgeDocs, refresh]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [activeId, refresh]);

  async function startRun() {
    const llmEnabled = generationMode !== "COMBINATORIAL";
    if (llmEnabled && storedKeys.length === 0) {
      toast.error(`${generationMode === "LLM" ? "LLM-only" : "Hybrid"} mode requires an LLM key. Configure one or switch to Combinatorial mode.`);
      return;
    }

    setLoading(true);
    try {
      const injectExpressions = inject
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);

      const generationMethods =
        generationMode === "COMBINATORIAL" ? ["TEMPLATE"] : generationMode === "LLM" ? ["LLM"] : ["TEMPLATE", "LLM"];

      const finalModel = selectedProvider === "CUSTOM" ? customModel : llmModel;

      const res = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          autoSubmit,
          reviewBeforeSubmit,
          autonomyMode: autoSubmit ? "AUTO" : "ASSISTED",
          config: {
            settings: {
              instrumentType: "EQUITY",
              region,
              universe,
              delay: Number(delay) as 0 | 1,
              decay: Number(decay),
              neutralization,
              language,
            },
            maxSimulations: Number(maxSims),
            llmProvider: llmEnabled ? selectedProvider : undefined,
            llmModel: llmEnabled ? finalModel : undefined,
            systemPrompt: llmEnabled ? systemPrompt : undefined,
            userPromptTemplate: llmEnabled ? userPromptTemplate : undefined,
            knowledgeDocIds: llmEnabled && useKnowledgeBase ? selectedDocIds : undefined,
            paceToLimitMinusOne: true,
            generationMethods,
            injectExpressions,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start");
      toast.success("Pipeline started");
      setActiveId(data.run.id);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Start failed");
    } finally {
      setLoading(false);
    }
  }

  async function control(id: string, action: "pause" | "resume" | "kill") {
    const res = await fetch(`/api/pipeline/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) {
      toast.error("Action failed");
      return;
    }
    toast.success(action);
    await refresh();
  }

  async function toggleReview(id: string, value: boolean) {
    await fetch(`/api/pipeline/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewBeforeSubmit: value }),
    });
    await refresh();
  }

  function toggleUseKnowledgeBase(v: boolean) {
    setUseKnowledgeBase(v);
    // Default to "everything ready" on first enable so the toggle alone is enough;
    // users can still deselect individual docs afterward.
    if (v && selectedDocIds.length === 0) {
      setSelectedDocIds(knowledgeDocs.filter((d) => d.status === "READY").map((d) => d.id));
    }
  }

  const active = runs.find((r) => r.id === activeId) ?? runs[0];

  return (
    <div className="space-y-6">
      <div className="rounded-sm border border-amber-800/40 bg-amber-950/20 px-4 py-3 text-xs text-amber-200">
        Auto-submit is <strong>ON</strong> by default. Simulations are paced to <strong>limit−1</strong>. Enable
        review-before-submit to gate submissions.
      </div>

      <PipelineRunConfig
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        language={language}
        setLanguage={setLanguage}
        region={region}
        setRegion={setRegion}
        universe={universe}
        setUniverse={setUniverse}
        delay={delay}
        setDelay={setDelay}
        decay={decay}
        setDecay={setDecay}
        neutralization={neutralization}
        setNeutralization={setNeutralization}
        maxSims={maxSims}
        setMaxSims={setMaxSims}
        autoSubmit={autoSubmit}
        setAutoSubmit={setAutoSubmit}
        reviewBeforeSubmit={reviewBeforeSubmit}
        setReviewBeforeSubmit={setReviewBeforeSubmit}
        generationMode={generationMode}
        setGenerationMode={setGenerationMode}
        storedKeys={storedKeys}
        selectedProvider={selectedProvider}
        setSelectedProvider={setSelectedProvider}
        llmModel={llmModel}
        setLlmModel={setLlmModel}
        customModel={customModel}
        setCustomModel={setCustomModel}
        knowledgeDocs={knowledgeDocs}
        useKnowledgeBase={useKnowledgeBase}
        setUseKnowledgeBase={toggleUseKnowledgeBase}
        selectedDocIds={selectedDocIds}
        setSelectedDocIds={setSelectedDocIds}
        inject={inject}
        setInject={setInject}
        startRun={startRun}
        loading={loading}
      />

      {generationMode !== "COMBINATORIAL" && (
        <PipelinePromptPlayground
          systemPrompt={systemPrompt}
          setSystemPrompt={setSystemPrompt}
          userPromptTemplate={userPromptTemplate}
          setUserPromptTemplate={setUserPromptTemplate}
          activePreset={activePreset}
          setActivePreset={setActivePreset}
        />
      )}

      {active && (
        <Panel
          title="Active run telemetry"
          description="Real-time multi-stage pipeline command center."
          action={
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => control(active.id, "pause")}>
                Pause
              </Button>
              <Button size="sm" variant="secondary" onClick={() => control(active.id, "resume")}>
                Resume
              </Button>
              <Button size="sm" variant="danger" onClick={() => control(active.id, "kill")}>
                Kill
              </Button>
            </div>
          }
        >
          {/* Biometric Warning banner */}
          {((active.status === "PAUSED" && active.error?.includes("BRAIN persona authentication required")) ||
            (active.status === "RUNNING" && active.progressMessage?.includes("BRAIN persona authentication required"))) && (
            <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-4 mb-4 animate-in fade-in zoom-in duration-300">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-500 mt-0.5" />
                <div className="flex-1">
                  <h4 className="text-sm font-semibold text-amber-500">Biometric scan needed for this run</h4>
                  <p className="mt-1 text-xs text-amber-200/80 leading-relaxed">
                    WorldQuant BRAIN needs a face scan to verify this pipeline session before it can
                    continue. This is a one-time check per session — it wasn&apos;t required when you
                    saved credentials in Brain Connect.
                  </p>
                  <ol className="mt-3 list-decimal space-y-1 pl-4 text-xs text-amber-200/70">
                    <li>Click <strong>Open Biometric Scan</strong> and complete it in the new tab.</li>
                    <li>Come back here and click <strong>Resume Pipeline</strong> to continue exactly where it left off.</li>
                  </ol>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <Button
                      size="sm"
                      variant="warning"
                      onClick={() => {
                        const urlMatch = (active.error || active.progressMessage)?.match(/Open:\s*(https:\/\/[^\s]+)/);
                        if (urlMatch && urlMatch[1]) {
                          window.open(urlMatch[1], "_blank", "noopener,noreferrer");
                        } else {
                          toast.error("Could not find the biometric URL in the error message");
                        }
                      }}
                    >
                      Open Biometric Scan
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => control(active.id, "resume")}>
                      Resume Pipeline
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Generic Error banner */}
          {active.status === "FAILED" && active.error && !active.error.includes("BRAIN persona authentication required") && (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 p-4 mb-4 animate-in fade-in zoom-in duration-300">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-red-500 mt-0.5" />
                <div className="flex-1">
                  <h4 className="text-sm font-semibold text-red-500">Pipeline Failed</h4>
                  <p className="mt-1 text-xs text-red-200/80 leading-relaxed font-mono whitespace-pre-wrap">
                    {active.error}
                  </p>
                  {active.error.includes("Incorrect email or password") && (
                    <div className="mt-3 rounded bg-red-950/50 p-3 border border-red-900/50 text-[11px] text-red-300/80">
                      <strong>Tip:</strong> WorldQuant rejected your credentials. Check for trailing spaces in your password or special characters. Update them in the <strong>Brain Connect</strong> tab.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Review before submit toggle for active run */}
          <div className="flex items-center justify-between border border-slate-800 px-3 py-2 rounded mb-4 bg-slate-950/20">
            <span className="text-xs text-slate-400">Review before submit (this run)</span>
            <Switch
              checked={active.reviewBeforeSubmit}
              onCheckedChange={(v) => toggleReview(active.id, v)}
            />
          </div>

          {/* Visualization Command Center */}
          <PipelineCommandCenter runId={active.id} />
        </Panel>
      )}

      {/* History */}
      <Panel title="Run history">
        <ul className="divide-y divide-slate-800">
          {runs.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="flex w-full items-center justify-between py-2 text-left text-sm hover:bg-slate-900/50"
                onClick={() => setActiveId(r.id)}
              >
                <span className="font-mono text-xs text-slate-400">
                  {new Date(r.createdAt).toLocaleString()}
                </span>
                <Badge variant="muted">{r.status}</Badge>
              </button>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
