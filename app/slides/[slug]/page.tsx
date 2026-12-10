import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { stripInteractiveSecrets, stripSpeakerNotes } from "@/lib/slides/source";
import { PresentationViewer } from "@/components/slides/PresentationViewer";
import { PrintDeck } from "@/components/slides/PrintDeck";

async function findPublished(slug: string) {
  return prisma.presentation.findFirst({ where: { slug, status: "PUBLISHED" } });
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const presentation = await findPublished(params.slug);
  return presentation ? { title: presentation.title, description: presentation.description ?? undefined } : { title: "Presentación" };
}

/**
 * Public, read-only view of a published presentation. Speaker notes, quiz
 * answers and challenge tests are stripped on the server: the rest of the
 * Markdown is sent to the browser as-is.
 * `?print=1` renders the PDF layout.
 */
export default async function PublicPresentationPage({ params, searchParams }: { params: { slug: string }; searchParams: { print?: string } }) {
  const presentation = await findPublished(params.slug);
  if (!presentation) notFound();

  const markdown = stripInteractiveSecrets(stripSpeakerNotes(presentation.markdownSource));
  if (searchParams.print) return <PrintDeck markdown={markdown} backHref={`/slides/${presentation.slug}`} />;
  return <PresentationViewer markdown={markdown} printHref={`/slides/${presentation.slug}?print=1`} />;
}
