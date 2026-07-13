"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { InfoTip } from "@/components/ui/info-tip";

type Item = {
  id: string;
  status: string;
  force: boolean;
  alpha: {
    id: string;
    expression: string;
    status: string;
    brainAlphaId: string | null;
    checks: unknown;
  };
};

export function SubmitQueuePanel() {
  const [items, setItems] = useState<Item[]>([]);
  const [reviewDefault, setReviewDefault] = useState(false);

  async function refresh() {
    const [q, p] = await Promise.all([
      fetch("/api/submit-queue"),
      fetch("/api/pipeline"),
    ]);
    if (q.ok) {
      const data = await q.json();
      setItems(data.items);
    }
    if (p.ok) {
      const data = await p.json();
      if (data.runs?.[0]) {
        setReviewDefault(!!data.runs[0].reviewBeforeSubmit);
      }
    }
  }

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, []);

  async function act(id: string, action: string) {
    const res = await fetch(`/api/submit-queue/${id}`, {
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

  async function toggleReviewOnLatest(value: boolean) {
    const res = await fetch("/api/pipeline");
    if (!res.ok) return;
    const data = await res.json();
    const run = data.runs?.[0];
    if (!run) {
      toast.error("No pipeline run to update");
      return;
    }
    await fetch(`/api/pipeline/${run.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewBeforeSubmit: value }),
    });
    setReviewDefault(value);
    toast.success(
      value ? "Review-before-submit enabled" : "Review-before-submit disabled"
    );
  }

  return (
    <div className="space-y-6">
      <Panel title="Review toggle">
        <div className="flex items-center justify-between" data-tour="submit-review-toggle">
          <div>
            <div className="text-sm text-slate-200">Review before submit</div>
            <div className="text-[11px] text-slate-500">
              Applies to the latest pipeline run. Force submit bypasses the gate.
            </div>
          </div>
          <Switch
            checked={reviewDefault}
            onCheckedChange={toggleReviewOnLatest}
          />
        </div>
      </Panel>

      <Panel title="Queue">
        <ul className="divide-y divide-slate-800" data-tour="submit-queue">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Badge variant="muted">{item.status}</Badge>
                  {item.force && <Badge variant="warn">force</Badge>}
                </div>
                <div className="mt-1 truncate font-mono text-xs text-emerald-400">
                  {item.alpha.expression}
                </div>
              </div>
              <div className="flex gap-2">
                {item.status === "PENDING" && (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => act(item.id, "approve")}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="warning"
                      onClick={() => act(item.id, "force")}
                    >
                      <span className="inline-flex items-center gap-1">
                        Force submit
                        <InfoTip side="left">
                          Bypasses the review gate and submits immediately, even if review-before-submit is enabled.
                        </InfoTip>
                      </span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => act(item.id, "reject")}
                    >
                      Reject
                    </Button>
                  </>
                )}
                {item.status === "APPROVED" && (
                  <Button
                    size="sm"
                    onClick={() => act(item.id, "force")}
                  >
                    Force submit
                  </Button>
                )}
              </div>
            </li>
          ))}
          {!items.length && (
            <li className="py-4 text-sm text-slate-500">Queue empty.</li>
          )}
        </ul>
      </Panel>
    </div>
  );
}
