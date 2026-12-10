import Link from "next/link";
import { notFound } from "next/navigation";
import { getAdminSessionForPage } from "@/lib/auth/require-admin";
import { buildLiveReport, findOwnLiveSession } from "@/lib/live/sessions";
import { EndLiveSessionButton } from "@/components/slides/live/LiveSessionsManager";

const KIND: Record<string, string> = { poll: "Encuesta", quiz: "Pregunta", open: "Abierta", challenge: "Reto de código" };

function fmt(date: Date | null): string {
  return date ? date.toLocaleString("es-BO", { dateStyle: "medium", timeStyle: "short" }) : "—";
}

/** Attendance and points of a live session. */
export default async function LiveReportPage({ params }: { params: { sessionId: string } }) {
  const admin = await getAdminSessionForPage();
  if (!admin || admin.role !== "TEACHER") notFound();
  const own = await findOwnLiveSession(params.sessionId, admin.userId);
  if (!own) notFound();
  const report = await buildLiveReport(own.id);
  if (!report) notFound();

  const present = report.students.filter((s) => s.present).length;
  const { session } = report;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/admin/slides/${own.presentationId}/live`} className="text-sm text-slate-500 hover:text-slate-800">
          ← Sesiones en vivo
        </Link>
        <h1 className="ml-2 text-xl font-semibold text-slate-900">{session.title}</h1>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${session.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
          {session.status === "ACTIVE" ? "En curso" : "Finalizada"}
        </span>
        <div className="ml-auto flex gap-2">
          {session.status === "ACTIVE" && <EndLiveSessionButton sessionId={session.id} />}
          <a href={`/api/admin/live/${session.id}/export`} className="btn-secondary" download>
            Exportar CSV
          </a>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Inicio" value={fmt(session.startedAt)} />
        <Stat label="Materia" value={session.subjectName ?? "Abierta (cualquier estudiante)"} />
        <Stat label="Asistencia" value={session.subjectName ? `${present} de ${report.students.length}` : `${present}`} />
        <Stat label="Código" value={session.code} />
      </div>

      <section className="card overflow-hidden">
        <h2 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">Actividades</h2>
        {report.activities.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-500">No se inició ninguna actividad en esta sesión.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">Diap.</th>
                <th className="px-4 py-2">Actividad</th>
                <th className="px-4 py-2">Tipo</th>
                <th className="px-4 py-2 text-right">Respuestas</th>
                <th className="px-4 py-2 text-right">Promedio</th>
              </tr>
            </thead>
            <tbody>
              {report.activities.map((a) => (
                <tr key={a.key} className="border-t border-slate-100">
                  <td className="px-4 py-2 tabular-nums text-slate-500">{a.slideNumber}</td>
                  <td className="px-4 py-2">
                    {a.title} <span className="text-xs text-slate-400">({a.key})</span>
                    {a.status === "OPEN" && <span className="ml-2 text-xs text-emerald-700">abierta</span>}
                  </td>
                  <td className="px-4 py-2">{KIND[a.kind] ?? a.kind}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{a.responses}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {a.averagePoints} / {a.maxPoints}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card overflow-x-auto">
        <h2 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">Asistencia y puntos</h2>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2">Estudiante</th>
              <th className="px-4 py-2">CI</th>
              <th className="px-4 py-2">Asistencia</th>
              {report.activities.map((a) => (
                <th key={a.key} className="px-3 py-2 text-right" title={a.title}>
                  {a.slideNumber}. {a.key}
                </th>
              ))}
              <th className="px-4 py-2 text-right">Total</th>
              <th className="px-4 py-2 text-right">Puesto</th>
            </tr>
          </thead>
          <tbody>
            {report.students.length === 0 && (
              <tr>
                <td colSpan={5 + report.activities.length} className="px-4 py-6 text-slate-500">
                  Nadie se unió todavía.
                </td>
              </tr>
            )}
            {report.students.map((s) => (
              <tr key={s.studentId} className={`border-t border-slate-100 ${s.present ? "" : "text-slate-400"}`}>
                <td className="px-4 py-2">
                  {s.apellidos} {s.nombres}
                  {s.enrolled === false && <span className="ml-2 text-xs text-amber-700">no inscrito</span>}
                </td>
                <td className="px-4 py-2 tabular-nums">{s.ci}</td>
                <td className="px-4 py-2">{s.present ? <span className="text-emerald-700">Presente · {s.joinedAt?.toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" })}</span> : "Ausente"}</td>
                {report.activities.map((a) => (
                  <td key={a.key} className="px-3 py-2 text-right tabular-nums">
                    {s.pointsByActivity[a.key] ?? "—"}
                  </td>
                ))}
                <td className="px-4 py-2 text-right font-semibold tabular-nums">{s.total}</td>
                <td className="px-4 py-2 text-right tabular-nums">{s.rank ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card px-4 py-3">
      <p className="text-xs font-medium uppercase text-slate-500">{label}</p>
      <p className="mt-1 truncate font-semibold text-slate-900">{value}</p>
    </div>
  );
}
