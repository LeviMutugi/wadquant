"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { InfoTip } from "@/components/ui/info-tip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const PROVIDERS = [
  { value: "OPENROUTER", label: "OpenRouter" },
  { value: "GOOGLE_AI_STUDIO", label: "Google AI Studio (Gemini)" },
  { value: "NVIDIA_NIM", label: "NVIDIA NIM (free tier)" },
  { value: "DEEPSEEK", label: "DeepSeek" },
  { value: "MINIMAX", label: "MiniMax" },
  { value: "OPENAI", label: "OpenAI" },
  { value: "ANTHROPIC", label: "Anthropic" },
  { value: "CUSTOM", label: "Custom" },
];

type KeyRow = {
  id: string;
  provider: string;
  label: string | null;
  baseUrl: string | null;
};

type ProviderInfo = Record<string, { label: string; notes: string; docsUrl?: string }>;

export function LlmKeysForm() {
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [providers, setProviders] = useState<ProviderInfo>({});
  const [provider, setProvider] = useState("OPENROUTER");
  const [apiKey, setApiKey] = useState("");
  const [label, setLabel] = useState("default");
  const [baseUrl, setBaseUrl] = useState("");
  const [loading, setLoading] = useState(false);

  async function refresh() {
    const res = await fetch("/api/llm-keys");
    if (res.ok) {
      const data = await res.json();
      setKeys(data.keys);
      setProviders(data.providers ?? {});
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/llm-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          key: apiKey,
          label,
          baseUrl: baseUrl || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      toast.success("API key stored encrypted");
      setApiKey("");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setLoading(false);
    }
  }

  async function onDelete(id: string) {
    const res = await fetch(`/api/llm-keys/${id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Delete failed");
      return;
    }
    toast.success("Key removed");
    await refresh();
  }

  return (
    <div className="space-y-6">
      <div
        className="border border-slate-800 bg-slate-900/50 px-4 py-3 text-xs text-slate-400"
        data-tour="llm-byok"
      >
        <strong className="text-slate-200">BYOK info:</strong> OpenRouter ·
        Google AI Studio (Gemini) · NVIDIA NIM free · DeepSeek · MiniMax.
        Keys never leave your tenant; the worker decrypts them only via{" "}
        <code className="font-mono text-emerald-400">X-Worker-Token</code>.
      </div>

      <Panel title="Add / update key">
        <form onSubmit={onSave} className="grid max-w-lg gap-3">
          <div className="space-y-1.5" data-tour="llm-provider">
            <Label className="inline-flex items-center gap-1.5">
              Provider
              <InfoTip>
                Choose your LLM provider. Keys are encrypted at rest and only decrypted by the worker at runtime.
              </InfoTip>
            </Label>
            <Select value={provider} onValueChange={setProvider}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROVIDERS.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {providers[provider] && (
              <p className="text-[11px] text-slate-500">
                {providers[provider].notes}{" "}
                {providers[provider].docsUrl && (
                  <a
                    href={providers[provider].docsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-400 underline"
                  >
                    docs
                  </a>
                )}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="key">API key</Label>
            <Input
              id="key"
              type="password"
              required
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="label">Label</Label>
            <Input
              id="label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="base">Base URL (custom / NIM)</Label>
            <Input
              id="base"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://…"
            />
          </div>
          <Button type="submit" disabled={loading}>
            Save key
          </Button>
        </form>
      </Panel>

      <Panel title="Stored keys">
        <div data-tour="llm-stored">
          <ul className="divide-y divide-slate-800">
            {keys.map((k) => (
              <li
                key={k.id}
                className="flex items-center justify-between py-2 text-sm"
              >
                <div className="flex items-center gap-2">
                  <Badge>{k.provider}</Badge>
                  <span className="text-slate-300">{k.label}</span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onDelete(k.id)}
                >
                  Delete
                </Button>
              </li>
            ))}
            {!keys.length && (
              <li className="py-2 text-sm text-slate-500">No keys yet.</li>
            )}
          </ul>
        </div>
      </Panel>
    </div>
  );
}
