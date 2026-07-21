"use client";

import { useState } from "react";
import { Panel } from "@/components/ui/panel";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  CheckCircle2,
} from "lucide-react";

type StepProps = {
  number: number;
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
};

function Step({ number, title, children, defaultOpen = false }: StepProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-slate-800 bg-slate-900/40 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-800/30"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/10 font-mono text-sm font-bold text-emerald-400">
          {number}
        </span>
        <span className="flex-1 text-sm font-semibold text-slate-100">
          {title}
        </span>
        {open ? (
          <ChevronDown className="h-4 w-4 text-slate-500" />
        ) : (
          <ChevronRight className="h-4 w-4 text-slate-500" />
        )}
      </button>
      {open && (
        <div className="border-t border-slate-800 px-5 py-4 text-sm leading-relaxed text-slate-400 space-y-3">
          {children}
        </div>
      )}
    </div>
  );
}

function ExtLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-emerald-400 underline underline-offset-2 hover:text-emerald-300"
    >
      {children}
      <ExternalLink className="h-3 w-3" />
    </a>
  );
}

function Checklist({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500/70" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function HowItWorksPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-mono text-2xl font-semibold">How It Works</h1>
        <p className="mt-1 text-sm text-slate-400">
          Complete getting-started guide for Wadquant — from WorldQuant signup to
          autonomous alpha generation and submission.
        </p>
      </div>

      <Panel
        title="Quick overview"
        description="Wadquant automates the WorldQuant BRAIN alpha pipeline"
      >
        <div className="grid gap-3 text-sm text-slate-400 sm:grid-cols-3">
          <div className="border border-slate-700/50 bg-slate-800/30 p-3 rounded">
            <div className="font-mono text-emerald-400 font-semibold">1. Connect</div>
            <p className="mt-1 text-xs">
              Link your BRAIN credentials and LLM API keys securely.
            </p>
          </div>
          <div className="border border-slate-700/50 bg-slate-800/30 p-3 rounded">
            <div className="font-mono text-emerald-400 font-semibold">2. Generate</div>
            <p className="mt-1 text-xs">
              AI models generate alpha expressions, which are simulated on BRAIN.
            </p>
          </div>
          <div className="border border-slate-700/50 bg-slate-800/30 p-3 rounded">
            <div className="font-mono text-emerald-400 font-semibold">3. Submit</div>
            <p className="mt-1 text-xs">
              Passing alphas are auto-submitted or queued for your review.
            </p>
          </div>
        </div>
      </Panel>

      <div className="space-y-2">
        <Step number={1} title="Sign up for WorldQuant BRAIN" defaultOpen={true}>
          <p>
            WorldQuant BRAIN is a free cloud-based platform for developing and testing
            quantitative trading strategies (alphas). You need an account to use Wadquant.
          </p>
          <Checklist
            items={[
              "Go to platform.worldquantbrain.com and click 'Sign Up'",
              "Use your real name and a valid email — WorldQuant verifies accounts",
              "Complete the registration questionnaire about your quant experience",
              "Verify your email address via the confirmation link",
              "Wait for account approval (usually 1–3 business days)",
              "Once approved, sign in and familiarize yourself with the BRAIN interface",
            ]}
          />
          <div className="mt-2 rounded border border-slate-700 bg-slate-800/40 px-3 py-2 text-xs">
            <strong className="text-slate-200">💡 Tip:</strong> If you&apos;re already a
            WorldQuant consultant, you can use your existing credentials. Wadquant
            supports linking multiple BRAIN accounts (up to your tenant&apos;s seat limit).
          </div>
          <p className="mt-2">
            <ExtLink href="https://platform.worldquantbrain.com">
              Open WorldQuant BRAIN
            </ExtLink>
          </p>
        </Step>

        <Step number={2} title="Get your LLM API key">
          <p>
            Wadquant uses LLM (Large Language Model) APIs to generate alpha expressions.
            You bring your own API key — it&apos;s encrypted at rest and never exposed.
            Here are the supported providers:
          </p>

          <div className="space-y-3 mt-2">
            <div className="rounded border border-slate-700 bg-slate-800/30 p-3">
              <div className="font-mono text-xs text-emerald-400">OpenRouter (recommended)</div>
              <p className="mt-1 text-xs">
                Access 100+ models through a single API key. Pay-per-token pricing.
                Sign up, go to Keys, and create a new key.
              </p>
              <ExtLink href="https://openrouter.ai/keys">Get OpenRouter key →</ExtLink>
            </div>

            <div className="rounded border border-slate-700 bg-slate-800/30 p-3">
              <div className="font-mono text-xs text-emerald-400">Google AI Studio (Gemini)</div>
              <p className="mt-1 text-xs">
                Free tier available for Gemini models. Go to AI Studio → Get API key → Create API key.
              </p>
              <ExtLink href="https://aistudio.google.com/app/apikey">Get Google AI key →</ExtLink>
            </div>

            <div className="rounded border border-slate-700 bg-slate-800/30 p-3">
              <div className="font-mono text-xs text-emerald-400">NVIDIA NIM (free tier)</div>
              <p className="mt-1 text-xs">
                Free inference for select models. Sign up at build.nvidia.com, go to any model,
                and click &quot;Get API Key&quot;.
              </p>
              <ExtLink href="https://build.nvidia.com">Get NVIDIA NIM key →</ExtLink>
            </div>

            <div className="rounded border border-slate-700 bg-slate-800/30 p-3">
              <div className="font-mono text-xs text-emerald-400">DeepSeek</div>
              <p className="mt-1 text-xs">
                High-quality reasoning models at low cost. Sign up at platform.deepseek.com,
                go to API Keys, and create one.
              </p>
              <ExtLink href="https://platform.deepseek.com/api_keys">Get DeepSeek key →</ExtLink>
            </div>

            <div className="rounded border border-slate-700 bg-slate-800/30 p-3">
              <div className="font-mono text-xs text-slate-400">Other: OpenAI · Anthropic · MiniMax · Custom</div>
              <p className="mt-1 text-xs">
                Any OpenAI-compatible API can be used via the Custom provider option
                with a custom base URL.
              </p>
            </div>
          </div>

          <div className="mt-3 rounded border border-amber-800/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
            <strong>⚠️ Security:</strong> Your API keys are encrypted with AES-256-GCM
            before storage. They are only decrypted by the worker process at runtime
            via a secure worker token. The web interface never sees the plaintext key
            after initial submission.
          </div>
        </Step>

        <Step number={3} title="Connect your BRAIN account in Wadquant">
          <p>
            Navigate to{" "}
            <span className="font-mono text-emerald-400">BRAIN Connect</span> in the
            sidebar and enter your WorldQuant BRAIN email and password.
          </p>
          <Checklist
            items={[
              "Enter your BRAIN platform email address",
              "Enter your BRAIN password — it will be encrypted immediately",
              "Optionally add a label (e.g., 'primary') to identify the account",
              "Click 'Save encrypted credentials'",
            ]}
          />
          <div className="mt-2 rounded border border-amber-800/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
            <strong>⚠️ Persona / Biometric Check:</strong> Wadquant cannot prompt you for biometrics directly. If the worker encounters a biometric block, your pipelines will fail. To fix this:
            <ul className="list-decimal pl-4 mt-1 space-y-0.5">
              <li>Open a new browser tab and sign into <ExtLink href="https://platform.worldquantbrain.com">WorldQuant BRAIN</ExtLink> normally.</li>
              <li>Complete the biometric camera check if WorldQuant prompts you.</li>
              <li>Return to Wadquant and click <strong>&quot;I&apos;ve completed biometrics&quot;</strong> so the worker can retry.</li>
            </ul>
          </div>
        </Step>

        <Step number={4} title="Add your LLM API key">
          <p>
            Navigate to{" "}
            <span className="font-mono text-emerald-400">LLM Keys</span> in the sidebar.
          </p>
          <Checklist
            items={[
              "Select your LLM provider from the dropdown",
              "Paste your API key (it will be encrypted before storage)",
              "Give it a label (e.g., 'default')",
              "If using a custom endpoint or NVIDIA NIM, enter the Base URL",
              "Click 'Save key'",
              "Verify the key appears in the 'Stored keys' list below",
            ]}
          />
          <div className="mt-2 rounded border border-slate-700 bg-slate-800/40 px-3 py-2 text-xs">
            <strong className="text-slate-200">💡 Tip:</strong> You can store multiple
            keys from different providers and select which model to use when configuring
            each pipeline run.
          </div>
        </Step>

        <Step number={5} title="Configure and start your first pipeline run">
          <p>
            Navigate to{" "}
            <span className="font-mono text-emerald-400">Pipeline</span> in the sidebar.
            This is where you configure and launch alpha generation runs.
          </p>

          <div className="space-y-2 mt-2">
            <div className="font-medium text-slate-200">Run settings explained:</div>
            <dl className="grid gap-2 sm:grid-cols-2 text-xs">
              <div className="rounded bg-slate-800/30 p-2">
                <dt className="font-mono text-emerald-400">Language</dt>
                <dd className="mt-0.5">REGULAR (FASTEXPR) for standard expressions, SUPER for advanced multi-line alphas</dd>
              </div>
              <div className="rounded bg-slate-800/30 p-2">
                <dt className="font-mono text-emerald-400">Region</dt>
                <dd className="mt-0.5">Geographic market (USA, EUR, ASI, GLB, CHN, IND, KOR, TWN, JPN, AMR)</dd>
              </div>
              <div className="rounded bg-slate-800/30 p-2">
                <dt className="font-mono text-emerald-400">Universe</dt>
                <dd className="mt-0.5">Stock universe size — TOP3000, TOP1000, TOP500, etc.</dd>
              </div>
              <div className="rounded bg-slate-800/30 p-2">
                <dt className="font-mono text-emerald-400">Delay</dt>
                <dd className="mt-0.5">0 = same-day data, 1 = one-day lag (more realistic)</dd>
              </div>
              <div className="rounded bg-slate-800/30 p-2">
                <dt className="font-mono text-emerald-400">Decay</dt>
                <dd className="mt-0.5">Signal decay parameter (0–20). Higher = more smoothing</dd>
              </div>
              <div className="rounded bg-slate-800/30 p-2">
                <dt className="font-mono text-emerald-400">Neutralization</dt>
                <dd className="mt-0.5">Industry, market, subindustry neutralization for hedging</dd>
              </div>
            </dl>
          </div>

          <div className="mt-3 rounded border border-slate-700 bg-slate-800/40 px-3 py-2 text-xs text-slate-300">
            <strong className="text-slate-200">Note:</strong> Auto-submit is <strong>OFF</strong> by default.
            Passing alphas wait in the Submit Queue for your approval. Toggle
            &quot;Auto-submit&quot; ON before starting the pipeline if you want fully autonomous submission.
          </div>

          <Checklist
            items={[
              "Configure the run settings (region, universe, delay, etc.)",
              "Select the LLM model to use for generation",
              "Set the max simulations count (e.g., 100 for a test run)",
              "Decide on auto-submit: OFF (default) holds alphas for review, ON submits automatically",
              "Optionally paste inject expressions (your own FASTEXPR formulas)",
              "Click 'Start pipeline' to begin",
            ]}
          />
        </Step>

        <Step number={6} title="Monitor the pipeline">
          <p>
            Once running, the pipeline shows live progress in the{" "}
            <span className="font-mono text-emerald-400">Active run</span> panel.
          </p>
          <Checklist
            items={[
              "Watch the progress bar and live output messages from the worker",
              "Use Pause to temporarily halt the pipeline (e.g., to conserve quota)",
              "Use Resume to continue a paused pipeline",
              "Use Kill to permanently stop a run — this cannot be undone",
              "Toggle 'Review before submit' mid-run if you change your mind",
              "Check the Run history panel to review past runs",
            ]}
          />
          <div className="mt-2 rounded border border-slate-700 bg-slate-800/40 px-3 py-2 text-xs">
            <strong className="text-slate-200">💡 Quota pacing:</strong> The pipeline
            automatically paces simulations to{" "}
            <span className="font-mono text-emerald-400">limit − 1</span>, meaning it
            will slow down or pause as you approach your daily quota to avoid hitting
            the cap.
          </div>
        </Step>

        <Step number={7} title="Review generated alphas">
          <p>
            Navigate to{" "}
            <span className="font-mono text-emerald-400">Alphas</span> to see all
            generated alpha expressions.
          </p>
          <Checklist
            items={[
              "View each alpha's status (DRAFT, SIMULATED, SUBMITTED, etc.)",
              "Check is.checks results — these are PASS/FAIL from BRAIN, never fabricated",
              "Review metrics like Sharpe ratio, turnover, fitness, and returns",
              "Click an alpha expression to view its full details page",
              "Navigate to Lineage to see parent→child mutation trees",
            ]}
          />
          <div className="mt-2 rounded border border-slate-700 bg-slate-800/40 px-3 py-2 text-xs">
            <strong className="text-slate-200">💡 About is.checks:</strong> WorldQuant
            BRAIN runs a series of automated checks on each alpha (e.g., self-correlation,
            sharpe ratio thresholds, turnover limits). An alpha must pass all checks to be
            eligible for submission.
          </div>
        </Step>

        <Step number={8} title="Manage submissions">
          <p>
            The{" "}
            <span className="font-mono text-emerald-400">Submit Queue</span> page
            lets you control which alphas get submitted to BRAIN.
          </p>
          <Checklist
            items={[
              "If auto-submit is ON: passing alphas are submitted immediately — no action needed",
              "If review-before-submit is ON: alphas appear in the queue with PENDING status",
              "Click 'Approve' to submit an alpha to BRAIN",
              "Click 'Reject' to discard an alpha from the queue",
              "Click 'Force submit' to bypass the review gate entirely",
              "Toggle the review switch to change behavior for the current run",
            ]}
          />
        </Step>

        <Step number={9} title="Monitor your quota">
          <p>
            The{" "}
            <span className="font-mono text-emerald-400">Quota</span> page shows
            your daily simulation quota from BRAIN.
          </p>
          <Checklist
            items={[
              "The circular gauge shows remaining simulations vs. your daily limit",
              "Quota resets daily at midnight UTC",
              "When quota drops below 1,000, the gauge turns amber as a warning",
              "The pipeline automatically paces to limit−1 to prevent exhausting quota",
              "Quota snapshots update every ~10 seconds while the page is open",
            ]}
          />
        </Step>

        <Step number={10} title="Upload knowledge documents (optional)">
          <p>
            Navigate to{" "}
            <span className="font-mono text-emerald-400">Fields / KB</span> to upload
            documents that enhance LLM alpha generation.
          </p>
          <Checklist
            items={[
              "Upload .txt, .md, or .pdf documents",
              "Documents are processed and their content informs the LLM during generation",
              "Useful for domain knowledge, research papers, or custom alpha strategies",
              "Monitor document processing status (UPLOADED → EXTRACTING → READY)",
            ]}
          />
        </Step>

        <Step number={11} title="Self-Hosting Troubleshooting (Railway / Vercel)">
          <p>
            If you deployed Wadquant yourself and are running into pipeline issues, check these common configuration mistakes:
          </p>
          <div className="space-y-3 mt-2 text-xs text-slate-300">
            <div className="rounded border border-slate-700 bg-slate-800/30 p-3">
              <strong className="text-emerald-400">1. Pipeline is stuck on &quot;Waiting for worker...&quot;</strong>
              <p className="mt-1">
                Your worker cannot connect to the web application. Verify that your worker service has <code>WADQUANT_API_URL</code> set to your web app&apos;s public URL (e.g., <code>https://your-app.up.railway.app</code>) and that <code>WORKER_TOKEN</code> exactly matches the one on your web service.
              </p>
            </div>
            <div className="rounded border border-slate-700 bg-slate-800/30 p-3">
              <strong className="text-emerald-400">2. Pipeline connects to worker but fails immediately</strong>
              <p className="mt-1">
                Your web service is missing the <code>CREDENTIALS_ENCRYPTION_KEY</code> environment variable. Without it, the web server cannot decrypt your WorldQuant BRAIN password, so the worker crashes when it tries to authenticate. Add this key to your web service and redeploy.
              </p>
            </div>
          </div>
        </Step>
      </div>

      <Panel title="Need help?">
        <div className="text-sm text-slate-400 space-y-2">
          <p>
            If you run into issues, check these resources:
          </p>
          <ul className="space-y-1.5 text-xs">
            <li>
              • WorldQuant BRAIN documentation:{" "}
              <ExtLink href="https://platform.worldquantbrain.com/learn">
                BRAIN Learn
              </ExtLink>
            </li>
            <li>
              • BRAIN community forum:{" "}
              <ExtLink href="https://platform.worldquantbrain.com/community">
                Community
              </ExtLink>
            </li>
            <li>
              • Wadquant GitHub issues:{" "}
              <ExtLink href="https://github.com/LeviMutugi/wadquant/issues">
                Report an issue
              </ExtLink>
            </li>
          </ul>
        </div>
      </Panel>
    </div>
  );
}
