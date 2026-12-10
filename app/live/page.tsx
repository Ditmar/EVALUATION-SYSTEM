import type { Metadata } from "next";
import { JoinCodeForm } from "@/components/slides/live/JoinCodeForm";

export const metadata: Metadata = { title: "Unirse a la clase en vivo" };

/** Entry point announced on the projector: "Únete en <sitio>/live". */
export default function LiveJoinPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 text-center shadow-card">
        <h1 className="text-2xl font-bold text-slate-900">Clase en vivo</h1>
        <p className="mt-2 text-sm text-slate-600">Escribe el código que aparece en la proyección. Necesitas tu cuenta de estudiante.</p>
        <JoinCodeForm />
      </div>
    </div>
  );
}
