import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { prisma } from "@/lib/db";
import { ADMIN_SESSION_COOKIE, STUDENT_ACCESS_COOKIE } from "@/lib/constants";
import { verifyAdminSession } from "@/lib/auth/admin-session";
import { verifyStudentAccessToken } from "@/lib/auth/student-session";
import { JOIN_CODE_PATTERN, LIVE_ERRORS, LIVE_NAMESPACE, SOCKET_PATH, shortName, type Ack } from "@/lib/live/protocol";
import { LiveError, LiveHub, audienceRoom, hostRoom, studentRoom, type LiveNamespace, type LiveSocket } from "./hub";

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    try {
      out[name] = decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      out[name] = part.slice(eq + 1).trim();
    }
  }
  return out;
}

function handshakeError(message: string): Error {
  return new Error(message);
}

/**
 * Who may connect, decided once per connection from the same httpOnly
 * cookies the rest of the app uses (the browser sends them with the
 * WebSocket handshake; same origin, so no CORS):
 * - host: an active TEACHER who owns the session;
 * - audience: a logged-in student, enrolled in the session's subject when it
 *   has one. Anonymous visitors cannot join. Joining records attendance.
 */
async function authenticate(socket: LiveSocket): Promise<void> {
  const auth = (socket.handshake.auth ?? {}) as Record<string, unknown>;
  const cookies = parseCookies(socket.handshake.headers.cookie);

  if (auth.role === "host" && typeof auth.sessionId === "string") {
    const token = cookies[ADMIN_SESSION_COOKIE];
    const admin = token ? await verifyAdminSession(token) : null;
    if (!admin) throw handshakeError(LIVE_ERRORS.unauthorized);
    const [user, session] = await Promise.all([
      prisma.user.findUnique({ where: { id: admin.userId }, select: { active: true, role: true } }),
      prisma.liveSession.findUnique({ where: { id: auth.sessionId }, select: { id: true, hostId: true } }),
    ]);
    if (!user?.active || user.role !== "TEACHER") throw handshakeError(LIVE_ERRORS.unauthorized);
    if (!session || session.hostId !== admin.userId) throw handshakeError(LIVE_ERRORS.notFound);
    socket.data = { role: "host", sessionId: session.id, userId: admin.userId };
    return;
  }

  if (auth.role === "audience" && typeof auth.code === "string") {
    const token = cookies[STUDENT_ACCESS_COOKIE];
    const payload = token ? await verifyStudentAccessToken(token) : null;
    if (!payload) throw handshakeError(LIVE_ERRORS.unauthorized);
    if (!JOIN_CODE_PATTERN.test(auth.code)) throw handshakeError(LIVE_ERRORS.notFound);

    const [student, session] = await Promise.all([
      prisma.student.findUnique({ where: { id: payload.studentId }, select: { id: true, nombres: true, apellidos: true } }),
      prisma.liveSession.findFirst({ where: { code: auth.code, status: "ACTIVE" }, orderBy: { startedAt: "desc" }, select: { id: true, subjectId: true, termId: true } }),
    ]);
    if (!student) throw handshakeError(LIVE_ERRORS.unauthorized);
    if (!session) throw handshakeError(LIVE_ERRORS.notFound);

    if (session.subjectId) {
      const enrolled = await prisma.enrollment.findFirst({
        where: { studentId: student.id, subjectId: session.subjectId, ...(session.termId ? { termId: session.termId } : {}) },
        select: { id: true },
      });
      if (!enrolled) throw handshakeError(LIVE_ERRORS.notEnrolled);
    }

    await prisma.liveParticipant.upsert({
      where: { sessionId_studentId: { sessionId: session.id, studentId: student.id } },
      create: { sessionId: session.id, studentId: student.id },
      update: { lastSeenAt: new Date() },
    });
    socket.data = { role: "audience", sessionId: session.id, studentId: student.id, name: shortName(student.nombres, student.apellidos) };
    return;
  }

  throw handshakeError(LIVE_ERRORS.unauthorized);
}

