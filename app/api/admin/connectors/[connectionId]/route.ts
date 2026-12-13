import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTeacher } from "@/lib/media/server";

/** Desconecta la IA: sus tokens dejan de servir en la siguiente petición. */
export async function DELETE(request: NextRequest, { params }: { params: { connectionId: string } }) {
  const auth = await requireTeacher(request);
  if ("response" in auth) return auth.response;

  const { count } = await prisma.mcpConnection.deleteMany({ where: { id: params.connectionId, userId: auth.session.userId } });
  if (count === 0) return NextResponse.json({ error: "Conexión no encontrada." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
