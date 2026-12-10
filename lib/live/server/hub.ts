import { Prisma, type LiveActivity, type LiveSession } from "@prisma/client";
import type { Namespace, Socket } from "socket.io";
import { prisma } from "@/lib/db";
import { RateLimiter } from "@/lib/rate-limit";
import { codeRunSemaphore } from "@/lib/code-runner/concurrency";
import { resolveRunFiles, resolveStdin } from "@/lib/code-runner/files";
import { executeOnPiston, PistonUnavailableError } from "@/lib/code-runner/piston-client";
import type { IdeFile, RunResult } from "@/lib/code-runner/types";
import { parsePresentation, findActivity } from "@/lib/slides/parse-presentation";
import type { ActivityDef, ChallengeActivity, PresentationDeck } from "@/lib/slides/types";
import {
  shortName,
  type ActivityResults,
  type ActivityState,
  type AudienceSnapshot,
  type ChallengeSubmitResult,
  type ChallengeTestResult,
  type ClientToServerEvents,
  type HostSnapshot,
  type LeaderboardEntry,
  type MyResponse,
  type ServerToClientEvents,
} from "@/lib/live/protocol";
import { audienceActivity, audienceSlide } from "@/lib/live/sanitize";
import {
  challengePoints,
  countChoices,
  groupWords,
  isQuizCorrect,
  outputMatches,
  participationPoints,
  quizPoints,
  rankBy,
  validateAnswer,
} from "@/lib/live/scoring";

export interface SocketData {
  role: "host" | "audience";
  sessionId: string;
  userId?: string;
  studentId?: string;
  name?: string;
}

export type LiveNamespace = Namespace<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
export type LiveSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

export const hostRoom = (sessionId: string) => `h:${sessionId}`;
export const audienceRoom = (sessionId: string) => `a:${sessionId}`;

/** User-facing error: its message is sent back to the client as-is. */
export class LiveError extends Error {}

interface DeckEntry {
  deck: PresentationDeck;
  activities: Map<string, { def: ActivityDef; slideIndex: number }>;
}

type ResponseRow = { studentId: string; value: Prisma.JsonValue; points: number; isCorrect: boolean | null; attempts: number };

/** Answers arriving this late after `closesAt` are still accepted (network latency, clock skew). */
const LATE_GRACE_MS = 1500;
const HOST_THROTTLE_MS = 250;
const RANKING_SIZE = 10;
const LEADERBOARD_SIZE = 10;
const MAX_ACTUAL_OUTPUT = 2000;

const respondLimiter = new RateLimiter(30, 60_000);
const runLimiter = new RateLimiter(Number(process.env.CODE_RUN_RATE_PER_MIN) || 10, 60_000);
const submitLimiter = new RateLimiter(6, 60_000);

function ms(date: Date | null | undefined): number | null {
  return date ? date.getTime() : null;
}

function asObject(value: Prisma.JsonValue): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/**
 * State and rules of every live session served by this process. The DB is
 * the source of truth (sessions, activities, responses survive a restart);
 * in memory there are only caches and the auto-close timers, which are
 * re-armed from the DB the first time a session is touched after a restart.
 * Single-instance, like `RateLimiter`: running several app replicas would
 * need the Socket.IO Redis adapter and a shared timer owner.
 */
export class LiveHub {
  private decks = new Map<string, DeckEntry>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private hostTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private bootstrapped = new Set<string>();

  constructor(private readonly nsp: LiveNamespace) {}

  // -------------------------------------------------------------------------
  // Loading
  // -------------------------------------------------------------------------

  async session(sessionId: string) {
    const session = await prisma.liveSession.findUnique({ where: { id: sessionId }, include: { subject: { select: { name: true } } } });
    if (!session) throw new LiveError("La sesión no existe.");
    return session;
  }

