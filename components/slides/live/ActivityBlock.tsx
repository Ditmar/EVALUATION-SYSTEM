"use client";

import type { ReactNode } from "react";
import { ACCENT_HEX } from "@/lib/slides/theme";
import type { ActivityDef, MdNode } from "@/lib/slides/types";
import type { ActivityResults, ActivityState, LeaderboardEntry, RankingEntry } from "@/lib/live/protocol";
import { Inline, SlideBlocks, type BlockCtx } from "../SlideBlocks";
import { KIND_LABEL, OPTION_LETTERS, formatSeconds, useCountdown, useLiveRender, type LiveRenderValue } from "./LiveContext";

const OPTION_COLORS = ["blue", "purple", "green", "orange", "cyan", "pink", "red", "yellow"] as const;
const GOOD = "#19b37f";
const BAD = "#e5486b";

/**
 * An interactive activity drawn on the slide canvas (1280×720 coordinates).
 * - Without live data: a static preview (editor, thumbnails, public link).
 * - Live, before closing: the question, a countdown and how many answered
 *   (poll bars and the word cloud update live; quiz answers stay hidden).
 * - Live, closed: the results and the points each student earned.
 */
export function ActivityBlock({ activity, ctx }: { activity: ActivityDef; ctx: BlockCtx }) {
  const live = useLiveRender();
  const state = live?.activities[activity.key] ?? null;
  const results = live?.results[activity.key] ?? null;
  const phase = state?.phase ?? "idle";
  const closed = phase === "closed";

  if (closed && results) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-[18px]">
        <Header activity={activity} state={state} live={live} />
        <div className="grid min-h-0 flex-1 gap-[36px]" style={{ gridTemplateColumns: "minmax(0, 3fr) minmax(0, 2fr)" }}>
          <div className="flex min-h-0 flex-col gap-[12px] overflow-hidden">
            {activity.prompt.length > 0 && (
              <div className="shrink-0 text-[0.8em]">
                <SlideBlocks blocks={activity.prompt} ctx={{ ...ctx, thumbnail: true }} />
              </div>
            )}
            <Body activity={activity} state={state} results={results} live={live} />
          </div>
          <PointsRanking ranking={results.ranking} activity={activity} meId={live?.meId} averagePoints={results.averagePoints} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[18px]">
      <Header activity={activity} state={state} live={live} />
      {activity.prompt.length > 0 && <SlideBlocks blocks={activity.prompt} ctx={ctx} className="shrink-0" />}
      <div className="flex min-h-0 flex-1 flex-col">
        <Body activity={activity} state={state} results={results} live={live} />
      </div>
    </div>
  );
}

function Header({ activity, state, live }: { activity: ActivityDef; state: ActivityState | null; live: LiveRenderValue | null }) {
  const remaining = useCountdown(state?.phase === "open" ? state.closesAt : null, live?.clockOffset ?? 0);
  const phase = state?.phase ?? "idle";
  const urgent = remaining !== null && remaining <= 5;

  return (
    <div className="flex shrink-0 items-center gap-[14px] text-[18px] font-semibold">
      <span className="rounded-full px-[14px] py-[5px] uppercase tracking-[0.06em] text-white" style={{ background: "var(--s-accent)" }}>
        {KIND_LABEL[activity.kind]}
      </span>
      {activity.points > 0 && (
        <span style={{ color: "var(--s-muted)" }}>
          {activity.kind === "poll" || activity.kind === "open" ? `+${activity.points} pts por participar` : `hasta ${activity.points} pts`}
        </span>
      )}
      <span className="ml-auto flex items-center gap-[14px]">
        {live ? (
          <>
            {phase === "idle" && <span style={{ color: "var(--s-muted)" }}>{live.mode === "host" ? "Lista para iniciar" : "Esperando al docente…"}</span>}
            {phase === "closed" && <span style={{ color: "var(--s-muted)" }}>Cerrada</span>}
            {state && phase !== "idle" && (
              <span style={{ color: "var(--s-muted)" }}>
                {state.responseCount}
                {live.participantCount ? ` / ${live.participantCount}` : ""} respuestas
              </span>
            )}
            {phase === "open" && (
              <span
                className={`slide-display rounded-[12px] px-[16px] py-[4px] text-[30px] tabular-nums ${urgent ? "animate-pulse" : ""}`}
                style={{ background: urgent ? BAD : "var(--s-subtle)", color: urgent ? "#fff" : "var(--s-fg)" }}
              >
                {remaining !== null ? formatSeconds(remaining) : "● En vivo"}
              </span>
            )}
          </>
        ) : (
          <span style={{ color: "var(--s-muted)" }}>
            {activity.time ? `⏱ ${formatSeconds(activity.time)} · ` : ""}Se activa al presentar en vivo
          </span>
        )}
      </span>
    </div>
  );
}

