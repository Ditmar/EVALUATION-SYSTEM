import { TermManager } from "@/components/admin/TermManager";

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-6 text-2xl font-semibold text-slate-900">Gestiones académicas</h1>
      <TermManager />
    </div>
  );
}