  deck(session: Pick<LiveSession, "id" | "markdownSnapshot">): DeckEntry {
    let entry = this.decks.get(session.id);
    if (!entry) {
      const { deck } = parsePresentation(session.markdownSnapshot);
      const activities = new Map<string, { def: ActivityDef; slideIndex: number }>();
      deck.slides.forEach((slide, i) => {
        const def = findActivity(slide.body);
        if (def && !activities.has(def.key)) activities.set(def.key, { def, slideIndex: i });
      });
      entry = { deck, activities };
      this.decks.set(session.id, entry);
    }
    return entry;
  }

  /** Re-arms auto-close timers (and closes overdue activities) after a restart. */
  async bootstrap(sessionId: string): Promise<void> {
    if (this.bootstrapped.has(sessionId)) return;
    this.bootstrapped.add(sessionId);
    const open = await prisma.liveActivity.findMany({ where: { sessionId, status: "OPEN" } });
    for (const row of open) this.schedule(row);
  }

  private schedule(row: Pick<LiveActivity, "id" | "sessionId" | "closesAt">) {
    clearTimeout(this.timers.get(row.id));
    this.timers.delete(row.id);
    if (!row.closesAt) return;
    const delay = Math.max(0, row.closesAt.getTime() - Date.now());
    this.timers.set(
      row.id,
      setTimeout(() => {
        this.timers.delete(row.id);
        this.closeActivityById(row.sessionId, row.id).catch((e) => console.error("[live] auto-close", e));
      }, delay)
    );
  }

  // -------------------------------------------------------------------------
  // Aggregation
  // -------------------------------------------------------------------------

  private async participants(sessionId: string) {
    const rows = await prisma.liveParticipant.findMany({
      where: { sessionId },
      orderBy: { joinedAt: "asc" },
      select: { studentId: true, joinedAt: true, student: { select: { nombres: true, apellidos: true } } },
    });
    return rows.map((r) => ({ studentId: r.studentId, joinedAt: r.joinedAt, name: shortName(r.student.nombres, r.student.apellidos) }));
  }

  /** Session totals, counting only closed activities (points stay hidden while an activity is open). */
  private async totals(sessionId: string): Promise<Map<string, number>> {
    const rows = await prisma.liveResponse.groupBy({
      by: ["studentId"],
      where: { activity: { sessionId, status: "CLOSED" } },
      _sum: { points: true },
    });
    return new Map(rows.map((r) => [r.studentId, r._sum.points ?? 0]));
  }

  private leaderboard(names: Map<string, string>, totals: Map<string, number>, size: number): LeaderboardEntry[] {
    const entries = [...totals.entries()].map(([studentId, total]) => ({ studentId, name: names.get(studentId) ?? "Estudiante", total }));
    return rankBy(entries, (e) => e.total).slice(0, size);
  }

  private state(key: string, def: ActivityDef, slideIndex: number, row: (LiveActivity & { _count?: { responses: number } }) | null): ActivityState {
    return {
      key,
      kind: def.kind,
      slideIndex,
      phase: !row ? "idle" : row.status === "OPEN" ? "open" : "closed",
      openedAt: ms(row?.openedAt),
      closesAt: ms(row?.closesAt),
      closedAt: ms(row?.closedAt),
      responseCount: row?._count?.responses ?? 0,
    };
  }

