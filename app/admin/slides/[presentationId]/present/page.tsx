import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getAdminSessionForPage } from "@/lib/auth/require-admin";
import { PresentationViewer } from "@/components/slides/PresentationViewer";
import { PresenterConsole } from "@/components/slides/PresenterConsole";

/** Full-screen projector view (and, with ?view=presenter, the presenter console) of the saved version. */
export default async function PresentPage({ params, searchParams }: { params: { presentationId: string }; searchParams: { view?: string } }) {
  const session = await getAdminSessionForPage();
  if (!session || session.role !== "TEACHER") notFound();

  const presentation = await prisma.presentation.findFirst({ where: { id: params.presentationId, authorId: session.userId } });
  if (!presentation) notFound();

  const base = `/admin/slides/${presentation.id}`;
  if (searchParams.view === "presenter") {
    return <PresenterConsole markdown={presentation.markdownSource} syncId={presentation.id} projectorHref={`${base}/present`} />;
  }
  return (
    <PresentationViewer
      markdown={presentation.markdownSource}
      syncId={presentation.id}
      allowNotes
      exitHref={base}
      presenterHref={`${base}/present?view=presenter`}
      printHref={`${base}/print`}
    />
  );
}
