import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTeacher } from "@/lib/media/server";
import { findOwnLiveSession } from "@/lib/live/sessions";
import type { LiveHub } from "@/lib/live/server/hub";

/**
 * Ends a live session from the panel (e.g. the projector window was closed).
 * Goes through the Socket.IO hub when this process runs it (`server.ts`), so
 * connected students are notified and timers are cleared; under plain
 * `next start` it just updates the DB.
 */
export async function POST(request: NextRequest, { params }: { params: { sessionId: string } }) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;
  const session = await findOwnLiveSession(params.sessionId, auth.session.userId);
  if (!session) return NextResponse.json({ error: "Sesión no encontrada." }, { status: 404 });
  if (session.status === "ENDED") return NextResponse.json({ ok: true });

  const hub = (globalThis as { __liveHub?: LiveHub }).__liveHub;
  if (hub) {
    await hub.endSession(session.id);
  } else {
    const now = new Date();
    await prisma.$transaction([
      prisma.liveActivity.updateMany({ where: { sessionId: session.id, status: "OPEN" }, data: { status: "CLOSED", closedAt: now } }),
      prisma.liveSession.update({ where: { id: session.id }, data: { status: "ENDED", endedAt: now } }),
    ]);
  }
  return NextResponse.json({ ok: true });
}
