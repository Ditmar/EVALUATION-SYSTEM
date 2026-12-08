// Gestiones académicas (ver modelo `AcademicTerm` en prisma/schema.prisma).
// Este archivo no importa Prisma: lo usan tanto rutas como componentes cliente.

export type TermStatus = "OPEN" | "CLOSED";

export interface TermRef {
  year: number;
  period: number;
}

export const TERM_PERIODS = [
  { value: 1, label: "Primer semestre" },
  { value: 2, label: "Segundo semestre" },
  { value: 3, label: "Verano" },
  { value: 4, label: "Invierno" },
] as const;

export const MIN_TERM_YEAR = 2000;
export const MAX_TERM_YEAR = 2100;

/** "1/2026", "2/2026", "Verano 2026", "Invierno 2026". */
export function termLabel({ year, period }: TermRef): string {
  if (period === 3) return `Verano ${year}`;
  if (period === 4) return `Invierno ${year}`;
  return `${period}/${year}`;
}

/**
 * Orden cronológico descendente (la más reciente primero). Dentro de un año:
 * Invierno va entre el 1.er y el 2.º semestre y Verano al final del año
 * (el curso de verano en Bolivia se dicta en dic–ene, tras el 2.º semestre).
 */
const PERIOD_ORDER: Record<number, number> = { 1: 1, 4: 2, 2: 3, 3: 4 };

export function compareTermsDesc(a: TermRef, b: TermRef): number {
  if (a.year !== b.year) return b.year - a.year;
  return (PERIOD_ORDER[b.period] ?? b.period) - (PERIOD_ORDER[a.period] ?? a.period);
}

/** La gestión por defecto al entrar al panel: la abierta más reciente, o la más reciente. */
export function pickDefaultTerm<T extends TermRef & { status: TermStatus }>(terms: T[]): T | null {
  const sorted = [...terms].sort(compareTermsDesc);
  return sorted.find((t) => t.status === "OPEN") ?? sorted[0] ?? null;
}

/** La gestión que normalmente sigue a `term`: 1→2 del mismo año, 2→1 del siguiente. */
export function nextTerm({ year, period }: TermRef): TermRef {
  if (period === 1) return { year, period: 2 };
  return { year: year + 1, period: 1 };
}
