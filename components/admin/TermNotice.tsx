"use client";

import Link from "next/link";
import { useTerms } from "@/components/admin/TermProvider";

/**
 * Aviso sobre la gestión seleccionada: si no hay ninguna (hay que abrir una
 * antes de crear contenido) o si está cerrada (solo consulta/calificación).
 * `creating` = el aviso está en un formulario que crea algo en la gestión.
 */
export function TermNotice({ creating = false }: { creating?: boolean }) {
  const { terms, selectedTerm } = useTerms();
  if (terms === null) return null;

  if (!selectedTerm) {
    return (
      <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Todavía no hay ninguna gestión.{" "}
        <Link href="/admin/terms" className="font-medium underline">
          Abre una gestión
        </Link>{" "}
        para inscribir estudiantes y crear exámenes y laboratorios.
      </div>
    );
  }

  if (selectedTerm.status === "CLOSED") {
    return (
      <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        La gestión <strong>{selectedTerm.label}</strong> está cerrada
        {creating
          ? ": no se puede agregar contenido nuevo. Elige una gestión abierta en el menú lateral o reábrela en "
          : ". Los estudiantes ya no tienen acceso; puedes seguir revisando y calificando. Para reabrirla ve a "}
        <Link href="/admin/terms" className="font-medium underline">
          Gestiones
        </Link>
        .
      </div>
    );
  }

  if (creating) {
    return (
      <p className="mb-4 text-sm text-slate-500">
        Se creará en la gestión <strong className="text-slate-700">{selectedTerm.label}</strong> (cámbiala en el menú lateral).
      </p>
    );
  }

  return null;
}

/** true si se puede crear contenido en la gestión seleccionada. */
export function useCanCreateInTerm(): boolean {
  const { selectedTerm } = useTerms();
  return selectedTerm?.status === "OPEN";
}
