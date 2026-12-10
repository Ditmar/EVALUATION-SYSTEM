import { NextRequest, NextResponse } from "next/server";
import { requireTeacher } from "@/lib/media/server";
import { buildLiveReport, findOwnLiveSession } from "@/lib/live/sessions";

function csvField(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  return /[",\n;]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

/** Attendance + points per activity as CSV (UTF-8 with BOM so Excel reads accents). */
export async function GET(request: NextRequest, { params }: { params: { sessionId: string } }) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;
  const own = await findOwnLiveSession(params.sessionId, auth.session.userId);
  if (!own) return NextResponse.json({ error: "Sesión no encontrada." }, { status: 404 });

  const report = await buildLiveReport(own.id);
  if (!report) return NextResponse.json({ error: "Sesión no encontrada." }, { status: 404 });

  const headers = ["Apellidos", "Nombres", "CI", "Asistencia", "Hora de ingreso", ...report.activities.map((a) => `${a.title} (${a.key})`), "Total", "Puesto"];
  const lines = [headers.map(csvField).join(",")];
  for (const s of report.students) {
    lines.push(
      [
        s.apellidos,
        s.nombres,
        s.ci,
        s.present ? "Presente" : "Ausente",
        s.joinedAt ? s.joinedAt.toISOString() : "",
        ...report.activities.map((a) => s.pointsByActivity[a.key] ?? ""),
        s.total,
        s.rank ?? "",
      ]
        .map(csvField)
        .join(",")
    );
  }
  const date = report.session.startedAt.toISOString().slice(0, 10);
  return new NextResponse("﻿" + lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="asistencia-${date}-${report.session.code}.csv"`,
    },
  });
}