/** Wraps a handler so any failure becomes `{ ok: false, error }` instead of an unhandled rejection. */
function handle<T>(ack: Ack<T> | undefined, fn: () => Promise<T>): void {
  fn().then(
    (data) => ack?.({ ok: true, data }),
    (e: unknown) => {
      if (!(e instanceof LiveError)) console.error("[live]", e);
      ack?.({ ok: false, error: e instanceof LiveError ? e.message : "Error inesperado. Intenta de nuevo." });
    }
  );
}

function registerHost(hub: LiveHub, socket: LiveSocket): void {
  const { sessionId } = socket.data;
  socket.join(hostRoom(sessionId));
  handle(undefined, async () => {
    await hub.bootstrap(sessionId);
    await hub.sendHostState(socket);
  });

  socket.on("host:goto", (index) => handle(undefined, () => hub.goto(sessionId, index)));
  socket.on("activity:open", (p, ack) => handle(ack, async () => (await hub.openActivity(sessionId, String(p?.key)), null)));
  socket.on("activity:close", (p, ack) => handle(ack, async () => (await hub.closeActivity(sessionId, String(p?.key)), null)));
  socket.on("activity:extend", (p, ack) => handle(ack, async () => (await hub.extendActivity(sessionId, String(p?.key), Number(p?.seconds)), null)));
  socket.on("activity:reset", (p, ack) => handle(ack, async () => (await hub.resetActivity(sessionId, String(p?.key)), null)));
  socket.on("session:end", (_payload, ack) => handle(ack, async () => (await hub.endSession(sessionId), null)));
}

function registerAudience(hub: LiveHub, socket: LiveSocket): void {
  const { sessionId, studentId } = socket.data as { sessionId: string; studentId: string };
  socket.join([audienceRoom(sessionId), studentRoom(sessionId, studentId)]);
  handle(undefined, async () => {
    await hub.bootstrap(sessionId);
    await hub.sendAudienceState(socket);
    hub.broadcastHost(sessionId);
  });

  socket.on("activity:respond", (p, ack) => handle(ack, () => hub.respond(sessionId, studentId, String(p?.key), p?.value)));
  socket.on("challenge:run", (p, ack) => handle(ack, () => hub.runChallenge(sessionId, studentId, String(p?.key), p?.files, p?.stdin)));
  socket.on("challenge:submit", (p, ack) => handle(ack, () => hub.submitChallenge(sessionId, studentId, String(p?.key), p?.files)));

  socket.on("disconnect", () => {
    hub.broadcastHost(sessionId);
    prisma.liveParticipant
      .update({ where: { sessionId_studentId: { sessionId, studentId } }, data: { lastSeenAt: new Date() } })
      .catch(() => undefined);
  });
}

/**
 * Attaches the live-presentation Socket.IO server to the app's HTTP server
 * (see `server.ts`). `destroyUpgrade: false` leaves every other WebSocket
 * upgrade (Next.js HMR in development) alone.
 */
export function attachLiveServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    path: SOCKET_PATH,
    serveClient: false,
    destroyUpgrade: false,
    maxHttpBufferSize: 2e6,
    connectionStateRecovery: undefined,
  });
  const nsp = io.of(LIVE_NAMESPACE) as unknown as LiveNamespace;
  const hub = new LiveHub(nsp);
  // Next.js route handlers live in another module graph of the same process: they reach the hub through here.
  (globalThis as { __liveHub?: LiveHub }).__liveHub = hub;

  nsp.use((socket, next) => {
    authenticate(socket as LiveSocket).then(
      () => next(),
      (e: Error) => {
        if (!Object.values(LIVE_ERRORS).includes(e.message as never)) console.error("[live] handshake", e);
        next(Object.values(LIVE_ERRORS).includes(e.message as never) ? e : new Error(LIVE_ERRORS.unauthorized));
      }
    );
  });

  nsp.on("connection", (socket) => {
    const s = socket as LiveSocket;
    if (s.data.role === "host") registerHost(hub, s);
    else registerAudience(hub, s);
  });

  return io;
}
