import { ConnectorManager } from "@/components/admin/ConnectorManager";

export default function ConnectorsPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-1 text-2xl font-semibold text-slate-900">Conectar IA</h1>
      <p className="mb-6 text-sm text-slate-500">
        Usa la IA que prefieras para preparar exámenes, laboratorios, diapositivas y artículos directamente en tu cuenta.
      </p>
      <ConnectorManager />
    </div>
  );
}
