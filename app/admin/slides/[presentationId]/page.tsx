import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getAdminSessionForPage } from "@/lib/auth/require-admin";
import { SlideEditor } from "@/components/slides/SlideEditor";

export default async function EditPresentationPage({ params }: { params: { presentationId: string } }) {
  const session = await getAdminSessionForPage();
  if (!session || session.role !== "TEACHER") notFound();

  const presentation = await prisma.presentation.findFirst({ where: { id: params.presentationId, authorId: session.userId } });
  if (!presentation) notFound();

  return (
    <SlideEditor
      key={presentation.id}
      initial={{
        id: presentation.id,
        slug: presentation.slug,
        status: presentation.status,
        markdownSource: presentation.markdownSource,
        updatedAt: presentation.updatedAt.toISOString(),
      }}
    />
  );
}
