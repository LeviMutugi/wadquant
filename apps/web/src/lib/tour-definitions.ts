export type TourStep = {
  /** Matches data-tour="..." attribute on the target element */
  target: string;
  title: string;
  description: string;
  position?: "top" | "bottom" | "left" | "right";
};

export type PageTour = {
  key: string;
  title: string;
  steps: TourStep[];
};

export const TOURS: Record<string, PageTour> = {
  "/dashboard": {
    key: "overview",
    title: "Dashboard Overview",
    steps: [
      {
        target: "overview-stats",
        title: "Your workspace at a glance",
        description:
          "These cards show your BRAIN seat usage, total alphas generated, remaining simulation quota, and active background jobs.",
      },
      {
        target: "overview-safety",
        title: "Safety & pacing notice",
        description:
          "Simulations are automatically paced to limit−1 so you never burn your full daily quota. Auto-submit is OFF by default — passing alphas wait for your approval unless you turn it on for a fully autonomous run.",
      },
      {
        target: "overview-runs",
        title: "Recent pipeline runs",
        description:
          "A quick view of your latest pipeline runs and their status. Click 'Open console' to go to the full Pipeline page where you can configure and launch new runs.",
      },
    ],
  },

  "/dashboard/brain": {
    key: "brain",
    title: "BRAIN Connect",
    steps: [
      {
        target: "brain-form",
        title: "Enter your BRAIN credentials",
        description:
          "Enter the email and password you use to sign in to platform.worldquantbrain.com. Credentials are encrypted with AES-256-GCM before being stored — the plaintext never touches disk.",
      },
      {
        target: "brain-seats",
        title: "Seat usage",
        description:
          "Each tenant has a BRAIN seat limit. This shows how many accounts are connected vs. the maximum allowed.",
      },
      {
        target: "brain-persona",
        title: "Biometrics are per pipeline session",
        description:
          "No biometric check is needed here — saving credentials is enough. If WorldQuant requires a face scan, it only happens the first time you run a pipeline with this account, and you'll see a live prompt with a direct link right in the Pipeline console.",
      },
    ],
  },

  "/dashboard/llm": {
    key: "llm",
    title: "LLM Keys",
    steps: [
      {
        target: "llm-byok",
        title: "Bring Your Own Key",
        description:
          "Wadquant uses LLM APIs to generate alpha expressions. You provide your own API keys — they're encrypted at rest and only decrypted by the worker at runtime via a secure token.",
      },
      {
        target: "llm-provider",
        title: "Pick a provider",
        description:
          "Choose from OpenRouter, Google AI Studio (Gemini), NVIDIA NIM (free tier), DeepSeek, MiniMax, OpenAI, Anthropic, or a custom endpoint. Each has different pricing and capabilities.",
      },
      {
        target: "llm-stored",
        title: "Stored keys",
        description:
          "Your saved API keys are listed here. You can delete and replace them anytime. Only the provider name and label are visible — the actual key is never displayed.",
      },
    ],
  },

  "/dashboard/pipeline": {
    key: "pipeline",
    title: "Pipeline Console",
    steps: [
      {
        target: "pipeline-warning",
        title: "Auto-submit is OFF by default",
        description:
          "Passing alphas wait in the Submit Queue for your approval unless you turn auto-submit on. Turn it on if you want any alpha that passes all BRAIN is.checks to be submitted automatically with no review step.",
      },
      {
        target: "pipeline-settings",
        title: "Configure run settings",
        description:
          "Wadquant splits configuration into two tabs: 'Instrument & Pacing' (for market parameters) and 'AI & Model Config' (to enable LLM signal generation and select active keys/models).",
      },
      {
        target: "pipeline-max-sims",
        title: "Max simulations",
        description:
          "The maximum number of simulations this run will execute. The pipeline paces itself to stay under your daily quota using the limit−1 strategy.",
      },
      {
        target: "pipeline-auto-submit",
        title: "Auto-submit toggle",
        description:
          "Off by default: alphas are still generated and simulated, but passing ones wait in the Submit Queue for you to approve. Toggle this ON if you want passing alphas submitted automatically with no review step.",
      },
      {
        target: "pipeline-review",
        title: "Review before submit",
        description:
          "When enabled, passing alphas go to the Submit Queue where you can approve, reject, or force-submit them individually.",
      },
      {
        target: "pipeline-inject",
        title: "Inject expressions",
        description:
          "Optionally paste your own FASTEXPR expressions here (one per line). These will be simulated alongside LLM-generated alphas in the pipeline run.",
      },
      {
        target: "pipeline-active",
        title: "Active run monitor",
        description:
          "Once a pipeline is running, this panel shows live progress, status, and output from the worker. You can pause, resume, or kill the run at any time.",
      },
    ],
  },

  "/dashboard/quota": {
    key: "quota",
    title: "Quota Monitor",
    steps: [
      {
        target: "quota-gauge",
        title: "Simulation quota gauge",
        description:
          "This circular gauge shows your remaining daily simulation quota. The pipeline automatically paces to limit−1 to avoid exhausting your quota.",
      },
      {
        target: "quota-details",
        title: "Quota details",
        description:
          "See your total daily limit, which BRAIN account the quota is for, and when it was last updated. Quota resets daily at midnight UTC.",
      },
    ],
  },

  "/dashboard/alphas": {
    key: "alphas",
    title: "Alphas",
    steps: [
      {
        target: "alphas-table",
        title: "Alpha expressions",
        description:
          "All generated alpha expressions are listed here with their status, is.checks results, and metrics. Click an expression to view its full details.",
      },
      {
        target: "alphas-checks",
        title: "is.checks from BRAIN",
        description:
          "These are the PASS/FAIL checks returned by BRAIN's simulation engine. They are never fabricated — only real results from BRAIN are shown.",
      },
      {
        target: "alphas-metrics",
        title: "Performance metrics",
        description:
          "Sharpe ratio, turnover, fitness, and other metrics from BRAIN simulation. These are stored exactly as returned by the BRAIN API.",
      },
    ],
  },

  "/dashboard/submit": {
    key: "submit",
    title: "Submit Queue",
    steps: [
      {
        target: "submit-review-toggle",
        title: "Review toggle",
        description:
          "Enable or disable review-before-submit for the latest pipeline run. When enabled, alphas are held in this queue instead of being submitted automatically.",
      },
      {
        target: "submit-queue",
        title: "Queue items",
        description:
          "Each item shows the alpha expression and its current status. You can approve it for submission, reject it, or force-submit to bypass the review gate.",
      },
    ],
  },

  "/dashboard/lineage": {
    key: "lineage",
    title: "Lineage",
    steps: [
      {
        target: "lineage-forest",
        title: "Alpha lineage forest",
        description:
          "This tree view shows how alphas evolve. Parent alphas branch into mutation children, creating a family tree of expressions. Click any alpha to view its details.",
      },
    ],
  },

  "/dashboard/fields": {
    key: "fields",
    title: "Fields / KB",
    steps: [
      {
        target: "fields-explorer",
        title: "Field explorer",
        description:
          "The field catalog from BRAIN will appear here showing available datasets and fields you can use in alpha expressions. (Coming soon)",
      },
      {
        target: "fields-upload",
        title: "Knowledge base",
        description:
          "Upload .txt, .md, or .pdf documents to enrich the LLM's context when generating alphas. Documents are processed and their content is used to inform alpha generation.",
      },
    ],
  },

  "/dashboard/settings": {
    key: "settings",
    title: "Settings",
    steps: [
      {
        target: "settings-tenant",
        title: "Workspace info",
        description:
          "Your workspace name, slug, and seat limits. The BRAIN seat cap determines how many BRAIN accounts can be connected simultaneously.",
      },
      {
        target: "settings-defaults",
        title: "System defaults",
        description:
          "Auto-submit is OFF by default, pacing is set to limit−1, and mock mode shows whether BRAIN API calls are real or simulated. These are system-level settings.",
      },
    ],
  },

  "/dashboard/correlation": {
    key: "correlation",
    title: "Correlation",
    steps: [
      {
        target: "correlation-panel",
        title: "Alpha correlation",
        description:
          "Analyze correlation between your alphas to ensure portfolio diversity. Highly correlated alphas may be flagged or filtered.",
      },
    ],
  },
};
