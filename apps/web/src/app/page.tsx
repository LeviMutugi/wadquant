import { auth, signIn } from "@/auth";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  const session = await auth();
  const params = await searchParams;
  if (session?.user) {
    redirect(params.callbackUrl || "/dashboard");
  }

  return (
    <main className="relative min-h-screen overflow-hidden terminal-grid">
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-slate-950/40 to-slate-950" />
      <div className="relative mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
        <p className="font-mono text-xs uppercase tracking-[0.35em] text-emerald-500/80">
          WorldQuant BRAIN · consultants
        </p>
        <h1 className="mt-4 font-mono text-5xl font-bold tracking-tight text-slate-50 sm:text-6xl">
          WADQUANT
        </h1>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-400">
          Hybrid alpha pipeline for BRAIN: link credentials, run generation with
          BYOK LLMs, inspect checks and lineage, manage quota, and auto-submit
          with review controls.
        </p>

        {params.error && (
          <p className="mt-4 text-sm text-rose-400">
            Sign-in failed ({params.error}). Check Google OAuth env vars.
          </p>
        )}

        <div className="mt-10 flex flex-wrap items-center gap-3">
          <form
            action={async () => {
              "use server";
              await signIn("google", {
                redirectTo: params.callbackUrl || "/dashboard",
              });
            }}
          >
            <Button type="submit" size="lg">
              Continue with Google
            </Button>
          </form>
          <span className="font-mono text-[11px] text-slate-600">
            Multi-tenant · AES-256-GCM secrets · paced to limit−1
          </span>
        </div>

        <div className="mt-16 grid gap-4 sm:grid-cols-3">
          {[
            {
              t: "Connect",
              d: "BRAIN email/password with persona handoff",
            },
            {
              t: "Generate",
              d: "LLM + GP/template hybrid search across any region",
            },
            {
              t: "Submit",
              d: "Auto-submit on by default — toggle review anytime",
            },
          ].map((x) => (
            <div
              key={x.t}
              className="border border-slate-800/80 bg-slate-900/30 px-4 py-4"
            >
              <div className="font-mono text-sm text-emerald-400">{x.t}</div>
              <p className="mt-1 text-xs text-slate-500">{x.d}</p>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
