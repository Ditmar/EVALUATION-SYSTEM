/**
 * Socket.IO protocol of live presentations, shared by the server
 * (`lib/live/server/*`, started from `server.ts`) and the browser
 * (`components/slides/live/*`). Pure types and constants: safe to import
 * anywhere.
 *
 * The server always pushes whole snapshots (`host:state`, `audience:state`)
 * instead of deltas: a client that reconnects, or a second presenter window,
 * is up to date with the next message, and nothing has to be merged.
 */

import type { RunResult, RunStatus } from "@/lib/code-runner/types";
import type { ActivityDef, ActivityKind, PresentationFrontmatter, Slide } from "@/lib/slides/types";

export const LIVE_NAMESPACE = "/live";
export const SOCKET_PATH = "/socket.io";

/** Handshake errors (`connect_error.message`). */
export const LIVE_ERRORS = {
  unauthorized: "unauthorized",
  notFound: "not_found",
  ended: "ended",
  notEnrolled: "not_enrolled",
} as const;

export type ActivityPhase = "idle" | "open" | "closed";

export interface ActivityState {
  key: string;
  kind: ActivityKind;
  slideIndex: number;
  phase: ActivityPhase;
  /** Epoch ms. */
  openedAt: number | null;
  closesAt: number | null;
  closedAt: number | null;
  responseCount: number;
}

export interface RankingEntry {
  studentId: string;
  name: string;
  /** Points earned in this activity. */
  points: number;
  /** Session total after this activity. */
  total: number;
  rank: number;
}

export interface LeaderboardEntry {
  studentId: string;
  name: string;
  total: number;
  rank: number;
}

export interface ActivityResults {
  key: string;
  kind: ActivityKind;
  responseCount: number;
  participantCount: number;
  /** poll / quiz: votes per option. */
  counts: number[] | null;
  /** quiz: correct options — sent to students only once the activity is closed. */
  correct: number[] | null;
  /** quiz: how many answered correctly. */
  correctCount: number | null;
  /** open: grouped answers, most frequent first. */
  words: { text: string; count: number }[] | null;
  /** challenge: students passing each test, and passing them all. */
  testPassCounts: number[] | null;
  fullPasses: number | null;
  averagePoints: number;
  /** Points earned in this activity, best first (closed activities only). */
  ranking: RankingEntry[];
}

export interface ParticipantInfo {
  studentId: string;
  name: string;
  joinedAt: number;
  online: boolean;
}

export interface HostSnapshot {
  sessionId: string;
  code: string;
  title: string;
  ended: boolean;
  slideIndex: number;
  serverNow: number;
  subjectName: string | null;
  activities: Record<string, ActivityState>;
  results: Record<string, ActivityResults>;
  participants: ParticipantInfo[];
  leaderboard: LeaderboardEntry[];
}

export interface ChallengeTestResult {
  index: number;
  hidden: boolean;
  passed: boolean;
  status: RunStatus;
  /** Visible tests only. */
  input?: string;
  expected?: string;
  actual?: string;
  stderr?: string;
}

export interface ChallengeSubmitResult {
  passed: number;
  total: number;
  /** Points this submission is worth; the student keeps their best. */
  points: number;
  bestPoints: number;
  compileError: string | null;
  tests: ChallengeTestResult[];
}

export interface MyResponse {
  value: unknown;
  /** Revealed once the activity closes (null while open). */
  points: number | null;
  isCorrect: boolean | null;
  attempts: number;
  challenge: ChallengeSubmitResult | null;
}

export interface AudienceSnapshot {
  sessionId: string;
  title: string;
  ended: boolean;
  slideIndex: number;
  total: number;
  serverNow: number;
  frontmatter: PresentationFrontmatter;
  /** Current slide without notes, quiz answers or hidden tests. */
  slide: Slide | null;
  /**
   * The activity students can interact with: the one on the current slide,
   * or — when the current slide has none — the most recently opened activity
   * still open (so a coding challenge keeps going while the teacher moves on).
   */
  activityDef: ActivityDef | null;
  activity: ActivityState | null;
  /** Results of the current activity, once it is closed. */
  results: ActivityResults | null;
  myResponse: MyResponse | null;
  me: { studentId: string; name: string; total: number; rank: number | null; participants: number };
  leaderboard: LeaderboardEntry[];
}

export type Ack<T> = (response: { ok: true; data: T } | { ok: false; error: string }) => void;

export interface ClientToServerEvents {
  "host:goto": (index: number) => void;
  "activity:open": (payload: { key: string }, ack?: Ack<null>) => void;
  "activity:close": (payload: { key: string }, ack?: Ack<null>) => void;
  "activity:extend": (payload: { key: string; seconds: number }, ack?: Ack<null>) => void;
  "activity:reset": (payload: { key: string }, ack?: Ack<null>) => void;
  "session:end": (payload: null, ack?: Ack<null>) => void;

  "activity:respond": (payload: { key: string; value: unknown }, ack: Ack<MyResponse>) => void;
  "challenge:run": (payload: { key: string; files: { name: string; content: string }[]; stdin?: string }, ack: Ack<RunResult>) => void;
  "challenge:submit": (payload: { key: string; files: { name: string; content: string }[] }, ack: Ack<ChallengeSubmitResult>) => void;
}

export interface ServerToClientEvents {
  "host:state": (snapshot: HostSnapshot) => void;
  "audience:state": (snapshot: AudienceSnapshot) => void;
  "session:ended": () => void;
}

/** Handshake `auth` payload. */
export type LiveHandshake = { role: "host"; sessionId: string } | { role: "audience"; code: string };

/** Display name on the projector: first names + initial of the surname. */
export function shortName(nombres: string, apellidos: string): string {
  const initial = apellidos.trim().charAt(0);
  return initial ? `${nombres.trim()} ${initial.toUpperCase()}.` : nombres.trim();
}

export const JOIN_CODE_PATTERN = /^\d{6}$/;
