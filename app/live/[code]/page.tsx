import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { JOIN_CODE_PATTERN } from "@/lib/live/protocol";
import { AudienceApp } from "@/components/slides/live/AudienceApp";

export const metadata: Metadata = { title: "Clase en vivo" };
export const dynamic = "force-dynamic";

/**
 * A student's live session view. Participation and attendance are per
 * account: the Socket.IO handshake rejects anonymous visitors, and the
 * client then tries the silent refresh (the 15-minute access token may just
 * have expired) before sending them to log in with `?next=` back here. The
 * page itself can't decide that: the refresh cookie is scoped to
 * /api/student/auth and never reaches it.
 */
export default async function LiveAudiencePage({ params }: { params: { code: string } }) {
  if (!JOIN_CODE_PATTERN.test(params.code)) notFound();

  const session = await prisma.liveSession.findFirst({ where: { code: params.code, status: "ACTIVE" }, select: { id: true } });
  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
        <div className="max-w-sm rounded-2xl bg-white p-8 text-center shadow-card">
          <p className="text-lg font-semibold text-slate-900">No hay una clase en vivo con el código {params.code}</p>
          <p className="mt-2 text-sm text-slate-600">Revisa el código en la proyección; puede que la sesión ya haya terminado.</p>
          <a href="/live" className="btn-primary mt-6 inline-block">
            Escribir otro código
          </a>
        </div>
      </div>
    );
  }

  return <AudienceApp code={params.code} />;
}
