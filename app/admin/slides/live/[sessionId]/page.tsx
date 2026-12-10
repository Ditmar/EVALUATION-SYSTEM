import { notFound } from "next/navigation";
import { getAdminSessionForPage } from "@/lib/auth/require-admin";
import { findOwnLiveSession } from "@/lib/live/sessions";
import { LiveHost } from "@/components/slides/live/LiveHost";

/** Projector (default) or presenter console (?view=presenter) of a live session. */
export default async function LiveSessionPage({ params, searchParams }: { params: { sessionId: string }; searchParams: { view?: string } }) {
  const admin = await getAdminSessionForPage();
  if (!admin || admin.role !== "TEACHER") notFound();

  const session = await findOwnLiveSession(params.sessionId, admin.userId);
  if (!session) notFound();

  const base = `/admin/slides/live/${session.id}`;
  return (
    <LiveHost
      sessionId={session.id}
      markdown={session.markdownSnapshot}
      view={searchParams.view === "presenter" ? "presenter" : "projector"}
      projectorHref={base}
      presenterHref={`${base}?view=presenter`}
      reportHref={`${base}/report`}
      exitHref={`/admin/slides/${session.presentationId}/live`}
    />
  );
}
