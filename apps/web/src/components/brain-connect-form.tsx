"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { InfoTip } from "@/components/ui/info-tip";

type Account = {
  id: string;
  email: string;
  label: string | null;
  personaStatus: string;
  lastAuthAt: string | null;
  lastAuthError: string | null;
};

export function BrainConnectForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [label, setLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{
    accounts: Account[];
    maxBrainAccounts: number;
    seatUsed: number;
  } | null>(null);

  async function refresh() {
    const res = await fetch("/api/brain/status");
    if (res.ok) setStatus(await res.json());
  }

  useEffect(() => {
    refresh();
  }, []);

  async function onConnect(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/brain/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, label: label || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      toast.success("Credentials stored (encrypted)");
      setPassword("");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Connect failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <Panel
        title="Connect BRAIN account"
        description={`Seats used: ${status?.seatUsed ?? 0}/${status?.maxBrainAccounts ?? 1}`}
      >
        <div data-tour="brain-seats" className="mb-1" />
        <form onSubmit={onConnect} className="grid max-w-md gap-3" data-tour="brain-form">
          <div className="space-y-1.5">
            <Label htmlFor="email" className="inline-flex items-center gap-1.5">
              BRAIN email
              <InfoTip>
                Your WorldQuant BRAIN platform email. Credentials are encrypted with AES-256-GCM before storage.
              </InfoTip>
            </Label>
            <Input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="label">Label (optional)</Label>
            <Input
              id="label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="primary"
            />
          </div>
          <Button type="submit" disabled={loading}>
            {loading ? "Encrypting…" : "Save encrypted credentials"}
          </Button>
        </form>
      </Panel>

      <Panel title="Connected accounts" description="No biometric check needed here — that's handled per pipeline run.">
        <div data-tour="brain-persona">
          <div className="mb-4 flex items-start gap-1.5 rounded border border-slate-800 bg-slate-950/50 px-3 py-2.5 text-sm text-slate-400">
            <span>
              Biometrics are checked once per pipeline session, not when you save credentials.
              You&apos;ll only be prompted in the <strong>Pipeline console</strong> if BRAIN asks for
              a face scan when a run starts.
            </span>
            <InfoTip>
              WorldQuant BRAIN may require a biometric / face-scan check the first time an account
              starts a new session. That check happens live, per pipeline run — the Pipeline
              Console shows a banner with a direct link when it&apos;s needed, so you never have to
              hunt for it here.
            </InfoTip>
          </div>

          <div className="space-y-3">
            {(status?.accounts ?? []).map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 border border-slate-800 bg-slate-950/50 px-3 py-3"
              >
                <div>
                  <div className="font-mono text-sm text-slate-200">{a.email}</div>
                  <div className="mt-1 flex items-center gap-2">
                    <Badge
                      variant={
                        a.personaStatus === "COMPLETED"
                          ? "pass"
                          : a.personaStatus === "FAILED"
                            ? "fail"
                            : a.personaStatus === "NOT_STARTED"
                              ? "muted"
                              : "warn"
                      }
                    >
                      {a.personaStatus === "NOT_STARTED"
                        ? "Not verified yet"
                        : a.personaStatus === "PENDING"
                          ? "Scan needed on next run"
                          : a.personaStatus === "COMPLETED"
                            ? "Verified this session"
                            : "Auth failed"}
                    </Badge>
                    {a.lastAuthAt && (
                      <span className="text-[10px] text-slate-500">
                        last auth {new Date(a.lastAuthAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                  {a.personaStatus === "FAILED" && a.lastAuthError && (
                    <p className="mt-1 text-[11px] text-red-400">{a.lastAuthError}</p>
                  )}
                </div>
              </div>
            ))}
            {!status?.accounts?.length && (
              <p className="text-sm text-slate-500">No accounts linked yet.</p>
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
}
