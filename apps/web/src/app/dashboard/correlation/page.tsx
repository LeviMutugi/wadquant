import { Panel } from "@/components/ui/panel";

export default function CorrelationPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-mono text-2xl font-semibold">Correlation</h1>
        <p className="mt-1 text-sm text-slate-400">
          PnL vector correlation matrix (placeholder)
        </p>
      </div>
      <Panel
        title="Portfolio correlation"
        description="Worker will populate pnlVector on alphas; this panel will render Pearson ρ heatmaps."
      >
        <div className="flex h-64 items-center justify-center border border-dashed border-slate-700 bg-slate-950/40" data-tour="correlation-panel">
          <div className="text-center">
            <div className="font-mono text-sm text-slate-500">
              CORRELATION_MATRIX_PLACEHOLDER
            </div>
            <p className="mt-2 max-w-sm text-xs text-slate-600">
              Once alphas carry stored <code className="text-slate-400">pnlVector</code>{" "}
              from BRAIN recordsets, the UI will compute pairwise correlation and
              flag |ρ| above the pipeline threshold.
            </p>
          </div>
        </div>
      </Panel>
    </div>
  );
}
