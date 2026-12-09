import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getAdminSessionForPage } from "@/lib/auth/require-admin";
import { PrintDeck } from "@/components/slides/PrintDeck";

export default async function PrintPresentationPage({ params }: { params: { presentationId: string } }) {
  const session = await getAdminSessionForPage();
  if (!session || session.role !== "TEACHER") notFound();

  const presentation = await prisma.presentation.findFirst({ where: { id: params.presentationId, authorId: session.userId } });
  if (!presentation) notFound();

  return <PrintDeck markdown={presentation.markdownSource} backHref={`/admin/slides/${presentation.id}`} />;
}
