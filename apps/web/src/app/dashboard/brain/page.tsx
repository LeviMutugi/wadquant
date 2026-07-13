import { BrainConnectForm } from "@/components/brain-connect-form";

export default function BrainPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-mono text-2xl font-semibold">BRAIN Connect</h1>
        <p className="mt-1 text-sm text-slate-400">
          Credentials are encrypted at rest with AES-256-GCM.
        </p>
      </div>
      <BrainConnectForm />
    </div>
  );
}
