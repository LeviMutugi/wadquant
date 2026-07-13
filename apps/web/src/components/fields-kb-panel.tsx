"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

type Doc = {
  id: string;
  filename: string;
  kind: string;
  status: string;
  contentHash: string | null;
  createdAt: string;
};

export function FieldsKbPanel() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);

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
      toast.success("Uploaded — extract job queued");
      setFile(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setLoading(false);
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

      <Panel title="Knowledge base upload" description="Accepts .txt, .md, .pdf">
        <div data-tour="fields-upload">
          <form onSubmit={onUpload} className="flex flex-wrap items-end gap-3">
            <Input
              type="file"
              accept=".txt,.md,.markdown,.pdf"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="max-w-sm"
            />
            <Button type="submit" disabled={!file || loading}>
              {loading ? "Uploading…" : "Upload"}
            </Button>
          </form>

          <ul className="mt-4 divide-y divide-slate-800">
            {docs.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between py-2 text-sm"
              >
                <div>
                  <div className="text-slate-200">{d.filename}</div>
                  <div className="font-mono text-[10px] text-slate-600">
                    {d.contentHash?.slice(0, 16)}…
                  </div>
                </div>
                <div className="flex gap-2">
                  <Badge variant="muted">{d.kind}</Badge>
                  <Badge
                    variant={d.status === "READY" ? "pass" : "warn"}
                  >
                    {d.status}
                  </Badge>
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
