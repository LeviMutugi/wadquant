import { LineageTree } from "@/components/lineage-tree";

export default function LineagePage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-mono text-2xl font-semibold">Lineage</h1>
        <p className="mt-1 text-sm text-slate-400">
          Mutation / parent-child trees for generated alphas
        </p>
      </div>
      <LineageTree />
    </div>
  );
}
