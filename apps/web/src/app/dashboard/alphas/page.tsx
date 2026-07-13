import { AlphasTable } from "@/components/alphas-table";

export default function AlphasPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-mono text-2xl font-semibold">Alphas</h1>
        <p className="mt-1 text-sm text-slate-400">
          Stored metrics and is.checks only — never fabricated client-side
        </p>
      </div>
      <AlphasTable />
    </div>
  );
}
