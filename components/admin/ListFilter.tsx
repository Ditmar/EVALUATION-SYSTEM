"use client";

import { useEffect, useMemo, useState } from "react";

/** Clave de los elementos sin ningún valor (sin materia / sin etiqueta). */
const NONE = "__none__";

export interface FilterOption {
  key: string;
  name: string;
  count: number;
  /** true para la opción "Sin materia" / "Sin etiqueta". */
  isNone: boolean;
}

export interface FilterValue {
  key: string;
  name: string;
}

/**
 * Filtro de un listado del panel por un campo que puede tener varios valores
 * por elemento (materia: uno; etiquetas: varios). Se recuerda en
 * sessionStorage para que al entrar a un elemento y volver atrás siga aplicado.
 */
export function useListFilter<T>(
  storageKey: string,
  items: T[] | null,
  valuesOf: (item: T) => FilterValue[],
  noneLabel: string
) {
  const [selected, setSelected] = useState<string>("");

  useEffect(() => {
    setSelected(window.sessionStorage.getItem(storageKey) ?? "");
  }, [storageKey]);

  const options = useMemo<FilterOption[]>(() => {
    const byKey = new Map<string, FilterOption>();
    for (const item of items ?? []) {
      const values = valuesOf(item);
      const entries = values.length > 0 ? values : [{ key: NONE, name: noneLabel }];
      for (const { key, name } of entries) {
        const existing = byKey.get(key);
        if (existing) existing.count++;
        else byKey.set(key, { key, name, count: 1, isNone: key === NONE });
      }
    }
    // "Sin ..." al final; el resto en orden alfabético.
    return [...byKey.values()].sort((a, b) => Number(a.isNone) - Number(b.isNone) || a.name.localeCompare(b.name, "es"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  // Si el valor elegido no aparece en este listado, se muestran todos.
  const active = options.some((o) => o.key === selected) ? selected : "";

  const filtered = useMemo(() => {
    if (!active) return items ?? [];
    return (items ?? []).filter((item) => {
      const values = valuesOf(item);
      return active === NONE ? values.length === 0 : values.some((v) => v.key === active);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, active]);

  function select(key: string) {
    setSelected(key);
    if (key) window.sessionStorage.setItem(storageKey, key);
    else window.sessionStorage.removeItem(storageKey);
  }

  return { options, active, select, filtered, total: items?.length ?? 0 };
}

export function FilterBar({
  label,
  filter,
  renderName = (o) => o.name,
  minOptions = 2,
}: {
  label: string;
  filter: Pick<ReturnType<typeof useListFilter>, "options" | "active" | "select" | "total">;
  renderName?: (option: FilterOption) => React.ReactNode;
  /** Con menos opciones que esto no hay nada que filtrar y la barra no se muestra. */
  minOptions?: number;
}) {
  const { options, active, select, total } = filter;
  if (options.length < minOptions || options.every((o) => o.isNone)) return null;

  const chip = (key: string, name: React.ReactNode, count: number) => {
    const isActive = active === key;
    return (
      <button
        key={key || "all"}
        type="button"
        onClick={() => select(key)}
        aria-pressed={isActive}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors ${
          isActive
            ? "border-brand-600 bg-brand-600 text-white"
            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
        }`}
      >
        {name}
        <span className={`text-xs ${isActive ? "text-brand-100" : "text-slate-400"}`}>{count}</span>
      </button>
    );
  };

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label={`Filtrar por ${label.toLowerCase()}`}>
      <span className="mr-1 w-20 text-sm text-slate-500">{label}:</span>
      {chip("", "Todas", total)}
      {options.map((o) => chip(o.key, renderName(o), o.count))}
    </div>
  );
}
