import { LlmKeysForm } from "@/components/llm-keys-form";

export default function LlmPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-mono text-2xl font-semibold">BYOK LLM Keys</h1>
        <p className="mt-1 text-sm text-slate-400">
          Bring your own keys — encrypted with the same AES-256-GCM vault.
        </p>
      </div>
      <LlmKeysForm />
    </div>
  );
}
