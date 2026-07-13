import { SubmitQueuePanel } from "@/components/submit-queue";

export default function SubmitPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-mono text-2xl font-semibold">Submit queue</h1>
        <p className="mt-1 text-sm text-slate-400">
          Review gate and force-submit controls
        </p>
      </div>
      <SubmitQueuePanel />
    </div>
  );
}
