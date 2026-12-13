import { NextRequest, NextResponse } from "next/server";
import { MCP_PATH } from "@/lib/mcp/config";
import { protectedResourceMetadata } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

/** RFC 9728: en la raíz y con la ruta del MCP añadida (los clientes prueban ambas). */
export async function GET(_request: NextRequest, { params }: { params: { path?: string[] } }) {
  const path = params.path ? `/${params.path.join("/")}` : "";
  if (path !== "" && path !== MCP_PATH) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(protectedResourceMetadata());
}
