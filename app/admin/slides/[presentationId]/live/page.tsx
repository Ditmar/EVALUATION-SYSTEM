import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getAdminSessionForPage } from "@/lib/auth/require-admin";
import { findActivity, parsePresentation } from "@/lib/slides/parse-presentation";
import { termLabel } from "@/lib/terms";
import { LiveSessionsManager } from "@/components/slides/live/LiveSessionsManager";

/** Start a live session of a presentation and see past ones (attendance, results). */
export default async function PresentationLivePage({ params }: { params: { presentationId: string } }) {
  const session = await getAdminSessionForPage();
  if (!session || session.role !== "TEACHER") notFound();

  const presentation = await prisma.presentation.findFirst({ where: { id: params.presentationId, authorId: session.userId } });
  if (!presentation) notFound();

  const [subjects, terms, sessions] = await Promise.all([
    prisma.subject.findMany({ where: { createdById: session.userId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.academicTerm.findMany({ where: { createdById: session.userId }, orderBy: [{ year: "desc" }, { period: "desc" }], select: { id: true, year: true, period: true, status: true } }),
    prisma.liveSession.findMany({
      where: { presentationId: presentation.id, hostId: session.userId },
      orderBy: { startedAt: "desc" },
      select: { id: true, code: true, status: true, startedAt: true, endedAt: true, subject: { select: { name: true } }, _count: { select: { participants: true, activities: true } } },
    }),
  ]);

  const { deck, errors } = parsePresentation(presentation.markdownSource);
  const activityCount = deck.slides.filter((s) => findActivity(s.body)).length;

  return (
    <LiveSessionsManager
      presentation={{ id: presentation.id, title: presentation.title, activityCount, errorCount: errors.length }}
      subjects={subjects}
      terms={terms.map((t) => ({ id: t.id, label: termLabel(t), open: t.status === "OPEN" }))}
      sessions={sessions.map((s) => ({
        id: s.id,
        code: s.code,
        active: s.status === "ACTIVE",
        startedAt: s.startedAt.toISOString(),
        endedAt: s.endedAt?.toISOString() ?? null,
        subjectName: s.subject?.name ?? null,
        participants: s._count.participants,
        activities: s._count.activities,
      }))}
    />
  );
}
