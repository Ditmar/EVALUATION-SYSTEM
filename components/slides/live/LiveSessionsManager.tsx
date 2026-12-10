"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

interface SessionRow {
  id: string;
  code: string;
  active: boolean;
  startedAt: string;
  endedAt: string | null;
  subjectName: string | null;
  participants: number;
  activities: number;
}

interface Props {
  presentation: { id: string; title: string; activityCount: number; errorCount: number };
  subjects: { id: string; name: string }[];
  terms: { id: string; label: string; open: boolean }[];
  sessions: SessionRow[];
}

function fmt(iso: string): string {
  return new Date(iso).toLocaleString("es-BO", { dateStyle: "medium", timeStyle: "short" });
}

/**
 * "Presentar en vivo": starts a session (optionally only for one subject's
 * students), opens the projector in a new window and the presenter console
 * here; lists past sessions with their attendance.
 */
export function LiveSessionsManager({ presentation, subjects, terms, sessions }: Props) {
  const router = useRouter();
  const [subjectId, setSubjectId] = useState("");
  const [termId, setTermId] = useState(() => terms.find((t) => t.open)?.id ?? terms[0]?.id ?? "");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    // Open synchronously (popup blockers), then point it at the projector.
    const projector = window.open("about:blank", "slides-projector");
    setStarting(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/presentations/${presentation.id}/live`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectId: subjectId || null, termId: subjectId ? termId || null : null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo iniciar la sesión.");
      const base = `/admin/slides/live/${data.session.id}`;
      if (projector) projector.location.href = base;
      router.push(`${base}?view=presenter`);
    } catch (e) {
      projector?.close();
      setError((e as Error).message);
      setStarting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/admin/slides/${presentation.id}`} className="text-sm text-slate-500 hover:text-slate-800">
          ← Editor
        </Link>
        <h1 className="ml-2 text-xl font-semibold text-slate-900">Presentar en vivo · {presentation.title}</h1>
      </div>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold text-slate-900">Nueva sesión en vivo</h2>
          <p className="mt-1 text-sm text-slate-600">
            Los estudiantes se unen desde <b>/live</b> con su cuenta y un código de 6 dígitos (o escaneando el QR: tecla <b>J</b> en la proyección). Al
            unirse queda registrada su asistencia. Esta presentación tiene <b>{presentation.activityCount}</b>{" "}
            {presentation.activityCount === 1 ? "actividad interactiva" : "actividades interactivas"}.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block font-medium text-slate-700">¿Quiénes pueden unirse?</span>
            <select className="input" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <option value="">Cualquier estudiante con cuenta</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  Solo inscritos en {s.name}
                </option>
              ))}
            </select>
          </label>
          {subjectId && (
            <label className="text-sm">
              <span className="mb-1 block font-medium text-slate-700">Gestión</span>
              <select className="input" value={termId} onChange={(e) => setTermId(e.target.value)}>
                <option value="">Cualquier gestión</option>
                {terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                    {t.open ? "" : " (cerrada)"}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {subjectId && <p className="text-xs text-slate-500">El reporte de asistencia listará también a los inscritos que no se unieron.</p>}

        {presentation.errorCount > 0 && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            La presentación tiene {presentation.errorCount} {presentation.errorCount === 1 ? "error" : "errores"}: corrígelos en el editor antes de presentar en vivo.
          </p>
        )}
        {error && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

        <button type="button" className="btn-primary" disabled={starting || presentation.errorCount > 0} onClick={start}>
          {starting ? "Iniciando…" : "▶ Iniciar sesión en vivo"}
        </button>
        <p className="text-xs text-slate-500">Se abre la proyección en otra ventana (llévala al proyector) y aquí queda la vista de presentador con los controles.</p>
      </section>

      <section className="card overflow-hidden">
        <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-slate-900">Sesiones anteriores</h2>
        {sessions.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500">Todavía no presentaste esta presentación en vivo.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                  {s.active ? "En curso" : "Finalizada"}
                </span>
                <span className="text-slate-900">{fmt(s.startedAt)}</span>
                <span className="text-slate-500">
                  {s.subjectName ?? "Abierta"} · 👥 {s.participants} · {s.activities} actividades
                </span>
                {s.active && <span className="font-mono text-slate-700">código {s.code}</span>}
                <span className="ml-auto flex gap-2">
                  {s.active && (
                    <>
                      <a href={`/admin/slides/live/${s.id}`} target="slides-projector" className="btn-secondary px-3 py-1.5">
                        Proyectar
                      </a>
                      <a href={`/admin/slides/live/${s.id}?view=presenter`} className="btn-secondary px-3 py-1.5">
                        Presentador
                      </a>
                    </>
                  )}
                  <Link href={`/admin/slides/live/${s.id}/report`} className="btn-secondary px-3 py-1.5">
                    Asistencia y resultados
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function EndLiveSessionButton({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={confirm ? "btn-primary bg-rose-600 hover:bg-rose-700" : "btn-secondary"}
      disabled={busy}
      onBlur={() => setConfirm(false)}
      onClick={async () => {
        if (!confirm) return setConfirm(true);
        setBusy(true);
        await fetch(`/api/admin/live/${sessionId}`, { method: "POST" }).catch(() => undefined);
        setBusy(false);
        setConfirm(false);
        router.refresh();
      }}
    >
      {confirm ? "¿Terminar la sesión?" : "Terminar sesión"}
    </button>
  );
}