  private results(
    def: ActivityDef,
    row: LiveActivity,
    responses: ResponseRow[],
    names: Map<string, string>,
    totals: Map<string, number>,
    participantCount: number
  ): ActivityResults {
    const closed = row.status === "CLOSED";
    const base: ActivityResults = {
      key: def.key,
      kind: def.kind,
      responseCount: responses.length,
      participantCount,
      counts: null,
      correct: null,
      correctCount: null,
      words: null,
      testPassCounts: null,
      fullPasses: null,
      averagePoints: responses.length ? Math.round(responses.reduce((s, r) => s + r.points, 0) / responses.length) : 0,
      ranking: [],
    };

    if (def.kind === "poll" || def.kind === "quiz") {
      const answers = responses.map((r) => ({ choices: (asObject(r.value).choices as number[] | undefined) ?? [] }));
      base.counts = countChoices(def.options.length, answers);
      if (def.kind === "quiz") {
        base.correct = def.correct;
        base.correctCount = responses.filter((r) => r.isCorrect).length;
      }
    } else if (def.kind === "open") {
      base.words = groupWords(responses.map((r) => String(asObject(r.value).text ?? "")));
    } else {
      const passCounts = new Array<number>(def.testCount).fill(0);
      let full = 0;
      for (const r of responses) {
        const best = asObject(asObject(r.value).best as Prisma.JsonValue);
        const passedTests = Array.isArray(best.passedTests) ? (best.passedTests as number[]) : [];
        passedTests.forEach((i) => {
          if (i >= 0 && i < passCounts.length) passCounts[i]++;
        });
        if (r.isCorrect) full++;
      }
      base.testPassCounts = passCounts;
      base.fullPasses = full;
    }

    if (closed) {
      const entries = responses.map((r) => ({
        studentId: r.studentId,
        name: names.get(r.studentId) ?? "Estudiante",
        points: r.points,
        total: totals.get(r.studentId) ?? r.points,
      }));
      base.ranking = rankBy(entries, (e) => e.points).slice(0, RANKING_SIZE);
    }
    return base;
  }

  private async responsesOf(activityId: string): Promise<ResponseRow[]> {
    return prisma.liveResponse.findMany({
      where: { activityId },
      select: { studentId: true, value: true, points: true, isCorrect: true, attempts: true },
    });
  }

  private async onlineStudents(sessionId: string): Promise<Set<string>> {
    const sockets = await this.nsp.in(audienceRoom(sessionId)).fetchSockets();
    return new Set(sockets.map((s) => s.data.studentId).filter((id): id is string => Boolean(id)));
  }

  // -------------------------------------------------------------------------
  // Snapshots
  // -------------------------------------------------------------------------

  async hostSnapshot(sessionId: string): Promise<HostSnapshot> {
    const session = await this.session(sessionId);
    const { activities } = this.deck(session);
    const [rows, participants, totals, online] = await Promise.all([
      prisma.liveActivity.findMany({ where: { sessionId }, include: { _count: { select: { responses: true } } } }),
      this.participants(sessionId),
      this.totals(sessionId),
      this.onlineStudents(sessionId),
    ]);
    const names = new Map(participants.map((p) => [p.studentId, p.name]));
    const byKey = new Map(rows.map((r) => [r.key, r]));

    const states: Record<string, ActivityState> = {};
    const results: Record<string, ActivityResults> = {};
    for (const [key, { def, slideIndex }] of activities) {
      const row = byKey.get(key) ?? null;
      states[key] = this.state(key, def, slideIndex, row);
      if (row) results[key] = this.results(def, row, await this.responsesOf(row.id), names, totals, participants.length);
    }

    return {
      sessionId,
      code: session.code,
      title: session.title,
      ended: session.status === "ENDED",
      slideIndex: session.currentSlide,
      serverNow: Date.now(),
      subjectName: session.subject?.name ?? null,
      activities: states,
      results,
      participants: participants.map((p) => ({ studentId: p.studentId, name: p.name, joinedAt: p.joinedAt.getTime(), online: online.has(p.studentId) })),
      leaderboard: this.leaderboard(names, totals, LEADERBOARD_SIZE),
    };
  }

