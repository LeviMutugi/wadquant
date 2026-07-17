"use client";

import { Panel } from "@/components/ui/panel";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { InfoTip } from "@/components/ui/info-tip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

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

interface PipelinePromptPlaygroundProps {
  systemPrompt: string;
  setSystemPrompt: (v: string) => void;
  userPromptTemplate: string;
  setUserPromptTemplate: (v: string) => void;
  activePreset: string;
  setActivePreset: (v: string) => void;
}

export function PipelinePromptPlayground({
  systemPrompt,
  setSystemPrompt,
  userPromptTemplate,
  setUserPromptTemplate,
  activePreset,
  setActivePreset,
}: PipelinePromptPlaygroundProps) {
  function handlePresetChange(presetName: string) {
    setActivePreset(presetName);
    const preset = PROMPT_PRESETS.find((p) => p.name === presetName);
    if (preset) {
      setSystemPrompt(preset.system);
      setUserPromptTemplate(preset.user);
    }
  }

  return (
    <Panel
      title="Prompt Engineering Playground"
      description="Customize the LLM prompts and presets working alongside the signal generation engine."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-300">Preset Templates</span>
            <p className="text-[10px] text-slate-400">Quickly apply system and user prompt presets</p>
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
              <InfoTip>Establishes role-play persona and response output guidelines (e.g. returning raw JSON code arrays).</InfoTip>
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
              <InfoTip>Instruction containing strategy rules. Supports placeholders: {'{n}'}, {'{region}'}, {'{fields}'}, {'{feedback}'}, {'{knowledge}'}.</InfoTip>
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
            { name: "{knowledge}", tip: "Text from the knowledge base docs selected below — appended automatically if omitted" },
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
  );
}
