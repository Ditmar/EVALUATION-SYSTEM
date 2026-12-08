"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/ToastProvider";
import { useTerms, type AdminTerm } from "@/components/admin/TermProvider";
import { TERM_PERIODS, compareTermsDesc, nextTerm, termLabel } from "@/lib/terms";

interface ReusableItem {
  id: string;
  title: string;
  subjectName: string | null;
}

function ReuseChecklist({
  title,
  items,
  selected,
  onChange,
}: {
  title: string;
  items: ReusableItem[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-slate-500">No hay {title.toLowerCase()} en esa gestión.</p>;
  }
  const allChecked = items.every((i) => selected.has(i.id));
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <h4 className="text-sm font-medium text-slate-700">
          {title} ({items.filter((i) => selected.has(i.id)).length}/{items.length})
        </h4>
        <button
          type="button"
          className="text-xs text-brand-600 hover:underline"
          onClick={() => onChange(allChecked ? new Set() : new Set(items.map((i) => i.id)))}
        >
          {allChecked ? "Ninguno" : "Todos"}
        </button>
      </div>
      <ul className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
        {items.map((item) => (
          <li key={item.id}>
            <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-0.5 text-sm hover:bg-slate-50">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={selected.has(item.id)}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(item.id);
                  else next.delete(item.id);
                  onChange(next);
                }}
              />
              <span>
                {item.title}
                {item.subjectName && <span className="text-slate-400"> · {item.subjectName}</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NewTermForm({ terms }: { terms: AdminTerm[] }) {
  const { showToast } = useToast();
  const { reload, selectTerm } = useTerms();

  const latest = useMemo(() => [...terms].sort(compareTermsDesc)[0] ?? null, [terms]);
  const suggested = latest ? nextTerm(latest) : { year: new Date().getFullYear(), period: new Date().getMonth() < 6 ? 1 : 2 };

  const [year, setYear] = useState(String(suggested.year));
  const [period, setPeriod] = useState(String(suggested.period));
  const [sourceTermId, setSourceTermId] = useState(latest?.id ?? "");
  const [exams, setExams] = useState<ReusableItem[] | null>(null);
  const [labs, setLabs] = useState<ReusableItem[] | null>(null);
  const [examIds, setExamIds] = useState<Set<string>>(new Set());
  const [labIds, setLabIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setExams(null);
    setLabs(null);
    setExamIds(new Set());
    setLabIds(new Set());
    if (!sourceTermId) return;
    const q = `?termId=${encodeURIComponent(sourceTermId)}`;
    fetch(`/api/admin/exams${q}`)
      .then((res) => res.json())
      .then((data) => {
        const items: ReusableItem[] = (data.exams ?? []).map(
          (e: { id: string; title: string; materia: { name: string } | null }) => ({
            id: e.id,
            title: e.title,
            subjectName: e.materia?.name ?? null,
          })
        );
        setExams(items);
        setExamIds(new Set(items.map((i) => i.id)));
      });
    fetch(`/api/admin/laboratories${q}`)
      .then((res) => res.json())
      .then((data) => {
        const items: ReusableItem[] = (data.laboratories ?? []).map(
          (l: { id: string; title: string; subject: { name: string } }) => ({
            id: l.id,
            title: l.title,
            subjectName: l.subject.name,
          })
        );
        setLabs(items);
        setLabIds(new Set(items.map((i) => i.id)));
      });
  }, [sourceTermId]);

  const yearNumber = Number(year);
  const validYear = Number.isInteger(yearNumber) && yearNumber >= 2000 && yearNumber <= 2100;
  const label = validYear ? termLabel({ year: yearNumber, period: Number(period) }) : "";

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!validYear) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/terms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year: yearNumber,
          period: Number(period),
          examIds: sourceTermId ? [...examIds] : [],
          laboratoryIds: sourceTermId ? [...labIds] : [],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "No se pudo abrir la gestión.", "error");
        return;
      }
      await reload();
      selectTerm(data.term.id);
      const { exams: nExams, laboratories: nLabs } = data.reused;
      showToast(
        `Gestión ${data.term.label} abierta` +
          (nExams + nLabs > 0 ? `: se reutilizaron ${nExams} examen(es) y ${nLabs} laboratorio(s) como borradores.` : "."),
        "success"
      );
      for (const message of data.errors ?? []) showToast(message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <h2 className="mb-1 font-medium text-slate-900">Abrir nueva gestión</h2>
      <p className="mb-4 text-sm text-slate-500">
        Cada gestión tiene sus propios inscritos, exámenes y laboratorios. Puedes reutilizar los de una gestión anterior:
        se copian sin intentos ni entregas y quedan como borrador para que los revises antes de publicarlos.
      </p>
      <form onSubmit={handleCreate} className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label text-xs">Periodo</label>
            <Select value={period} onChange={(e) => setPeriod(e.target.value)} className="w-48">
              {TERM_PERIODS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="label text-xs">Año</label>
            <Input type="number" value={year} onChange={(e) => setYear(e.target.value)} className="w-28" min={2000} max={2100} />
          </div>
          <div className="min-w-[200px] flex-1">
            <label className="label text-xs">Reutilizar exámenes y laboratorios de</label>
            <Select value={sourceTermId} onChange={(e) => setSourceTermId(e.target.value)}>
              <option value="">— No reutilizar nada —</option>
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {sourceTermId && (
          <div className="grid gap-4 md:grid-cols-2">
            {exams === null || labs === null ? (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Spinner /> Cargando...
              </div>
            ) : (
              <>
                <ReuseChecklist title="Exámenes" items={exams} selected={examIds} onChange={setExamIds} />
                <ReuseChecklist title="Laboratorios" items={labs} selected={labIds} onChange={setLabIds} />
              </>
            )}
          </div>
        )}

        <Button type="submit" disabled={saving || !validYear}>
          {saving ? "Abriendo..." : label ? `Abrir gestión ${label}` : "Abrir gestión"}
        </Button>
      </form>
    </Card>
  );
}

export function TermManager() {
  const router = useRouter();
  const { showToast } = useToast();
  const { terms, selectedTerm, selectTerm, reload } = useTerms();
  const [closing, setClosing] = useState<AdminTerm | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function setStatus(term: AdminTerm, status: "OPEN" | "CLOSED") {
    setBusyId(term.id);
    try {
      const res = await fetch(`/api/admin/terms/${term.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "No se pudo actualizar la gestión.", "error");
        return;
      }
      await reload();
      showToast(status === "CLOSED" ? `Gestión ${term.label} cerrada.` : `Gestión ${term.label} reabierta.`, "success");
      setClosing(null);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(term: AdminTerm) {
    setBusyId(term.id);
    try {
      const res = await fetch(`/api/admin/terms/${term.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "No se pudo eliminar la gestión.", "error");
        return;
      }
      await reload();
      showToast(`Gestión ${term.label} eliminada.`, "success");
    } finally {
      setBusyId(null);
    }
  }

  if (terms === null) {
    return (
      <div className="flex items-center gap-2 text-slate-500">
        <Spinner /> Cargando gestiones...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <NewTermForm key={terms.length} terms={terms} />

      <Card>
        <h2 className="mb-3 font-medium text-slate-900">Gestiones</h2>
        {terms.length === 0 ? (
          <p className="text-sm text-slate-500">Todavía no abriste ninguna gestión.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Gestión</th>
                  <th className="py-2 pr-4">Estado</th>
                  <th className="py-2 pr-4">Inscripciones</th>
                  <th className="py-2 pr-4">Exámenes</th>
                  <th className="py-2 pr-4">Laboratorios</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {terms.map((t) => {
                  const empty = t.enrollmentCount + t.examCount + t.laboratoryCount === 0;
                  return (
                    <tr key={t.id} className="border-t border-slate-100">
                      <td className="py-2 pr-4 font-medium text-slate-900">
                        {t.label}
                        {selectedTerm?.id === t.id && <span className="ml-2 text-xs font-normal text-brand-600">(en uso)</span>}
                      </td>
                      <td className="py-2 pr-4">
                        <Badge tone={t.status === "OPEN" ? "green" : "gray"}>{t.status === "OPEN" ? "Abierta" : "Cerrada"}</Badge>
                      </td>
                      <td className="py-2 pr-4">{t.enrollmentCount}</td>
                      <td className="py-2 pr-4">{t.examCount}</td>
                      <td className="py-2 pr-4">{t.laboratoryCount}</td>
                      <td className="py-2 text-right">
                        <div className="flex items-center justify-end gap-4 whitespace-nowrap">
                          <button
                            type="button"
                            className="text-sm text-brand-600 hover:underline"
                            onClick={() => {
                              selectTerm(t.id);
                              router.push("/admin");
                            }}
                          >
                            Trabajar en ella
                          </button>
                          {t.status === "OPEN" ? (
                            <button
                              type="button"
                              className="text-sm text-amber-700 hover:underline disabled:text-slate-300"
                              disabled={busyId === t.id}
                              onClick={() => setClosing(t)}
                            >
                              Cerrar
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="text-sm text-emerald-700 hover:underline disabled:text-slate-300"
                              disabled={busyId === t.id}
                              onClick={() => setStatus(t, "OPEN")}
                            >
                              Reabrir
                            </button>
                          )}
                          <button
                            type="button"
                            className="text-sm text-red-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-300 disabled:no-underline"
                            disabled={!empty || busyId === t.id}
                            title={empty ? undefined : "Solo se puede eliminar una gestión vacía; ciérrala en su lugar."}
                            onClick={() => handleDelete(t)}
                          >
                            Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={closing !== null}
        title={closing ? `Cerrar gestión ${closing.label}` : ""}
        onClose={() => busyId === null && setClosing(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setClosing(null)} disabled={busyId !== null}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={() => closing && setStatus(closing, "CLOSED")} disabled={busyId !== null}>
              {busyId ? "Cerrando..." : "Cerrar gestión"}
            </Button>
          </>
        }
      >
        <ul className="list-inside list-disc space-y-1">
          <li>Los estudiantes ya no podrán ver ni responder sus laboratorios y exámenes.</li>
          <li>Tú podrás seguir revisando y calificando las entregas e intentos.</li>
          <li>No se podrán crear exámenes, laboratorios ni inscripciones nuevas en ella.</li>
          <li>Puedes reabrirla cuando quieras; nada se borra.</li>
        </ul>
      </Modal>
    </div>
  );
}