  /** Builds every audience member's snapshot from a handful of shared queries. */
  private async audienceBuilder(sessionId: string): Promise<(studentId: string) => AudienceSnapshot> {
    const session = await this.session(sessionId);
    const { deck, activities } = this.deck(session);
    const index = Math.min(Math.max(session.currentSlide, 0), Math.max(deck.slides.length - 1, 0));
    const slide = deck.slides[index] ?? null;

    let target = slide ? findActivity(slide.body) : null;
    let row: LiveActivity | null = null;
    if (target) {
      row = await prisma.liveActivity.findUnique({ where: { sessionId_key: { sessionId, key: target.key } } });
    } else {
      row = await prisma.liveActivity.findFirst({ where: { sessionId, status: "OPEN" }, orderBy: { openedAt: "desc" } });
      target = row ? activities.get(row.key)?.def ?? null : null;
    }

    const [participants, totals, responses] = await Promise.all([this.participants(sessionId), this.totals(sessionId), row ? this.responsesOf(row.id) : []]);
    const names = new Map(participants.map((p) => [p.studentId, p.name]));
    const byStudent = new Map(responses.map((r) => [r.studentId, r]));
    const slideIndex = target ? activities.get(target.key)?.slideIndex ?? index : index;
    const state = target ? this.state(target.key, target, slideIndex, row ? { ...row, _count: { responses: responses.length } } : null) : null;
    const closed = row?.status === "CLOSED";
    const results = target && row && closed ? this.results(target, row, responses, names, totals, participants.length) : null;
    const ranked = rankBy(
      participants.map((p) => ({ studentId: p.studentId, name: p.name, total: totals.get(p.studentId) ?? 0 })),
      (e) => e.total
    );
    const rankOf = new Map(ranked.map((r) => [r.studentId, r.rank]));
    const leaderboard = this.leaderboard(names, totals, LEADERBOARD_SIZE);
    const sanitizedSlide = slide ? audienceSlide(slide) : null;
    const sanitizedDef = target ? audienceActivity(target) : null;

    return (studentId) => {
      const mine = byStudent.get(studentId);
      const value = mine ? asObject(mine.value) : null;
      const myResponse: MyResponse | null = mine
        ? {
            value: target?.kind === "challenge" ? { files: value?.files ?? [] } : mine.value,
            points: closed ? mine.points : null,
            isCorrect: closed ? mine.isCorrect : null,
            attempts: mine.attempts,
            challenge: target?.kind === "challenge" ? ((value?.last as ChallengeSubmitResult | undefined) ?? null) : null,
          }
        : null;
      return {
        sessionId,
        title: session.title,
        ended: session.status === "ENDED",
        slideIndex: index,
        total: deck.slides.length,
        serverNow: Date.now(),
        frontmatter: deck.frontmatter,
        slide: sanitizedSlide,
        activityDef: sanitizedDef,
        activity: state,
        results,
        myResponse,
        me: {
          studentId,
          name: names.get(studentId) ?? "",
          total: totals.get(studentId) ?? 0,
          rank: totals.size ? rankOf.get(studentId) ?? null : null,
          participants: participants.length,
        },
        leaderboard,
      };
    };
  }

  async sendAudienceState(socket: LiveSocket): Promise<void> {
    const build = await this.audienceBuilder(socket.data.sessionId);
    socket.emit("audience:state", build(socket.data.studentId!));
  }

  async broadcastAudience(sessionId: string): Promise<void> {
    const [build, sockets] = await Promise.all([this.audienceBuilder(sessionId), this.nsp.in(audienceRoom(sessionId)).fetchSockets()]);
    for (const s of sockets) if (s.data.studentId) s.emit("audience:state", build(s.data.studentId));
  }

  async sendHostState(socket: LiveSocket): Promise<void> {
    socket.emit("host:state", await this.hostSnapshot(socket.data.sessionId));
  }

  /** Throttled: a burst of 40 answers produces a few host updates, not 40. */
  broadcastHost(sessionId: string, immediate = false): void {
    const run = () => {
      this.hostTimers.delete(sessionId);
      this.hostSnapshot(sessionId)
        .then((snap) => this.nsp.to(hostRoom(sessionId)).emit("host:state", snap))
        .catch((e) => console.error("[live] host snapshot", e));
    };
    if (immediate) {
      clearTimeout(this.hostTimers.get(sessionId));
      run();
      return;
    }
    if (!this.hostTimers.has(sessionId)) this.hostTimers.set(sessionId, setTimeout(run, HOST_THROTTLE_MS));
  }

  private async broadcastAll(sessionId: string): Promise<void> {
    this.broadcastHost(sessionId, true);
    await this.broadcastAudience(sessionId);
  }

  // -------------------------------------------------------------------------
  // Host actions
  // -------------------------------------------------------------------------

