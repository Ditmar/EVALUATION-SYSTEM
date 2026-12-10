import { randomInt } from "node:crypto";
import { prisma } from "@/lib/db";
import { plainText } from "@/lib/slides/mdast";
import { parsePresentation, findActivity } from "@/lib/slides/parse-presentation";
import { shortName } from "./protocol";

/** A 6-digit code no other ACTIVE session is using (codes of ended sessions can be reused). */
export async function generateJoinCode(): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const taken = await prisma.liveSession.findFirst({ where: { code, status: "ACTIVE" }, select: { id: true } });
    if (!taken) return code;
  }
  throw new Error("No se pudo generar un código de sesión libre.");
}

export async function findOwnLiveSession(sessionId: string, userId: string) {
  return prisma.liveSession.findFirst({ where: { id: sessionId, hostId: userId } });
}

export interface LiveReport {
  session: { id: string; code: string; title: string; status: string; startedAt: Date; endedAt: Date | null; subjectName: string | null; termId: string | null };
  activities: Array<{ key: string; kind: string; slideNumber: number; title: string; status: string; maxPoints: number; responses: number; averagePoints: number }>;
  students: Array<{
    studentId: string;
    ci: string;
    nombres: string;
    apellidos: string;
    name: string;
    present: boolean;
    joinedAt: Date | null;
    /** Enrolled in the session's subject (null when the session has no subject). */
    enrolled: boolean | null;
    pointsByActivity: Record<string, number | null>;
    total: number;
    rank: number | null;
  }>;
}

/**
 * Attendance and points of a live session. With a subject, every enrolled
 * student is listed (present or absent); otherwise only those who joined.
 */
export async function buildLiveReport(sessionId: string): Promise<LiveReport | null> {
  const session = await prisma.liveSession.findUnique({
    where: { id: sessionId },
    include: {
      subject: { select: { name: true } },
      participants: { include: { student: { select: { id: true, ci: true, nombres: true, apellidos: true } } } },
      activities: { include: { responses: { select: { studentId: true, points: true } } }, orderBy: { openedAt: "asc" } },
    },
  });
  if (!session) return null;

  const { deck } = parsePresentation(session.markdownSnapshot);
  const defs = new Map<string, { slideNumber: number; title: string; points: number }>();
  deck.slides.forEach((slide, i) => {
    const def = findActivity(slide.body);
    if (def && !defs.has(def.key)) {
      const title = slide.title ? plainText(slide.title).trim() : "";
      defs.set(def.key, { slideNumber: i + 1, title: title || `Diapositiva ${i + 1}`, points: def.points });
    }
  });

  const enrolled = session.subjectId
    ? await prisma.enrollment.findMany({
        where: { subjectId: session.subjectId, ...(session.termId ? { termId: session.termId } : {}) },
        select: { student: { select: { id: true, ci: true, nombres: true, apellidos: true } } },
      })
    : [];
  const enrolledIds = new Set(enrolled.map((e) => e.student.id));
  const joined = new Map(session.participants.map((p) => [p.studentId, p]));

  const people = new Map<string, { id: string; ci: string; nombres: string; apellidos: string }>();
  for (const e of enrolled) people.set(e.student.id, e.student);
  for (const p of session.participants) people.set(p.student.id, p.student);

  const totals = new Map<string, number>();
  const points = new Map<string, Record<string, number>>();
  for (const activity of session.activities) {
    for (const r of activity.responses) {
      if (activity.status === "CLOSED") totals.set(r.studentId, (totals.get(r.studentId) ?? 0) + r.points);
      const row = points.get(r.studentId) ?? {};
      row[activity.key] = r.points;
      points.set(r.studentId, row);
    }
  }

  const students = [...people.values()]
    .map((s) => {
      const p = joined.get(s.id);
      const total = totals.get(s.id) ?? 0;
      const mine = points.get(s.id) ?? {};
      return {
        studentId: s.id,
        ci: s.ci,
        nombres: s.nombres,
        apellidos: s.apellidos,
        name: shortName(s.nombres, s.apellidos),
        present: Boolean(p),
        joinedAt: p?.joinedAt ?? null,
        enrolled: session.subjectId ? enrolledIds.has(s.id) : null,
        pointsByActivity: Object.fromEntries(session.activities.map((a) => [a.key, mine[a.key] ?? null])),
        total,
        rank: p ? 1 + [...totals.values()].filter((t) => t > total).length : null,
      };
    })
    .sort((a, b) => a.apellidos.localeCompare(b.apellidos, "es") || a.nombres.localeCompare(b.nombres, "es"));

  return {
    session: {
      id: session.id,
      code: session.code,
      title: session.title,
      status: session.status,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      subjectName: session.subject?.name ?? null,
      termId: session.termId,
    },
    activities: session.activities.map((a) => {
      const def = defs.get(a.key);
      const total = a.responses.reduce((s, r) => s + r.points, 0);
      return {
        key: a.key,
        kind: a.kind,
        slideNumber: def?.slideNumber ?? a.slideIndex + 1,
        title: def?.title ?? a.key,
        status: a.status,
        maxPoints: def?.points ?? 0,
        responses: a.responses.length,
        averagePoints: a.responses.length ? Math.round(total / a.responses.length) : 0,
      };
    }),
    students,
  };
}
