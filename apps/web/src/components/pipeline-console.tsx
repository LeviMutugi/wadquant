"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { InfoTip } from "@/components/ui/info-tip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { KeyRound, Sparkles, Sliders, AlertTriangle, FileCode } from "lucide-react";
import Link from "next/link";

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

type Simulation = {
  id: string;
  status: string;
  createdAt: string;
  alpha?: {
    expression: string;
    metrics?: Record<string, unknown>;
    status: string;
  };
};

const REGIONS = ["USA", "EUR", "ASI", "GLB", "CHN", "IND", "KOR", "TWN", "JPN", "AMR"];

const PROVIDER_MODELS: Record<string, { value: string; label: string }[]> = {
  OPENROUTER: [
    { value: "deepseek/deepseek-chat", label: "DeepSeek Chat (V3)" },
    { value: "deepseek/deepseek-reasoner", label: "DeepSeek Reasoner (R1)" },
    { value: "openai/gpt-4o", label: "GPT-4o" },
    { value: "openai/gpt-4o-mini", label: "GPT-4o Mini" },
    { value: "anthropic/claude-3.5-sonnet", label: "Claude 3.5 Sonnet" },
    { value: "anthropic/claude-3.5-haiku", label: "Claude 3.5 Haiku" },
    { value: "google/gemini-2.5-pro", label: "Gemini 2.5 Pro" },
    { value: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash" },
  ],
  GOOGLE_AI_STUDIO: [
    { value: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
    { value: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
    { value: "gemini-1.5-pro", label: "Gemini 1.5 Pro" },
    { value: "gemini-1.5-flash", label: "Gemini 1.5 Flash" },
  ],
  NVIDIA_NIM: [
    // 1. General & Reasoning LLMs
    // GLM Series
    { value: "thudm/glm-5.2", label: "GLM 5.2 (General & Reasoning)" },
    { value: "thudm/glm-5.1", label: "GLM 5.1 (General & Reasoning)" },
    { value: "thudm/glm-4-9b-chat", label: "GLM 4 9B Chat" },
    // DeepSeek Series
    { value: "deepseek-ai/deepseek-v4-pro", label: "DeepSeek V4 Pro" },
    { value: "deepseek-ai/deepseek-v4-flash", label: "DeepSeek V4 Flash" },
    { value: "deepseek-ai/deepseek-r1", label: "DeepSeek R1" },
    // Nemotron Series
    { value: "nvidia/nemotron-3-ultra-550b-a55b", label: "Nemotron 3 Ultra 550B" },
    { value: "nvidia/nemotron-3-70b-chat", label: "Nemotron 3 70B Chat" },
    { value: "nvidia/nemotron-3-8b-chat", label: "Nemotron 3 8B Chat" },
    // Mistral AI Series
    { value: "mistralai/mistral-medium-3.5-128b", label: "Mistral Medium 3.5 128B" },
    { value: "mistralai/mistral-large-2", label: "Mistral Large 2" },
    { value: "mistralai/mistral-7b-instruct-v0.3", label: "Mistral 7B Instruct v0.3" },
    { value: "mistralai/mixtral-8x22b-instruct-v0.1", label: "Mixtral 8x22B Instruct" },
    { value: "mistralai/mixtral-8x7b-instruct-v0.1", label: "Mixtral 8x7B Instruct" },
    { value: "mistralai/codestral-22b", label: "Codestral 22B" },
    // Meta Llama Series
    { value: "meta/llama-3.3-70b-instruct", label: "Llama 3.3 70B Instruct" },
    { value: "meta/llama-3.1-405b-instruct", label: "Llama 3.1 405B Instruct" },
    { value: "meta/llama-3.1-70b-instruct", label: "Llama 3.1 70B Instruct" },
    { value: "meta/llama-3.1-8b-instruct", label: "Llama 3.1 8B Instruct" },
    { value: "meta/llama-3-70b-instruct", label: "Llama 3 70B Instruct" },
    { value: "meta/llama-3-8b-instruct", label: "Llama 3 8B Instruct" },
    { value: "meta/llama-2-70b-chat", label: "Llama 2 70B Chat" },
    // Google Gemma Series
    { value: "google/diffusiongemma-26b-a4b-it", label: "DiffusionGemma 26B" },
    { value: "google/gemma-2-27b-it", label: "Gemma 2 27B IT" },
    { value: "google/gemma-2-9b-it", label: "Gemma 2 9B IT" },
    { value: "google/gemma-7b-it", label: "Gemma 7B IT" },
    { value: "google/code-gemma-7b", label: "Code Gemma 7B" },
    { value: "google/recurrentgemma-2b", label: "RecurrentGemma 2B" },
    // Microsoft Phi Series
    { value: "microsoft/phi-3.5-moe-instruct", label: "Phi 3.5 MoE Instruct" },
    { value: "microsoft/phi-3.5-vision-instruct", label: "Phi 3.5 Vision Instruct" },
    { value: "microsoft/phi-3-medium-128k-instruct", label: "Phi 3 Medium 128K" },
    { value: "microsoft/phi-3-small-128k-instruct", label: "Phi 3 Small 128K" },
    { value: "microsoft/phi-3-mini-128k-instruct", label: "Phi 3 Mini 128K" },
    // Qwen Series
    { value: "qwen/qwen-2.5-72b-instruct", label: "Qwen 2.5 72B Instruct" },
    { value: "qwen/qwen-2.5-14b-instruct", label: "Qwen 2.5 14B Instruct" },
    { value: "qwen/qwen-2.5-7b-instruct", label: "Qwen 2.5 7B Instruct" },
    { value: "qwen/qwen-2-72b-instruct", label: "Qwen 2 72B Instruct" },

    // 2. Coding & Agentic AI
    { value: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", label: "Nemotron 3 Nano Omni 30B (Reasoning)" },
    { value: "step-ai/step-3.7-flash", label: "Step 3.7 Flash" },
    { value: "minimaxai/minimax-m3", label: "MiniMax M3" },
    { value: "minimaxai/minimax-m2.7", label: "MiniMax M2.7" },
    { value: "meta/llama-3-code-70b", label: "Llama 3 Code 70B" },
    { value: "meta/llama-3-code-8b", label: "Llama 3 Code 8B" },
  ],
  DEEPSEEK: [
    { value: "deepseek-chat", label: "DeepSeek V3 (Chat)" },
    { value: "deepseek-reasoner", label: "DeepSeek R1 (Reasoner)" },
  ],
  MINIMAX: [
    { value: "abab6.5s-chat", label: "MiniMax abab6.5s" },
  ],
  OPENAI: [
    { value: "gpt-4o", label: "GPT-4o" },
    { value: "gpt-4o-mini", label: "GPT-4o Mini" },
    { value: "o1", label: "o1" },
    { value: "o1-mini", label: "o1 Mini" },
    { value: "o1-preview", label: "o1 Preview" },
    { value: "o3-mini", label: "o3 Mini" },
  ],
  ANTHROPIC: [
    { value: "claude-3-7-sonnet-20250219", label: "Claude 3.7 Sonnet" },
    { value: "claude-3-7-haiku-20250219", label: "Claude 3.7 Haiku" },
    { value: "claude-3-5-sonnet-20241022", label: "Claude 3.5 Sonnet" },
    { value: "claude-3-5-haiku-20241022", label: "Claude 3.5 Haiku" },
    { value: "claude-3-opus-20240229", label: "Claude 3 Opus" },
  ],
};

const PROMPT_PRESETS = [
  {
    name: "Default Quant",
    system: "You are a quantitative researcher writing WorldQuant BRAIN FASTEXPR alphas.\nReturn ONLY a JSON array of expression strings. No markdown.",
    user: "Propose {n} diverse REGULAR FASTEXPR alpha expressions for region={region}.\nPrefer fields from: {fields}.\nUse operators like ts_delta, ts_rank, ts_zscore, group_rank, rank.\n{feedback}"
  },
  {
    name: "Momentum Seeker",
    system: "You are an expert quantitative analyst specializing in momentum trading strategies.\nGenerate high-quality mathematical signals in WorldQuant BRAIN syntax.\nReturn ONLY a JSON array of expression strings.",
    user: "Create {n} trend-following alpha signals for region={region}.\nInput fields available: {fields}.\nUtilize trend metrics, delta changes, and rolling ranks (e.g. ts_rank(ts_delta(field, 10), 20)).\n{feedback}"
  },
  {
    name: "Mean Reversion",
    system: "You are a quant trader focusing on short-term mean reversion and statistical arbitrage.\nProduce signals exploiting asset price divergence and extremes.\nReturn ONLY a JSON array of expressions.",
    user: "Generate {n} mean-reverting alpha formulas for region={region}.\nInput fields: {fields}.\nFocus on z-scores, industry group ranking, and relative value metrics (e.g. group_neutralize(ts_zscore(field, 20), subindustry)).\n{feedback}"
  }
];

export function PipelineConsole() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [simulations, setSimulations] = useState<Simulation[]>([]);
  const [region, setRegion] = useState("USA");
  const [universe, setUniverse] = useState("TOP3000");
  const [delay, setDelay] = useState("1");
  const [decay, setDecay] = useState("0");
  const [neutralization, setNeutralization] = useState("INDUSTRY");
  const [language, setLanguage] = useState<"FASTEXPR" | "SUPER">("FASTEXPR");
  const [inject, setInject] = useState("");
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [reviewBeforeSubmit, setReviewBeforeSubmit] = useState(false);
  const [maxSims, setMaxSims] = useState("100");
  const [loading, setLoading] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  /* --- Key availability & selection states --- */
  const [storedKeys, setStoredKeys] = useState<LlmKey[]>([]);
  const [enableLlm, setEnableLlm] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState("");
  const [llmModel, setLlmModel] = useState("");
  const [customModel, setCustomModel] = useState("");

  /* --- Prompt Engineering Playground states --- */
  const [systemPrompt, setSystemPrompt] = useState(PROMPT_PRESETS[0].system);
  const [userPromptTemplate, setUserPromptTemplate] = useState(PROMPT_PRESETS[0].user);
  const [activePreset, setActivePreset] = useState("Default Quant");

  /* --- Settings Tab Navigation --- */
  const [activeTab, setActiveTab] = useState<"params" | "llm">("params");

  async function loadKeys() {
    try {
      const res = await fetch("/api/llm-keys");
      if (res.ok) {
        const data = await res.json();
        setStoredKeys(data.keys || []);
        if (data.keys && data.keys.length > 0) {
          setEnableLlm(true);
          const firstKey = data.keys[0];
          setSelectedProvider(firstKey.provider);
          
          const models = PROVIDER_MODELS[firstKey.provider] || [];
          if (models.length > 0) {
            setLlmModel(models[0].value);
          } else {
            setSelectedProvider("CUSTOM");
            setLlmModel("custom");
          }
        }
      }
    } catch (err) {
      console.error("Failed to load LLM keys:", err);
    }
  }

  async function refresh() {
    const res = await fetch("/api/pipeline");
    if (res.ok) {
      const data = await res.json();
      setRuns(data.runs);
      if (!activeId && data.runs[0]) setActiveId(data.runs[0].id);
    }
  }

  // Fetch detail for activeId (which includes simulations)
  async function refreshDetail(id: string) {
    if (!id) return;
    const detailRes = await fetch(`/api/pipeline/${id}`);
    if (detailRes.ok) {
      const detailData = await detailRes.json();
      setSimulations(detailData.simulations || []);
    }
  }

  useEffect(() => {
    loadKeys();
    refresh();
  }, []);

  useEffect(() => {
    refresh();
    if (activeId) refreshDetail(activeId);
    const t = setInterval(() => {
      refresh();
      if (activeId) refreshDetail(activeId);
    }, 4000);
    return () => clearInterval(t);
  }, [activeId]);

  /* Update model options when provider changes */
  function handleProviderChange(prov: string) {
    setSelectedProvider(prov);
    if (prov === "CUSTOM") {
      setLlmModel("custom");
      setCustomModel("");
    } else {
      const models = PROVIDER_MODELS[prov] || [];
      if (models.length > 0) {
        setLlmModel(models[0].value);
      }
    }
  }

  function handlePresetChange(presetName: string) {
    setActivePreset(presetName);
    const preset = PROMPT_PRESETS.find(p => p.name === presetName);
    if (preset) {
      setSystemPrompt(preset.system);
      setUserPromptTemplate(preset.user);
    }
  }

  async function startRun() {
    setLoading(true);
    try {
      const injectExpressions = inject
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      
      const generationMethods = ["TEMPLATE"];
      if (enableLlm) {
        generationMethods.push("LLM");
      }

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
            llmProvider: enableLlm ? selectedProvider : undefined,
            llmModel: enableLlm ? finalModel : undefined,
            systemPrompt: enableLlm ? systemPrompt : undefined,
            userPromptTemplate: enableLlm ? userPromptTemplate : undefined,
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

  const active = runs.find((r) => r.id === activeId) ?? runs[0];

  return (
    <div className="space-y-6">
      <div
        className="rounded-sm border border-amber-800/40 bg-amber-950/20 px-4 py-3 text-xs text-amber-200"
        data-tour="pipeline-warning"
      >
        Auto-submit is <strong>ON</strong> by default. Simulations are paced to{" "}
        <strong>limit−1</strong>. Enable review-before-submit to gate submissions.
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          title="Run Settings"
          description="Configure strategy settings, pacing, and AI generator options."
        >
          {/* Internal Tab Navigation */}
          <div className="flex border-b border-slate-800 mb-4">
            <button
              onClick={() => setActiveTab("params")}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border-b-2 transition-all ${
                activeTab === "params"
                  ? "border-emerald-500 text-emerald-400"
                  : "border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              Instrument & Pacing
            </button>
            <button
              onClick={() => setActiveTab("llm")}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border-b-2 transition-all ${
                activeTab === "llm"
                  ? "border-emerald-500 text-emerald-400"
                  : "border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI & Model Config
            </button>
          </div>

          {/* TAB 1: Strategy Parameters */}
          {activeTab === "params" && (
            <div className="grid gap-3 sm:grid-cols-2" data-tour="pipeline-settings">
              <div className="space-y-1.5">
                <Label>Language</Label>
                <Select
                  value={language}
                  onValueChange={(v) => setLanguage(v as "FASTEXPR" | "SUPER")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="FASTEXPR">REGULAR (FASTEXPR)</SelectItem>
                    <SelectItem value="SUPER">SUPER</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Region</Label>
                <Select value={region} onValueChange={setRegion}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REGIONS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Universe</Label>
                <Input value={universe} onChange={(e) => setUniverse(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Delay</Label>
                <Select value={delay} onValueChange={setDelay}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">0</SelectItem>
                    <SelectItem value="1">1</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Decay</Label>
                <Input
                  type="number"
                  min={0}
                  max={20}
                  value={decay}
                  onChange={(e) => setDecay(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Neutralization</Label>
                <Input
                  value={neutralization}
                  onChange={(e) => setNeutralization(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2" data-tour="pipeline-max-sims">
                <Label className="inline-flex items-center gap-1.5">
                  Max simulations
                  <InfoTip>
                    Maximum number of simulations this pipeline run will execute. The pipeline paces to stay under quota.
                  </InfoTip>
                </Label>
                <Input
                  type="number"
                  value={maxSims}
                  onChange={(e) => setMaxSims(e.target.value)}
                />
              </div>
              <div className="flex items-center justify-between sm:col-span-2" data-tour="pipeline-auto-submit">
                <div>
                  <div className="flex items-center gap-1.5 text-sm text-slate-200">
                    Auto-submit
                    <InfoTip>
                      When ON, alphas that pass all BRAIN is.checks are automatically submitted. Disable for manual control.
                    </InfoTip>
                  </div>
                  <div className="text-[11px] text-amber-400/90">
                    Warning: passing alphas may be submitted automatically
                  </div>
                </div>
                <Switch checked={autoSubmit} onCheckedChange={setAutoSubmit} />
              </div>
              <div className="flex items-center justify-between sm:col-span-2" data-tour="pipeline-review">
                <div>
                  <div className="flex items-center gap-1.5 text-sm text-slate-200">
                    Review before submit
                    <InfoTip>
                      When enabled, passing alphas are held in the Submit Queue for your approval before submission.
                    </InfoTip>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Hold submissions in the queue for approval
                  </div>
                </div>
                <Switch
                  checked={reviewBeforeSubmit}
                  onCheckedChange={setReviewBeforeSubmit}
                />
              </div>
            </div>
          )}

          {/* TAB 2: AI & LLM Model Config */}
          {activeTab === "llm" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-200">Enable LLM Signal Generator</h3>
                  <p className="text-xs text-slate-400">Use generative AI alongside deterministic grids</p>
                </div>
                <Switch
                  checked={enableLlm}
                  disabled={storedKeys.length === 0}
                  onCheckedChange={setEnableLlm}
                />
              </div>

              {storedKeys.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-4 border border-dashed border-amber-800 bg-amber-950/20 text-center rounded">
                  <AlertTriangle className="h-5 w-5 text-amber-400 mb-1" />
                  <p className="text-xs text-slate-200 font-semibold">No LLM API keys linked</p>
                  <p className="text-[10px] text-slate-400 mt-0.5 max-w-[280px]">
                    To run AI alpha generations, you must configure a key.
                  </p>
                  <Button asChild size="sm" variant="warning" className="mt-3">
                    <Link href="/dashboard/llm" className="inline-flex items-center gap-1">
                      <KeyRound className="h-3 w-3" />
                      Configure LLM Key
                    </Link>
                  </Button>
                </div>
              ) : (
                enableLlm && (
                  <div className="space-y-4 pt-2 border-t border-slate-800 animate-in fade-in-0 duration-200">
                    {/* Provider Select */}
                    <div className="space-y-1.5">
                      <Label className="inline-flex items-center gap-1.5">
                        Active Provider
                        <InfoTip>
                          Only providers with saved API keys are shown here. Change keys on the LLM Keys page.
                        </InfoTip>
                      </Label>
                      <Select value={selectedProvider} onValueChange={handleProviderChange}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {storedKeys.map((k) => (
                            <SelectItem key={k.id} value={k.provider}>
                              {k.provider} ({k.label || "default"})
                            </SelectItem>
                          ))}
                          <SelectItem value="CUSTOM">CUSTOM URL Endpoint</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Model Select */}
                    {selectedProvider !== "CUSTOM" ? (
                      <div className="space-y-1.5">
                        <Label>LLM Model</Label>
                        <Select value={llmModel} onValueChange={setLlmModel}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(PROVIDER_MODELS[selectedProvider] || []).map((m) => (
                              <SelectItem key={m.value} value={m.value}>
                                {m.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <Label htmlFor="custom-model-input">Custom Model Name</Label>
                        <Input
                          id="custom-model-input"
                          value={customModel}
                          onChange={(e) => setCustomModel(e.target.value)}
                          placeholder="e.g. mistralai/mixtral-8x7b-instruct"
                        />
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          )}
        </Panel>

        {/* Right side: Inject custom expressions */}
        <Panel title="Inject expressions" description="One FASTEXPR per line (optional)">
          <div data-tour="pipeline-inject">
            <div className="flex items-center gap-1.5 mb-2">
              <span className="text-xs text-slate-500">Custom expressions</span>
              <InfoTip>
                Manually provide FASTEXPR expressions to simulate. These are added alongside LLM-generated alphas.
              </InfoTip>
            </div>
            <Textarea
              rows={5}
              value={inject}
              onChange={(e) => setInject(e.target.value)}
              placeholder={"rank(ts_delta(close, 5))\ngroup_rank(volume, industry)"}
            />
            <div className="mt-3">
              <Button onClick={startRun} disabled={loading}>
                {loading ? "Starting…" : "Start pipeline"}
              </Button>
            </div>
          </div>
        </Panel>
      </div>

      {/* PROMPT PLAYGROUND (Collapsible UI) */}
      {enableLlm && (
        <Panel
          title="Prompt Engineering Playground"
          description="Customize the LLM prompts and presets working alongside the signal generation engine."
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="space-y-1">
                <span className="text-xs font-semibold text-slate-300">Preset Templates</span>
                <p className="text-[10px] text-slate-400">Quickly apply curated system and user prompt presets</p>
              </div>
              <Select value={activePreset} onValueChange={handlePresetChange}>
                <SelectTrigger className="w-[180px] h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROMPT_PRESETS.map((p) => (
                    <SelectItem key={p.name} value={p.name}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {/* System Prompt */}
              <div className="space-y-2">
                <Label className="flex items-center gap-1.5 text-xs text-slate-300">
                  System Prompt (Instructions)
                  <InfoTip>
                    Establishes role-play persona and response output guidelines (e.g. returning raw JSON code arrays).
                  </InfoTip>
                </Label>
                <Textarea
                  value={systemPrompt}
                  onChange={(e) => {
                    setSystemPrompt(e.target.value);
                    setActivePreset("Custom");
                  }}
                  rows={6}
                  className="font-mono text-xs leading-relaxed bg-[#0a0f1d] border-slate-800"
                />
              </div>

              {/* User Prompt Template */}
              <div className="space-y-2">
                <Label className="flex items-center gap-1.5 text-xs text-slate-300">
                  User Prompt Template
                  <InfoTip>
                    Instruction containing strategy rules. Supports placeholders: {'{n}'}, {'{region}'}, {'{fields}'}, {'{feedback}'}.
                  </InfoTip>
                </Label>
                <Textarea
                  value={userPromptTemplate}
                  onChange={(e) => {
                    setUserPromptTemplate(e.target.value);
                    setActivePreset("Custom");
                  }}
                  rows={6}
                  className="font-mono text-xs leading-relaxed bg-[#0a0f1d] border-slate-800"
                />
              </div>
            </div>

            {/* Template guides */}
            <div className="flex flex-wrap items-center gap-1.5 rounded bg-slate-900/60 border border-slate-800 p-2.5">
              <span className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider pr-1">Variables:</span>
              {[
                { name: "{n}", tip: "Number of alpha signals requested" },
                { name: "{region}", tip: "Geographic market region (e.g. USA)" },
                { name: "{fields}", tip: "Available dataset field tokens" },
                { name: "{feedback}", tip: "Simulation failure reports for refinement loops" },
              ].map((v) => (
                <span
                  key={v.name}
                  className="cursor-help inline-flex items-center gap-1 rounded bg-[#0f172a] px-2 py-1 text-[11px] font-mono text-emerald-400 border border-slate-700/50 hover:bg-[#131d35]"
                  title={v.tip}
                >
                  {v.name}
                </span>
              ))}
            </div>
          </div>
        </Panel>
      )}

      {/* Active Run Monitor */}
      <Panel
        title="Active run"
        action={
          active ? (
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
          ) : null
        }
      >
        <div data-tour="pipeline-active">
          {!active ? (
            <p className="text-sm text-slate-500">No runs yet.</p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <Badge
                  variant={
                    active.status === "RUNNING"
                      ? "pass"
                      : active.status === "FAILED" || active.status === "KILLED"
                        ? "fail"
                        : "muted"
                  }
                >
                  {active.status}
                </Badge>
                <span className="font-mono text-xs text-slate-400">{active.id}</span>
                <span className="text-xs text-slate-500">
                  {active.progressPercent ?? 0}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden bg-slate-800">
                <div
                  className="h-full bg-emerald-500 transition-all"
                  style={{ width: `${active.progressPercent ?? 0}%` }}
                />
              </div>

              <div className="mt-4 rounded-md border border-slate-800 bg-[#0c0c0c] p-4 shadow-inner">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">Live Output</span>
                  {active.status === "RUNNING" && (
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
                    </span>
                  )}
                </div>
                {(active.status === "PAUSED" && active.error?.includes("BRAIN persona authentication required")) ||
                 (active.status === "RUNNING" && active.progressMessage?.includes("BRAIN persona authentication required")) ? (
                  <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-4 mb-3 animate-in fade-in zoom-in duration-300">
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="h-5 w-5 text-amber-500 mt-0.5" />
                      <div className="flex-1">
                        <h4 className="text-sm font-semibold text-amber-500">Biometric Authentication Required</h4>
                        <p className="mt-1 text-xs text-amber-200/80 leading-relaxed">
                          WorldQuant BRAIN requires a face scan to verify your active session. 
                          {active.status === "RUNNING"
                            ? " Please complete the scan using the button below. The pipeline will automatically resume."
                            : " Please click the button below to complete the scan, then resume the pipeline."}
                        </p>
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
                          <Button 
                            size="sm" 
                            variant="outline" 
                            onClick={() => control(active.id, "resume")}
                            disabled={active.status === "RUNNING"}
                          >
                            {active.status === "RUNNING" ? (
                              <span className="flex items-center gap-2">
                                <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />
                                Waiting for scan...
                              </span>
                            ) : "Resume Pipeline"}
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="font-mono text-sm leading-relaxed text-emerald-400 whitespace-pre-wrap">
                    {active.progressMessage ? `> ${active.progressMessage}` : "> Waiting for worker..."}
                    {active.status === "FAILED" && active.error && (
                      <span className="block mt-2 text-red-400">Error: {active.error}</span>
                    )}
                  </div>
                )}
              </div>

              {simulations.length > 0 && (
                <div className="mt-4 border border-slate-800 rounded-md overflow-hidden bg-[#0a0a0a]">
                  <div className="bg-slate-900/50 px-3 py-2 border-b border-slate-800 text-xs font-semibold text-slate-300">
                    Recent Simulations
                  </div>
                  <div className="divide-y divide-slate-800/60 max-h-[300px] overflow-y-auto">
                    {simulations.map((sim) => (
                      <div key={sim.id} className="p-3 text-xs flex items-start gap-3">
                        <FileCode className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-mono text-emerald-400 truncate">
                              {sim.alpha?.expression || "Pending alpha..."}
                            </span>
                            <Badge variant={sim.status === "RUNNING" ? "default" : sim.status === "COMPLETED" ? "pass" : "fail"} className="shrink-0 text-[10px] h-4 px-1.5">
                              {sim.status}
                            </Badge>
                          </div>
                          {sim.alpha?.status && (
                            <div className="text-[10px] text-slate-500 mt-1">
                              Alpha Status: <span className="text-slate-400">{sim.alpha.status}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between border border-slate-800 px-3 py-2 mt-4">
                <span className="text-xs text-slate-400">Review before submit (this run)</span>
                <Switch
                  checked={active.reviewBeforeSubmit}
                  onCheckedChange={(v) => toggleReview(active.id, v)}
                />
              </div>
            </div>
          )}
        </div>
      </Panel>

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