  private async activeSession(sessionId: string) {
    const session = await this.session(sessionId);
    if (session.status === "ENDED") throw new LiveError("La sesión ya terminó.");
    return session;
  }

  private definition(session: Pick<LiveSession, "id" | "markdownSnapshot">, key: string) {
    const found = this.deck(session).activities.get(key);
    if (!found) throw new LiveError("La actividad no existe en esta presentación.");
    return found;
  }

  async goto(sessionId: string, index: number): Promise<void> {
    const session = await this.activeSession(sessionId);
    const total = this.deck(session).deck.slides.length;
    if (!Number.isInteger(index)) return;
    const clamped = Math.max(0, Math.min(total - 1, index));
    if (clamped === session.currentSlide) return;
    await prisma.liveSession.update({ where: { id: sessionId }, data: { currentSlide: clamped } });
    await this.broadcastAll(sessionId);
  }

  /** Starts an activity, or reopens a closed one (keeping its answers). */
  async openActivity(sessionId: string, key: string): Promise<void> {
    const session = await this.activeSession(sessionId);
    const { def, slideIndex } = this.definition(session, key);
    const now = new Date();
    const closesAt = def.time ? new Date(now.getTime() + def.time * 1000) : null;
    const existing = await prisma.liveActivity.findUnique({ where: { sessionId_key: { sessionId, key } } });
    if (existing?.status === "OPEN") return;
    const row = existing
      ? await prisma.liveActivity.update({ where: { id: existing.id }, data: { status: "OPEN", closesAt, closedAt: null } })
      : await prisma.liveActivity.create({ data: { sessionId, key, kind: def.kind, slideIndex, status: "OPEN", openedAt: now, closesAt } });
    this.schedule(row);
    await this.broadcastAll(sessionId);
  }

  async closeActivity(sessionId: string, key: string): Promise<void> {
    const row = await prisma.liveActivity.findUnique({ where: { sessionId_key: { sessionId, key } } });
    if (row) await this.closeActivityById(sessionId, row.id);
  }

  private async closeActivityById(sessionId: string, activityId: string): Promise<void> {
    clearTimeout(this.timers.get(activityId));
    this.timers.delete(activityId);
    const { count } = await prisma.liveActivity.updateMany({ where: { id: activityId, status: "OPEN" }, data: { status: "CLOSED", closedAt: new Date() } });
    if (count > 0) await this.broadcastAll(sessionId);
  }

  async extendActivity(sessionId: string, key: string, seconds: number): Promise<void> {
    if (!Number.isInteger(seconds) || seconds < -600 || seconds > 3600) throw new LiveError("Tiempo inválido.");
    const row = await prisma.liveActivity.findUnique({ where: { sessionId_key: { sessionId, key } } });
    if (!row || row.status !== "OPEN") throw new LiveError("La actividad no está abierta.");
    const base = row.closesAt ? row.closesAt.getTime() : Date.now();
    const closesAt = new Date(Math.max(Date.now() + 1000, base + seconds * 1000));
    const updated = await prisma.liveActivity.update({ where: { id: row.id }, data: { closesAt } });
    this.schedule(updated);
    await this.broadcastAll(sessionId);
  }

  /** Deletes an activity's run and its answers: it goes back to "not started". */
  async resetActivity(sessionId: string, key: string): Promise<void> {
    await this.activeSession(sessionId);
    const row = await prisma.liveActivity.findUnique({ where: { sessionId_key: { sessionId, key } } });
    if (!row) return;
    clearTimeout(this.timers.get(row.id));
    this.timers.delete(row.id);
    await prisma.liveActivity.delete({ where: { id: row.id } });
    await this.broadcastAll(sessionId);
  }