function Body({ activity, state, results, live }: { activity: ActivityDef; state: ActivityState | null; results: ActivityResults | null; live: LiveRenderValue | null }) {
  const phase = state?.phase ?? "idle";
  switch (activity.kind) {
    case "poll":
    case "quiz": {
      // Poll bars are live; quiz bars wait until the quiz closes so the projector doesn't give the answer away.
      const showCounts = Boolean(results?.counts) && (activity.kind === "poll" ? phase !== "idle" : phase === "closed");
      const correct = phase === "closed" ? results?.correct ?? null : !live && activity.kind === "quiz" && activity.correct.length ? activity.correct : null;
      return <OptionBars options={activity.options} counts={showCounts ? results!.counts! : null} correct={correct} multiple={activity.multiple} />;
    }
    case "open":
      return <OpenAnswers words={results?.words ?? null} display={activity.display} phase={phase} />;
    case "challenge":
      return <ChallengeStats activity={activity} results={results} phase={phase} live={live} />;
  }
}

function OptionBars({ options, counts, correct, multiple }: { options: MdNode[][]; counts: number[] | null; correct: number[] | null; multiple: boolean }) {
  const total = counts ? counts.reduce((a, b) => a + b, 0) : 0;
  const max = counts ? Math.max(1, ...counts) : 1;
  const dense = options.length > 4;
  return (
    <div className={`flex min-h-0 flex-1 flex-col justify-center ${dense ? "gap-[10px]" : "gap-[16px]"}`}>
      {multiple && !counts && <p className="text-[18px]" style={{ color: "var(--s-muted)" }}>Puedes elegir varias opciones.</p>}
      {options.map((option, i) => {
        const color = ACCENT_HEX[OPTION_COLORS[i % OPTION_COLORS.length]];
        const isCorrect = correct?.includes(i) ?? false;
        const dim = correct !== null && !isCorrect;
        const count = counts?.[i] ?? 0;
        const pct = total ? Math.round((count / total) * 100) : 0;
        return (
          <div
            key={i}
            className="relative flex items-center gap-[18px] overflow-hidden rounded-[14px] border px-[18px]"
            style={{
              minHeight: dense ? 54 : 70,
              borderColor: isCorrect ? GOOD : "var(--s-border)",
              borderWidth: isCorrect ? 3 : 1,
              background: "var(--s-surface)",
              opacity: dim ? 0.55 : 1,
            }}
          >
            {counts && (
              <div
                className="absolute inset-y-0 left-0 transition-[width] duration-700 ease-out"
                style={{ width: `${(count / max) * 100}%`, background: `${isCorrect ? GOOD : color}33` }}
              />
            )}
            <span
              className="relative flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[10px] text-[22px] font-bold text-white"
              style={{ background: isCorrect ? GOOD : color }}
            >
              {isCorrect ? "✓" : OPTION_LETTERS[i]}
            </span>
            <span className={`relative min-w-0 flex-1 font-semibold ${dense ? "text-[22px]" : "text-[26px]"}`}>
              <Inline nodes={option} />
            </span>
            {counts && (
              <span className="relative shrink-0 text-right text-[22px] font-bold tabular-nums">
                {count}
                <span className="ml-[8px] text-[16px] font-semibold" style={{ color: "var(--s-muted)" }}>
                  {pct}%
                </span>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function OpenAnswers({ words, display, phase }: { words: { text: string; count: number }[] | null; display: "cloud" | "list"; phase: ActivityState["phase"] }) {
  if (!words || words.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-[14px] border border-dashed text-[22px]" style={{ borderColor: "var(--s-border)", color: "var(--s-muted)" }}>
        {phase === "idle" ? "Las respuestas aparecerán aquí" : "Esperando respuestas…"}
      </div>
    );
  }
  if (display === "list") {
    return (
      <div className="grid min-h-0 flex-1 content-start gap-[12px] overflow-hidden" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
        {words.slice(0, 18).map((w, i) => (
          <div key={w.text} className="rounded-[12px] border px-[16px] py-[10px] text-[20px]" style={{ borderColor: "var(--s-border)", background: "var(--s-surface)", borderLeft: `6px solid ${ACCENT_HEX[OPTION_COLORS[i % OPTION_COLORS.length]]}` }}>
            {w.text}
            {w.count > 1 && <span className="ml-[8px] font-bold" style={{ color: "var(--s-muted)" }}>×{w.count}</span>}
          </div>
        ))}
      </div>
    );
  }
  const max = Math.max(...words.map((w) => w.count));
  return (
    <div className="flex min-h-0 flex-1 flex-wrap content-center items-center justify-center gap-x-[26px] gap-y-[6px] overflow-hidden px-[20px]">
      {words.slice(0, 50).map((w, i) => {
        const weight = max > 1 ? (w.count - 1) / (max - 1) : 0.4;
        return (
          <span
            key={w.text}
            className="slide-display leading-[1.1] transition-all duration-500"
            style={{ fontSize: 22 + weight * 54, color: ACCENT_HEX[OPTION_COLORS[i % OPTION_COLORS.length]], opacity: 0.65 + weight * 0.35 }}
            title={`${w.count}`}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
}

function ChallengeStats({ activity, results, phase, live }: { activity: Extract<ActivityDef, { kind: "challenge" }>; results: ActivityResults | null; phase: ActivityState["phase"]; live: LiveRenderValue | null }) {
  const lang = { python: "Python", java: "Java", typescript: "TypeScript" }[activity.ide.language];
  const submitted = results?.responseCount ?? 0;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[14px]">
      <p className="text-[20px]" style={{ color: "var(--s-muted)" }}>
        {lang} · {activity.testCount} {activity.testCount === 1 ? "prueba" : "pruebas"}
        {live?.mode === "audience" ? " · resuélvelo en el editor de abajo" : " · los estudiantes lo resuelven desde su dispositivo"}
      </p>
      {phase !== "idle" && results?.testPassCounts && (
        <div className="flex flex-col gap-[8px]">
          {results.testPassCounts.map((n, i) => (
            <div key={i} className="flex items-center gap-[14px] text-[18px]">
              <span className="w-[120px] shrink-0 font-semibold">Prueba {i + 1}</span>
              <div className="h-[18px] flex-1 overflow-hidden rounded-full" style={{ background: "var(--s-subtle)" }}>
                <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${submitted ? (n / submitted) * 100 : 0}%`, background: GOOD }} />
              </div>
              <span className="w-[90px] shrink-0 text-right tabular-nums" style={{ color: "var(--s-muted)" }}>
                {n}/{submitted}
              </span>
            </div>
          ))}
          <p className="mt-[6px] text-[20px] font-semibold">
            {results.fullPasses ?? 0} {results.fullPasses === 1 ? "estudiante pasó" : "estudiantes pasaron"} todas las pruebas
          </p>
        </div>
      )}
    </div>
  );
}

const MEDALS = ["🥇", "🥈", "🥉"];

function PointsRanking({ ranking, activity, meId, averagePoints }: { ranking: RankingEntry[]; activity: ActivityDef; meId?: string; averagePoints: number }) {
  return (
    <div className="flex min-h-0 flex-col overflow-hidden rounded-[16px] border px-[22px] py-[18px]" style={{ borderColor: "var(--s-border)", background: "var(--s-surface)" }}>
      <p className="shrink-0 text-[16px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--s-accent)" }}>
        Puntos obtenidos
      </p>
      {ranking.length === 0 ? (
        <p className="mt-[16px] text-[20px]" style={{ color: "var(--s-muted)" }}>
          Nadie respondió esta actividad.
        </p>
      ) : (
        <>
          <ol className="mt-[10px] flex min-h-0 flex-1 flex-col gap-[4px] overflow-hidden">
            {ranking.map((r) => (
              <RankRow key={r.studentId} rank={r.rank} name={r.name} highlight={r.studentId === meId}>
                <span className="font-bold tabular-nums" style={{ color: r.points > 0 ? GOOD : "var(--s-muted)" }}>
                  +{r.points}
                </span>
                <span className="w-[86px] text-right text-[15px] tabular-nums" style={{ color: "var(--s-muted)" }}>
                  {r.total} total
                </span>
              </RankRow>
            ))}
          </ol>
          <p className="mt-[8px] shrink-0 text-[15px]" style={{ color: "var(--s-muted)" }}>
            Promedio: {averagePoints} / {activity.points} pts
          </p>
        </>
      )}
    </div>
  );
}

function RankRow({ rank, name, highlight, children }: { rank: number; name: string; highlight?: boolean; children: ReactNode }) {
  return (
    <li
      className="flex shrink-0 items-center gap-[12px] rounded-[10px] px-[10px] py-[5px] text-[19px]"
      style={{ background: highlight ? "var(--s-info-bg)" : undefined }}
    >
      <span className="w-[34px] shrink-0 text-center font-bold tabular-nums" style={{ color: "var(--s-muted)" }}>
        {MEDALS[rank - 1] ?? rank}
      </span>
      <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
      {children}
    </li>
  );
}

/** `{{leaderboard}}`: the session ranking (points from closed activities). */
export function LeaderboardBlock({ top }: { top: number }) {
  const live = useLiveRender();
  const entries: LeaderboardEntry[] = live?.leaderboard.slice(0, top) ?? [];
  const max = Math.max(1, ...entries.map((e) => e.total));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[10px] overflow-hidden">
      {!live && (
        <p className="text-[20px]" style={{ color: "var(--s-muted)" }}>
          Ranking de la sesión: se completa con los puntos de las actividades al presentar en vivo.
        </p>
      )}
      {live && entries.length === 0 && (
        <p className="text-[22px]" style={{ color: "var(--s-muted)" }}>
          Aún no hay puntos: el ranking aparece cuando se cierra la primera actividad.
        </p>
      )}
      {(live ? entries : PLACEHOLDER).map((e) => (
        <div
          key={e.studentId}
          className="relative flex shrink-0 items-center gap-[16px] overflow-hidden rounded-[12px] border px-[16px] py-[8px] text-[22px]"
          style={{ borderColor: "var(--s-border)", background: e.studentId === live?.meId ? "var(--s-info-bg)" : "var(--s-surface)", opacity: live ? 1 : 0.5 }}
        >
          <div className="absolute inset-y-0 left-0 transition-[width] duration-700" style={{ width: `${(e.total / max) * 100}%`, background: "var(--s-subtle)" }} />
          <span className="relative w-[40px] text-center font-bold">{MEDALS[e.rank - 1] ?? e.rank}</span>
          <span className="relative min-w-0 flex-1 truncate font-semibold">{e.name}</span>
          <span className="slide-display relative tabular-nums">{e.total}</span>
        </div>
      ))}
    </div>
  );
}

const PLACEHOLDER: LeaderboardEntry[] = [
  { studentId: "p1", name: "Estudiante 1", total: 300, rank: 1 },
  { studentId: "p2", name: "Estudiante 2", total: 240, rank: 2 },
  { studentId: "p3", name: "Estudiante 3", total: 180, rank: 3 },
];
