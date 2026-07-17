"use client";

import { Sliders, Sparkles, KeyRound, AlertTriangle, Layers, Bot, Combine } from "lucide-react";
import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { InfoTip } from "@/components/ui/info-tip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const REGIONS = ["USA", "EUR", "ASI", "GLB", "CHN", "IND", "KOR", "TWN", "JPN", "AMR"];

interface LlmKey {
  id: string;
  provider: string;
  label: string | null;
}

export type GenerationMode = "COMBINATORIAL" | "LLM" | "HYBRID";

const GENERATION_MODES: {
  value: GenerationMode;
  label: string;
  description: string;
  icon: typeof Layers;
}[] = [
  {
    value: "COMBINATORIAL",
    label: "Combinatorial",
    description: "Template grid + deterministic mutations only. No LLM calls.",
    icon: Layers,
  },
  {
    value: "HYBRID",
    label: "Hybrid",
    description: "LLM is always invoked every run, reserved slots run first; templates fill the rest.",
    icon: Combine,
  },
  {
    value: "LLM",
    label: "LLM only",
    description: "Every candidate comes from the LLM. No template/random fallback.",
    icon: Bot,
  },
];

const PROVIDER_MODELS: Record<string, { value: string; label: string }[]> = {
export interface KnowledgeDocSummary {
  id: string;
  filename: string;
  status: string;
}

export const PROVIDER_MODELS: Record<string, { value: string; label: string }[]> = {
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
    { value: "thudm/glm-5.2", label: "GLM 5.2 (General & Reasoning)" },
    { value: "thudm/glm-5.1", label: "GLM 5.1 (General & Reasoning)" },
    { value: "thudm/glm-4-9b-chat", label: "GLM 4 9B Chat" },
    { value: "deepseek-ai/deepseek-v4-pro", label: "DeepSeek V4 Pro" },
    { value: "deepseek-ai/deepseek-v4-flash", label: "DeepSeek V4 Flash" },
    { value: "deepseek-ai/deepseek-r1", label: "DeepSeek R1" },
    { value: "nvidia/nemotron-3-ultra-550b-a55b", label: "Nemotron 3 Ultra 550B" },
    { value: "nvidia/nemotron-3-70b-chat", label: "Nemotron 3 70B Chat" },
    { value: "nvidia/nemotron-3-8b-chat", label: "Nemotron 3 8B Chat" },
    { value: "mistralai/mistral-medium-3.5-128b", label: "Mistral Medium 3.5 128B" },
    { value: "mistralai/mistral-large-2", label: "Mistral Large 2" },
    { value: "mistralai/mistral-7b-instruct-v0.3", label: "Mistral 7B Instruct v0.3" },
    { value: "mistralai/mixtral-8x22b-instruct-v0.1", label: "Mixtral 8x22B Instruct" },
    { value: "mistralai/mixtral-8x7b-instruct-v0.1", label: "Mixtral 8x7B Instruct" },
    { value: "mistralai/codestral-22b", label: "Codestral 22B" },
    { value: "meta/llama-3.3-70b-instruct", label: "Llama 3.3 70B Instruct" },
    { value: "meta/llama-3.1-405b-instruct", label: "Llama 3.1 405B Instruct" },
    { value: "meta/llama-3.1-70b-instruct", label: "Llama 3.1 70B Instruct" },
    { value: "meta/llama-3.1-8b-instruct", label: "Llama 3.1 8B Instruct" },
    { value: "meta/llama-3-70b-instruct", label: "Llama 3 70B Instruct" },
    { value: "meta/llama-3-8b-instruct", label: "Llama 3 8B Instruct" },
    { value: "meta/llama-2-70b-chat", label: "Llama 2 70B Chat" },
    { value: "google/diffusiongemma-26b-a4b-it", label: "DiffusionGemma 26B" },
    { value: "google/gemma-2-27b-it", label: "Gemma 2 27B IT" },
    { value: "google/gemma-2-9b-it", label: "Gemma 2 9B IT" },
    { value: "google/gemma-7b-it", label: "Gemma 7B IT" },
    { value: "google/code-gemma-7b", label: "Code Gemma 7B" },
    { value: "google/recurrentgemma-2b", label: "RecurrentGemma 2B" },
    { value: "microsoft/phi-3.5-moe-instruct", label: "Phi 3.5 MoE Instruct" },
    { value: "microsoft/phi-3.5-vision-instruct", label: "Phi 3.5 Vision Instruct" },
    { value: "microsoft/phi-3-medium-128k-instruct", label: "Phi 3 Medium 128K" },
    { value: "microsoft/phi-3-small-128k-instruct", label: "Phi 3 Small 128K" },
    { value: "microsoft/phi-3-mini-128k-instruct", label: "Phi 3 Mini 128K" },
    { value: "qwen/qwen-2.5-72b-instruct", label: "Qwen 2.5 72B Instruct" },
    { value: "qwen/qwen-2.5-14b-instruct", label: "Qwen 2.5 14B Instruct" },
    { value: "qwen/qwen-2.5-7b-instruct", label: "Qwen 2.5 7B Instruct" },
    { value: "qwen/qwen-2-72b-instruct", label: "Qwen 2 72B Instruct" },
    { value: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", label: "Nemotron 3 Nano Omni 30B (Reasoning)" },
    { value: "step-ai/step-3.7-flash", label: "Step 3.7 Flash" },
    { value: "minimaxai/minimax-m3", label: "MiniMax M3" },
    { value: "minimaxai/minimax-m2.7", label: "MiniMax M2.7" },
    { value: "meta/llama-3-code-70b", label: "Llama 3 Code 70B" },
    { value: "meta/llama-3-code-8b", label: "Llama 3 Code 8B" },
  ],
  DEEPSEEK: [{ value: "deepseek-chat", label: "DeepSeek V3 (Chat)" }, { value: "deepseek-reasoner", label: "DeepSeek R1 (Reasoner)" }],
  MINIMAX: [{ value: "abab6.5s-chat", label: "MiniMax abab6.5s" }],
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

interface PipelineRunConfigProps {
  activeTab: "params" | "llm";
  setActiveTab: (tab: "params" | "llm") => void;
  language: "FASTEXPR" | "SUPER";
  setLanguage: (lang: "FASTEXPR" | "SUPER") => void;
  region: string;
  setRegion: (region: string) => void;
  universe: string;
  setUniverse: (univ: string) => void;
  delay: string;
  setDelay: (delay: string) => void;
  decay: string;
  setDecay: (decay: string) => void;
  neutralization: string;
  setNeutralization: (neut: string) => void;
  maxSims: string;
  setMaxSims: (max: string) => void;
  autoSubmit: boolean;
  setAutoSubmit: (v: boolean) => void;
  reviewBeforeSubmit: boolean;
  setReviewBeforeSubmit: (v: boolean) => void;
  generationMode: GenerationMode;
  setGenerationMode: (v: GenerationMode) => void;
  storedKeys: LlmKey[];
  selectedProvider: string;
  setSelectedProvider: (v: string) => void;
  llmModel: string;
  setLlmModel: (v: string) => void;
  customModel: string;
  setCustomModel: (v: string) => void;
  knowledgeDocs: KnowledgeDocSummary[];
  useKnowledgeBase: boolean;
  setUseKnowledgeBase: (v: boolean) => void;
  selectedDocIds: string[];
  setSelectedDocIds: (v: string[]) => void;
  inject: string;
  setInject: (v: string) => void;
  startRun: () => void;
  loading: boolean;
}

export function PipelineRunConfig({
  activeTab,
  setActiveTab,
  language,
  setLanguage,
  region,
  setRegion,
  universe,
  setUniverse,
  delay,
  setDelay,
  decay,
  setDecay,
  neutralization,
  setNeutralization,
  maxSims,
  setMaxSims,
  autoSubmit,
  setAutoSubmit,
  reviewBeforeSubmit,
  setReviewBeforeSubmit,
  generationMode,
  setGenerationMode,
  storedKeys,
  selectedProvider,
  setSelectedProvider,
  llmModel,
  setLlmModel,
  customModel,
  setCustomModel,
  knowledgeDocs,
  useKnowledgeBase,
  setUseKnowledgeBase,
  selectedDocIds,
  setSelectedDocIds,
  inject,
  setInject,
  startRun,
  loading,
}: PipelineRunConfigProps) {
  const readyDocs = knowledgeDocs.filter((d) => d.status === "READY");

  function toggleDoc(id: string) {
    setSelectedDocIds(
      selectedDocIds.includes(id)
        ? selectedDocIds.filter((d) => d !== id)
        : [...selectedDocIds, id]
    );
  }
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

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="Run Settings" description="Configure strategy settings, pacing, and AI generator options.">
        <div className="flex border-b border-slate-800 mb-4">
          <button
            type="button"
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
            type="button"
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

        {activeTab === "params" && (
          <div className="grid gap-3 sm:grid-cols-2" data-tour="pipeline-settings">
            <div className="space-y-1.5">
              <Label>Language</Label>
              <Select value={language} onValueChange={(v) => setLanguage(v as "FASTEXPR" | "SUPER")}>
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
              <Input type="number" min={0} max={20} value={decay} onChange={(e) => setDecay(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Neutralization</Label>
              <Input value={neutralization} onChange={(e) => setNeutralization(e.target.value)} />
            </div>
            <div className="space-y-1.5 sm:col-span-2" data-tour="pipeline-max-sims">
              <Label className="inline-flex items-center gap-1.5">
                Max simulations
                <InfoTip>Maximum number of simulations this pipeline run will execute. The pipeline paces to stay under quota.</InfoTip>
              </Label>
              <Input type="number" value={maxSims} onChange={(e) => setMaxSims(e.target.value)} />
            </div>
            <div className="flex items-center justify-between sm:col-span-2" data-tour="pipeline-auto-submit">
              <div>
                <div className="flex items-center gap-1.5 text-sm text-slate-200">
                  Auto-submit
                  <InfoTip>When ON, alphas that pass all BRAIN is.checks are automatically submitted. Disable for manual control.</InfoTip>
                </div>
                <div className="text-[11px] text-amber-400/90">Warning: passing alphas may be submitted automatically</div>
              </div>
              <Switch checked={autoSubmit} onCheckedChange={setAutoSubmit} />
            </div>
            <div className="flex items-center justify-between sm:col-span-2" data-tour="pipeline-review">
              <div>
                <div className="flex items-center gap-1.5 text-sm text-slate-200">
                  Review before submit
                  <InfoTip>When enabled, passing alphas are held in the Submit Queue for your approval before submission.</InfoTip>
                </div>
                <div className="text-[11px] text-slate-500">Hold submissions in the queue for approval</div>
              </div>
              <Switch checked={reviewBeforeSubmit} onCheckedChange={setReviewBeforeSubmit} />
            </div>
          </div>
        )}

        {activeTab === "llm" && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-200 mb-1">Generation Mode</h3>
              <p className="text-xs text-slate-400 mb-3">
                Controls what actually generates candidates this run — not just what&apos;s configured.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" data-tour="generation-mode">
                {GENERATION_MODES.map((m) => {
                  const Icon = m.icon;
                  const disabled = m.value !== "COMBINATORIAL" && storedKeys.length === 0;
                  const active = generationMode === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      disabled={disabled}
                      onClick={() => setGenerationMode(m.value)}
                      className={`flex flex-col items-start gap-1 rounded border p-2.5 text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? "border-emerald-500 bg-emerald-500/10"
                          : "border-slate-800 bg-slate-950/40 hover:border-slate-700"
                      }`}
                    >
                      <span className={`flex items-center gap-1.5 text-xs font-semibold ${active ? "text-emerald-400" : "text-slate-200"}`}>
                        <Icon className="h-3.5 w-3.5" />
                        {m.label}
                      </span>
                      <span className="text-[10px] text-slate-500 leading-snug">{m.description}</span>
                    </button>
                  );
                })}
              </div>
              {generationMode === "LLM" && (
                <p className="mt-2 text-[10px] text-amber-400/90">
                  If every LLM call fails this run, the pipeline pauses and waits rather than silently falling back
                  to combinatorial generation. Change this in Advanced settings if you&apos;d rather it fall back automatically.
                </p>
              )}
            </div>

            {storedKeys.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-4 border border-dashed border-amber-800 bg-amber-950/20 text-center rounded">
                <AlertTriangle className="h-5 w-5 text-amber-400 mb-1" />
                <p className="text-xs text-slate-200 font-semibold">No LLM API keys linked</p>
                <p className="text-[10px] text-slate-400 mt-0.5 max-w-[280px]">
                  Combinatorial mode works without a key. To use Hybrid or LLM-only mode, configure a key.
                </p>
                <Button asChild size="sm" variant="warning" className="mt-3">
                  <Link href="/dashboard/llm" className="inline-flex items-center gap-1">
                    <KeyRound className="h-3 w-3" />
                    Configure LLM Key
                  </Link>
                </Button>
              </div>
            ) : (
              generationMode !== "COMBINATORIAL" && (
                <div className="space-y-4 pt-2 border-t border-slate-800 animate-in fade-in-0 duration-200">
                  <div className="space-y-1.5">
                    <Label className="inline-flex items-center gap-1.5">
                      Active Provider
                      <InfoTip>Only providers with saved API keys are shown here. Change keys on the LLM Keys page.</InfoTip>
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

                  <div className="space-y-3 pt-2 border-t border-slate-800" data-tour="pipeline-knowledge-base">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-1.5 text-sm text-slate-200">
                          Use knowledge base
                          <InfoTip>
                            Injects the plaintext of the selected documents into the prompt sent
                            to the active provider — works identically for OpenRouter, Gemini,
                            NVIDIA NIM, DeepSeek, MiniMax, OpenAI, Anthropic, and custom endpoints.
                          </InfoTip>
                        </div>
                        <p className="text-xs text-slate-400">Ground generation in your uploaded research notes / field docs</p>
                      </div>
                      <Switch
                        checked={useKnowledgeBase}
                        disabled={readyDocs.length === 0}
                        onCheckedChange={setUseKnowledgeBase}
                      />
                    </div>

                    {readyDocs.length === 0 ? (
                      <div className="flex flex-col items-center justify-center p-4 border border-dashed border-slate-800 bg-slate-900/30 text-center rounded">
                        <p className="text-xs text-slate-200 font-semibold">No ready documents</p>
                        <p className="text-[10px] text-slate-400 mt-0.5 max-w-[280px]">Upload a .txt, .md, or .pdf on the Fields / KB page — it becomes selectable here once extraction finishes.</p>
                        <Button asChild size="sm" variant="secondary" className="mt-3">
                          <Link href="/dashboard/fields" className="inline-flex items-center gap-1">
                            Go to Fields / KB
                          </Link>
                        </Button>
                      </div>
                    ) : (
                      useKnowledgeBase && (
                        <ul className="space-y-1 max-h-40 overflow-y-auto animate-in fade-in-0 duration-200">
                          {readyDocs.map((d) => (
                            <li key={d.id}>
                              <label className="flex items-center gap-2 px-2 py-1.5 text-xs text-slate-300 hover:bg-slate-900/60 rounded cursor-pointer">
                                <input
                                  type="checkbox"
                                  className="h-3.5 w-3.5 accent-emerald-500"
                                  checked={selectedDocIds.includes(d.id)}
                                  onChange={() => toggleDoc(d.id)}
                                />
                                <span className="truncate">{d.filename}</span>
                              </label>
                            </li>
                          ))}
                        </ul>
                      )
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        )}
      </Panel>

      <Panel title="Inject expressions" description="One FASTEXPR per line (optional)">
        <div data-tour="pipeline-inject">
          <div className="flex items-center gap-1.5 mb-2">
            <span className="text-xs text-slate-500">Custom expressions</span>
            <InfoTip>Manually provide FASTEXPR expressions to simulate. These are added alongside LLM-generated alphas.</InfoTip>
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
  );
}
