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

type Run = {
  id: string;
  status: string;
  progressPercent: number | null;
  progressMessage: string | null;
  autoSubmit: boolean;
  reviewBeforeSubmit: boolean;
  paused: boolean;
  createdAt: string;
};

const REGIONS = ["USA", "EUR", "ASI", "GLB", "CHN", "IND", "KOR", "TWN", "JPN", "AMR"];

export function PipelineConsole() {
  const [runs, setRuns] = useState<Run[]>([]);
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
  const [llmModel, setLlmModel] = useState("deepseek/deepseek-chat");
  const [loading, setLoading] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  async function refresh() {
    const res = await fetch("/api/pipeline");
    if (res.ok) {
      const data = await res.json();
      setRuns(data.runs);
      if (!activeId && data.runs[0]) setActiveId(data.runs[0].id);
    }
  }

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [activeId]);

  async function startRun() {
    setLoading(true);
    try {
      const injectExpressions = inject
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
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
            llmModel,
            paceToLimitMinusOne: true,
            generationMethods: ["LLM", "TEMPLATE"],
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
        <Panel title="Run settings" description="Region is never locked — pick any BRAIN region.">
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
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="inline-flex items-center gap-1.5">
                LLM Model
                <InfoTip>
                  The AI model used to generate alpha expressions. Different models have different cost/quality tradeoffs.
                </InfoTip>
              </Label>
              <Select value={llmModel} onValueChange={setLlmModel}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="deepseek/deepseek-chat">DeepSeek Chat</SelectItem>
                  <SelectItem value="deepseek/deepseek-reasoner">DeepSeek Reasoner</SelectItem>
                  <SelectItem value="openai/gpt-4o">GPT-4o</SelectItem>
                  <SelectItem value="anthropic/claude-3.5-sonnet">Claude 3.5 Sonnet</SelectItem>
                  <SelectItem value="google/gemini-2.5-flash">Gemini 2.5 Flash</SelectItem>
                </SelectContent>
              </Select>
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
        </Panel>

        <Panel title="Inject expressions" description="One FASTEXPR per line (optional)">
          <div data-tour="pipeline-inject">
            <div className="flex items-center gap-1.5 mb-2">
              <span className="text-xs text-slate-500">Custom expressions</span>
              <InfoTip>
                Manually provide FASTEXPR expressions to simulate. These are added alongside LLM-generated alphas.
              </InfoTip>
            </div>
            <Textarea
              rows={10}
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
                <div className="font-mono text-sm leading-relaxed text-emerald-400 whitespace-pre-wrap">
                  {active.progressMessage ? `> ${active.progressMessage}` : "> Waiting for worker..."}
                </div>
              </div>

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