  async endSession(sessionId: string): Promise<void> {
    const open = await prisma.liveActivity.findMany({ where: { sessionId, status: "OPEN" }, select: { id: true } });
    for (const { id } of open) {
      clearTimeout(this.timers.get(id));
      this.timers.delete(id);
    }
    const now = new Date();
    await prisma.$transaction([
      prisma.liveActivity.updateMany({ where: { sessionId, status: "OPEN" }, data: { status: "CLOSED", closedAt: now } }),
      prisma.liveSession.update({ where: { id: sessionId }, data: { status: "ENDED", endedAt: now } }),
    ]);
    await this.broadcastAll(sessionId);
    this.nsp.to(audienceRoom(sessionId)).emit("session:ended");
    this.decks.delete(sessionId);
    this.bootstrapped.delete(sessionId);
  }

  // -------------------------------------------------------------------------
  // Audience actions
  // -------------------------------------------------------------------------

  private async openActivityFor(sessionId: string, key: string) {
    const session = await this.activeSession(sessionId);
    const { def } = this.definition(session, key);
    const row = await prisma.liveActivity.findUnique({ where: { sessionId_key: { sessionId, key } } });
    if (!row || row.status !== "OPEN") throw new LiveError("La actividad no está abierta.");
    if (row.closesAt && Date.now() > row.closesAt.getTime() + LATE_GRACE_MS) throw new LiveError("Se acabó el tiempo.");
    return { def, row };
  }

  async respond(sessionId: string, studentId: string, key: string, raw: unknown): Promise<MyResponse> {
    if (!respondLimiter.check(`${sessionId}:${studentId}`).allowed) throw new LiveError("Demasiados intentos seguidos. Espera unos segundos.");
    const { def, row } = await this.openActivityFor(sessionId, key);
    const answer = validateAnswer(def, raw);
    if (!answer.ok) throw new LiveError(answer.error);

    const elapsed = Date.now() - row.openedAt.getTime();
    let points = 0;
    let isCorrect: boolean | null = null;
    if (def.kind === "quiz" && "choices" in answer.value) {
      isCorrect = isQuizCorrect(def, answer.value.choices);
      points = quizPoints(def, answer.value.choices, elapsed);
    } else if (def.kind === "poll" || def.kind === "open") {
      points = participationPoints(def);
    }
    const value = answer.value as Prisma.InputJsonValue;

    let saved: ResponseRow;
    try {
      if (def.kind === "quiz") {
        // One shot: the answer time is part of the score.
        saved = await prisma.liveResponse.create({ data: { activityId: row.id, studentId, value, points, isCorrect, responseMs: elapsed } });
      } else {
        saved = await prisma.liveResponse.upsert({
          where: { activityId_studentId: { activityId: row.id, studentId } },
          create: { activityId: row.id, studentId, value, points, isCorrect, responseMs: elapsed },
          update: { value, points, responseMs: elapsed, attempts: { increment: 1 } },
        });
      }
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new LiveError("Ya respondiste esta pregunta.");
      throw e;
    }

    this.broadcastHost(sessionId);
    this.nsp.to(studentRoom(sessionId, studentId)).emit("audience:state", (await this.audienceBuilder(sessionId))(studentId));
    return { value: saved.value, points: null, isCorrect: null, attempts: saved.attempts, challenge: null };
  }

  private resolveChallengeFiles(def: ChallengeActivity, files: unknown): IdeFile[] {
    if (!Array.isArray(files) || !files.every((f) => typeof f?.name === "string" && typeof f?.content === "string")) {
      throw new LiveError("Archivos inválidos.");
    }
    const resolved = resolveRunFiles(def.ide, files as { name: string; content: string }[]);
    if (!resolved.ok) throw new LiveError(resolved.error);
    return resolved.files;
  }

  private async execute(def: ChallengeActivity, files: IdeFile[], stdin: string): Promise<RunResult> {
    const semaphore = codeRunSemaphore();
    if (!(await semaphore.acquire(20_000))) throw new LiveError("El servidor de ejecución está ocupado. Intenta de nuevo en unos segundos.");
    try {
      return await executeOnPiston({ language: def.ide.language, files, stdin });
    } catch (e) {
      if (e instanceof PistonUnavailableError) {
        console.error("[live] piston", e.message);
        throw new LiveError("El servidor de ejecución no está disponible. Avisa al docente.");
      }
      throw e;
    } finally {
      semaphore.release();
    }
  }

