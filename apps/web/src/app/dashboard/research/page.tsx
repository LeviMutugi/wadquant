import { ResearchSandbox } from "@/components/research-sandbox";

export const metadata = {
  title: "Wadquant - Research Sandbox & Notebooks",
  description: "Explore financial data, backtest expressions using ace_lib.py, and run Python notebooks.",
};

export default function ResearchPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-mono text-2xl font-semibold text-slate-100">
          Research Sandbox & Notebooks
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Run interactive code scratchpads using <code className="bg-slate-900 px-1 py-0.5 rounded text-emerald-400 font-mono">ace_lib.py</code> and render/execute Jupyter Notebook cells.
        </p>
      </div>
      <ResearchSandbox />
    </div>
  );
}
