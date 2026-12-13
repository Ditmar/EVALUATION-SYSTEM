import { NextResponse } from "next/server";
import { authorizationServerMetadata } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

/** RFC 8414. */
export async function GET() {
  return NextResponse.json(authorizationServerMetadata());
}
