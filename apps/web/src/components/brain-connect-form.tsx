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

  async function onPersonaComplete(brainAccountId: string) {
    const res = await fetch("/api/brain/persona/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brainAccountId }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Failed");
      return;
    }
    toast.success("Persona marked complete — re-auth queued");
    await refresh();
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

      <Panel
        title="Biometric / persona"
        description="Complete WorldQuant persona verification in the BRAIN portal, then confirm here."
      >
        <div data-tour="brain-persona">
          <div className="flex items-center gap-1.5 mb-3">
            <span className="text-sm text-slate-300">Verification steps</span>
            <InfoTip>
              WorldQuant requires persona/biometric verification. Complete it on their platform, then confirm here.
            </InfoTip>
          </div>
          <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-slate-400">
            <li>
              Open{" "}
              <a
                href="https://platform.worldquantbrain.com"
                target="_blank"
                rel="noreferrer"
                className="text-emerald-400 underline"
              >
                platform.worldquantbrain.com
              </a>{" "}
              and sign in.
            </li>
            <li>Complete any biometric / persona prompts shown by BRAIN.</li>
            <li>
              Return here and click <em>I&apos;ve completed biometrics</em>.
            </li>
          </ol>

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
                            : "warn"
                      }
                    >
                      {a.personaStatus}
                    </Badge>
                    {a.lastAuthAt && (
                      <span className="text-[10px] text-slate-500">
                        last auth {new Date(a.lastAuthAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onPersonaComplete(a.id)}
                  disabled={a.personaStatus === "COMPLETED"}
                >
                  I&apos;ve completed biometrics
                </Button>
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