  async runChallenge(sessionId: string, studentId: string, key: string, files: unknown, stdin: unknown): Promise<RunResult> {
    const { def } = await this.openActivityFor(sessionId, key);
    if (def.kind !== "challenge") throw new LiveError("Esta actividad no es un reto de código.");
    if (!runLimiter.check(`${sessionId}:${studentId}`).allowed) throw new LiveError("Demasiadas ejecuciones seguidas. Espera unos segundos.");
    const resolved = this.resolveChallengeFiles(def, files);
    const input = resolveStdin(def.ide, typeof stdin === "string" ? stdin : undefined);
    if (!input.ok) throw new LiveError(input.error);
    return this.execute(def, resolved, input.stdin);
  }

  /** Runs every test; the student keeps their best score across submissions. */
  async submitChallenge(sessionId: string, studentId: string, key: string, files: unknown): Promise<ChallengeSubmitResult> {
    const { def, row } = await this.openActivityFor(sessionId, key);
    if (def.kind !== "challenge") throw new LiveError("Esta actividad no es un reto de código.");
    if (!submitLimiter.check(`${sessionId}:${studentId}`).allowed) throw new LiveError("Demasiados envíos seguidos. Espera unos segundos.");
    const resolved = this.resolveChallengeFiles(def, files);

    const tests: ChallengeTestResult[] = [];
    let compileError: string | null = null;
    for (const [index, test] of def.tests.entries()) {
      if (compileError !== null) {
        tests.push({ index, hidden: test.hidden, passed: false, status: "compile_error" });
        continue;
      }
      const result = await this.execute(def, resolved, test.input);
      if (result.status === "compile_error") compileError = result.compile?.output || result.stderr || "Error de compilación.";
      const passed = result.status === "ok" && outputMatches(result.stdout, test.output);
      tests.push({
        index,
        hidden: test.hidden,
        passed,
        status: result.status,
        ...(test.hidden
          ? {}
          : {
              input: test.input,
              expected: test.output,
              actual: result.stdout.slice(0, MAX_ACTUAL_OUTPUT),
              stderr: result.stderr.slice(0, MAX_ACTUAL_OUTPUT),
            }),
      });
    }

    const passed = tests.filter((t) => t.passed).length;
    const points = challengePoints(def, passed, def.testCount);
    const existing = await prisma.liveResponse.findUnique({ where: { activityId_studentId: { activityId: row.id, studentId } } });
    const previousBest = existing?.points ?? -1;
    const improved = points > previousBest;
    const bestPoints = Math.max(points, existing?.points ?? 0);
    const summary: ChallengeSubmitResult = { passed, total: def.testCount, points, bestPoints, compileError, tests };

    const prevValue = existing ? asObject(existing.value) : {};
    const value = {
      files: resolved.filter((f) => !def.ide.starterFiles.some((s) => s.readonly && s.name === f.name)).map(({ name, content }) => ({ name, content })),
      last: summary,
      best: improved ? { passed, passedTests: tests.filter((t) => t.passed).map((t) => t.index), points } : prevValue.best ?? null,
    } as unknown as Prisma.InputJsonValue;
    const elapsed = Date.now() - row.openedAt.getTime();
    const bestCorrect = improved ? passed === def.testCount : Boolean(existing?.isCorrect);

    await prisma.liveResponse.upsert({
      where: { activityId_studentId: { activityId: row.id, studentId } },
      create: { activityId: row.id, studentId, value, points: bestPoints, isCorrect: bestCorrect, responseMs: elapsed },
      update: { value, points: bestPoints, isCorrect: bestCorrect, attempts: { increment: 1 }, ...(improved ? { responseMs: elapsed } : {}) },
    });

    this.broadcastHost(sessionId);
    return summary;
  }
}

export const studentRoom = (sessionId: string, studentId: string) => `s:${sessionId}:${studentId}`;
