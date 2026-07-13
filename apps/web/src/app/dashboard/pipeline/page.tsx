import { PipelineConsole } from "@/components/pipeline-console";

export default function PipelinePage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-mono text-2xl font-semibold">Pipeline console</h1>
        <p className="mt-1 text-sm text-slate-400">
          Hybrid generation · pause / resume / kill · inject expressions
        </p>
      </div>
      <PipelineConsole />
    </div>
  );
}
