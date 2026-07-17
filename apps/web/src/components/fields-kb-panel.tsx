"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { InfoTip } from "@/components/ui/info-tip";

type Doc = {
  id: string;
  filename: string;
  kind: string;
  status: string;
  contentHash: string | null;
  extractedSummaries: { charCount?: number; truncated?: boolean; error?: string } | null;
  createdAt: string;
};

export function FieldsKbPanel() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function refresh() {
    const res = await fetch("/api/knowledge");
    if (res.ok) {
      const data = await res.json();
      setDocs(data.docs);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function onUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/knowledge", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      if (data.doc?.status === "FAILED") {
        toast.error(data.doc.extractedSummaries?.error || "Extraction failed");
      } else {
        toast.success("Uploaded and extracted — ready for AI & Model Config");
      }
      setFile(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setLoading(false);
    }
  }

  async function onDelete(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/knowledge/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      toast.success("Document removed");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <Panel
        title="Field explorer"
        description="Placeholder — dataset / field catalog from BRAIN will appear here."
      >
        <div
          className="flex h-40 items-center justify-center border border-dashed border-slate-700"
          data-tour="fields-explorer"
        >
          <span className="font-mono text-xs text-slate-600">
            FIELD_EXPLORER_PLACEHOLDER
          </span>
        </div>
      </Panel>

      <Panel
        title="Knowledge base upload"
        description="Accepts .txt, .md, .pdf — parsed immediately on upload."
      >
        <div data-tour="fields-upload">
          <div className="mb-3 flex items-center gap-1.5 text-[11px] text-slate-500">
            <span>How this feeds the AI generator</span>
            <InfoTip>
              Uploaded docs are parsed to plaintext right away. Once a doc shows READY, enable
              &quot;Use knowledge base&quot; on the Pipeline → AI &amp; Model Config tab to give
              every provider (OpenRouter, Gemini, NVIDIA NIM, DeepSeek, MiniMax, OpenAI,
              Anthropic, custom endpoints) this content as context when generating alphas.
            </InfoTip>
          </div>
          <form onSubmit={onUpload} className="flex flex-wrap items-end gap-3">
            <Input
              type="file"
              accept=".txt,.md,.markdown,.pdf"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="max-w-sm"
            />
            <Button type="submit" disabled={!file || loading}>
              {loading ? "Extracting…" : "Upload"}
            </Button>
          </form>

          <ul className="mt-4 divide-y divide-slate-800">
            {docs.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between gap-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <div className="truncate text-slate-200">{d.filename}</div>
                  <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-slate-600">
                    <span>{d.contentHash?.slice(0, 16)}…</span>
                    {d.status === "READY" && d.extractedSummaries?.charCount != null && (
                      <span>
                        {d.extractedSummaries.charCount.toLocaleString()} chars
                        {d.extractedSummaries.truncated ? " (truncated)" : ""}
                      </span>
                    )}
                    {d.status === "FAILED" && d.extractedSummaries?.error && (
                      <span
                        className="text-rose-400"
                        title={d.extractedSummaries.error}
                      >
                        {d.extractedSummaries.error}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant="muted">{d.kind}</Badge>
                  <Badge variant={d.status === "READY" ? "pass" : d.status === "FAILED" ? "fail" : "warn"}>
                    {d.status}
                  </Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={deletingId === d.id}
                    onClick={() => onDelete(d.id)}
                    aria-label={`Delete ${d.filename}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </li>
            ))}
            {!docs.length && (
              <li className="py-3 text-sm text-slate-500">No documents yet.</li>
            )}
          </ul>
        </div>
      </Panel>
    </div>
  );
}
