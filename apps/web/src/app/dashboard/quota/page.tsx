import { QuotaGauge } from "@/components/quota-gauge";

export default function QuotaPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-mono text-2xl font-semibold">Quota</h1>
        <p className="mt-1 text-sm text-slate-400">
          Live remaining simulations from worker-reported snapshots
        </p>
      </div>
      <QuotaGauge />
    </div>
  );
}
