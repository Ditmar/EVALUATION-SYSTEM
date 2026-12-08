"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { pickDefaultTerm, type TermStatus } from "@/lib/terms";

export interface AdminTerm {
  id: string;
  year: number;
  period: number;
  label: string;
  status: TermStatus;
  closedAt: string | null;
  enrollmentCount: number;
  examCount: number;
  laboratoryCount: number;
}

interface TermContextValue {
  /** null mientras carga. */
  terms: AdminTerm[] | null;
  /** La gestión con la que trabaja el panel (listados, importaciones). */
  selectedTerm: AdminTerm | null;
  selectTerm: (termId: string) => void;
  reload: () => Promise<void>;
}

const STORAGE_KEY = "admin.termId";

const TermContext = createContext<TermContextValue | null>(null);

/**
 * Gestión seleccionada en el panel administrativo. Se guarda en localStorage
 * para que se mantenga entre páginas y recargas; si la guardada ya no existe,
 * se usa la abierta más reciente.
 */
export function TermProvider({ children }: { children: ReactNode }) {
  const [terms, setTerms] = useState<AdminTerm[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const res = await fetch("/api/admin/terms");
    const data = await res.json().catch(() => ({}));
    setTerms(data.terms ?? []);
  }, []);

  useEffect(() => {
    setSelectedId(window.localStorage.getItem(STORAGE_KEY));
    reload();
  }, [reload]);

  const selectedTerm = useMemo(() => {
    if (!terms) return null;
    return terms.find((t) => t.id === selectedId) ?? pickDefaultTerm(terms);
  }, [terms, selectedId]);

  const selectTerm = useCallback((termId: string) => {
    setSelectedId(termId);
    window.localStorage.setItem(STORAGE_KEY, termId);
  }, []);

  const value = useMemo(() => ({ terms, selectedTerm, selectTerm, reload }), [terms, selectedTerm, selectTerm, reload]);

  return <TermContext.Provider value={value}>{children}</TermContext.Provider>;
}

export function useTerms(): TermContextValue {
  const ctx = useContext(TermContext);
  if (!ctx) throw new Error("useTerms debe usarse dentro de <TermProvider>.");
  return ctx;
}

/** `?termId=...` para los listados del panel (vacío si aún no hay gestión). */
export function termQuery(term: AdminTerm | null): string {
  return term ? `?termId=${encodeURIComponent(term.id)}` : "";
}
