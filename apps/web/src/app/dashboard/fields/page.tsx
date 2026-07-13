import { FieldsKbPanel } from "@/components/fields-kb-panel";

export default function FieldsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-mono text-2xl font-semibold">Fields / KB</h1>
        <p className="mt-1 text-sm text-slate-400">
          Field explorer placeholder and knowledge document uploads
        </p>
      </div>
      <FieldsKbPanel />
    </div>
  );
}
