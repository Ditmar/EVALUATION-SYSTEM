"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { findActivity } from "@/lib/slides/parse-presentation";
import type { ActivityDef } from "@/lib/slides/types";
import type { ActivityResults, ActivityState, HostSnapshot } from "@/lib/live/protocol";
import { PresentationViewer, useDeck } from "../PresentationViewer";
import { PresenterConsole } from "../PresenterConsole";
import { Inline } from "../SlideBlocks";
import { KIND_LABEL, LiveRenderProvider, OPTION_LETTERS, formatSeconds, useCountdown, type LiveRenderValue } from "./LiveContext";
import { liveErrorText, useLiveHost } from "./use-live";

type HostConnection = ReturnType<typeof useLiveHost>;

export interface LiveHostProps {
  sessionId: string;
  markdown: string;
  view: "projector" | "presenter";
  projectorHref: string;
  presenterHref: string;
  reportHref: string;
  exitHref: string;
}

/**
 * Teacher side of a live session: the projector (full-screen slides with a
 * small control bar) or the presenter console (notes + controls + live
 * results). Both are Socket.IO "hosts"; the server owns the current slide,
 * so any number of host windows stay in step.
 */
export function LiveHost({ sessionId, markdown, view, projectorHref, presenterHref, reportHref, exitHref }: LiveHostProps) {
  const conn = useLiveHost(sessionId);
  const { snapshot, clockOffset, send } = conn;
  const deck = useDeck(markdown);
  const [localIndex, setLocalIndex] = useState<number | null>(null);
  const [joinOpen, setJoinOpen] = useState(false);
  const serverIndex = snapshot?.slideIndex ?? 0;
  const ended = Boolean(snapshot?.ended);

  useEffect(() => setLocalIndex(null), [serverIndex]);
  const index = localIndex ?? serverIndex;

  const navigate = useCallback(
    (next: number) => {
      setLocalIndex(next);
      if (!ended) send("host:goto", next);
    },
    [send, ended]
  );

  const current = deck.slides[Math.min(index, deck.slides.length - 1)];
  const activity = current ? findActivity(current.body) : null;
  const state = activity && snapshot ? snapshot.activities[activity.key] ?? null : null;

  const renderValue: LiveRenderValue = useMemo(
    () => ({
      mode: "host",
      clockOffset,
      activities: snapshot?.activities ?? {},
      results: snapshot?.results ?? {},
      leaderboard: snapshot?.leaderboard ?? [],
      joinCode: snapshot?.code ?? null,
      participantCount: snapshot?.participants.length ?? 0,
    }),
    [snapshot, clockOffset]
  );

  const toggleActivity = useCallback(() => {
    if (!activity || !state || ended) return;
    if (state.phase === "open") void conn.request("activity:close", { key: activity.key }).catch(() => undefined);
    else void conn.request("activity:open", { key: activity.key }).catch(() => undefined);
  }, [activity, state, ended, conn]);

  if (view === "presenter") {
    return (
      <LiveRenderProvider value={renderValue}>
        <PresenterConsole
          markdown={markdown}
          syncId={sessionId}
          projectorHref={projectorHref}
          controlled={{ index, onNavigate: navigate }}
          livePanel={<LiveConsolePanel conn={conn} activity={activity} state={state} reportHref={reportHref} />}
        />
      </LiveRenderProvider>
    );
  }

  return (
    <LiveRenderProvider value={renderValue}>
      <PresentationViewer
        markdown={markdown}
        allowNotes
        exitHref={exitHref}
        presenterHref={presenterHref}
        controlled={{ index, onNavigate: navigate }}
        onKey={(e) => {
          const key = e.key.toLowerCase();
          if (key === "j") setJoinOpen((v) => !v);
          else if (key === "s") toggleActivity();
          else if (key === "escape" && joinOpen) setJoinOpen(false);
          else return false;
          return true;
        }}
        overlay={
          <>
            <LiveProjectorBar conn={conn} activity={activity} state={state} onJoin={() => setJoinOpen(true)} />
            {joinOpen && snapshot && <JoinOverlay snapshot={snapshot} onClose={() => setJoinOpen(false)} />}
          </>
        }
      />
    </LiveRenderProvider>
  );
}

// ---------------------------------------------------------------------------
// Activity controls (projector bar and presenter console)
// ---------------------------------------------------------------------------

function ActivityControls({ conn, activity, state, compact }: { conn: HostConnection; activity: ActivityDef; state: ActivityState | null; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const remaining = useCountdown(state?.phase === "open" ? state.closesAt : null, conn.clockOffset);
  const phase = state?.phase ?? "idle";
  const ended = Boolean(conn.snapshot?.ended);

  async function run(event: "activity:open" | "activity:close" | "activity:reset" | "activity:extend", extra?: { seconds: number }) {
    setBusy(true);
    setError(null);
    try {
      await conn.request(event, { key: activity.key, ...extra } as never);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const btn = `rounded-lg font-semibold disabled:opacity-50 ${compact ? "px-3 py-1.5 text-sm" : "px-4 py-2 text-sm"}`;

  if (ended) return <span className="text-sm text-slate-400">Sesión finalizada</span>;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {phase === "idle" && (
        <button type="button" disabled={busy} className={`${btn} bg-emerald-500 text-slate-950 hover:bg-emerald-400`} onClick={() => run("activity:open")} title="Tecla S">
          ▶ Iniciar {activity.time ? `(${formatSeconds(activity.time)})` : ""}
        </button>
      )}
      {phase === "open" && (
        <>
          {remaining !== null && <span className="min-w-[52px] font-mono text-lg tabular-nums text-cyan-300">{formatSeconds(remaining)}</span>}
          <button type="button" disabled={busy} className={`${btn} bg-white/10 text-white hover:bg-white/20`} onClick={() => run("activity:extend", { seconds: 15 })}>
            +15 s
          </button>
          <button type="button" disabled={busy} className={`${btn} bg-rose-500 text-white hover:bg-rose-400`} onClick={() => run("activity:close")} title="Tecla S">
            ■ Cerrar y ver resultados
          </button>
        </>
      )}
      {phase === "closed" && (
        <>
          <button type="button" disabled={busy} className={`${btn} bg-white/10 text-white hover:bg-white/20`} onClick={() => run("activity:open")}>
            ↻ Reabrir
          </button>
          <button
            type="button"
            disabled={busy}
            className={`${btn} ${confirmReset ? "bg-rose-500 text-white" : "bg-white/10 text-white hover:bg-white/20"}`}
            onClick={() => {
              if (!confirmReset) return setConfirmReset(true);
              setConfirmReset(false);
              void run("activity:reset");
            }}
            onBlur={() => setConfirmReset(false)}
          >
            {confirmReset ? "¿Borrar respuestas?" : "⟲ Reiniciar"}
          </button>
        </>
      )}
      {error && <span className="text-xs text-rose-300">{error}</span>}
    </div>
  );
}

function ConnectionDot({ conn }: { conn: HostConnection }) {
  const color = conn.status === "connected" ? "bg-emerald-400" : conn.status === "failed" ? "bg-rose-500" : "bg-amber-400 animate-pulse";
  const label = conn.status === "connected" ? "Conectado" : conn.status === "failed" ? liveErrorText(conn.error) ?? "Sin conexión" : "Reconectando…";
  return <span className={`inline-block h-2.5 w-2.5 rounded-full ${color}`} title={label} />;
}

function LiveProjectorBar({ conn, activity, state, onJoin }: { conn: HostConnection; activity: ActivityDef | null; state: ActivityState | null; onJoin: () => void }) {
  const snap = conn.snapshot;
  const online = snap?.participants.filter((p) => p.online).length ?? 0;
  return (
    <div data-live-control className="absolute bottom-4 left-4 z-30 flex max-w-[70vw] flex-wrap items-center gap-3 rounded-xl bg-slate-900/90 px-3 py-2 text-sm text-slate-200 shadow-lg" onClick={(e) => e.stopPropagation()}>
      <ConnectionDot conn={conn} />
      {conn.status === "failed" && !snap ? (
        <span className="text-rose-300">{liveErrorText(conn.error) ?? "No se pudo conectar con el servidor en vivo."}</span>
      ) : (
        <>
          <button type="button" onClick={onJoin} className="rounded-lg px-2 py-1 hover:bg-white/10" title="Mostrar cómo unirse (J)">
            Código <span className="font-mono text-base font-bold tracking-widest text-white">{snap?.code ?? "······"}</span>
          </button>
          <span title="Conectados ahora / asistentes">👥 {online}/{snap?.participants.length ?? 0}</span>
          {activity && (
            <>
              <span className="h-5 w-px bg-white/15" />
              <span className="text-slate-400">{KIND_LABEL[activity.kind]}</span>
              <ActivityControls conn={conn} activity={activity} state={state} compact />
            </>
          )}
          {snap?.ended && <span className="rounded bg-rose-500/20 px-2 py-0.5 text-rose-200">Sesión finalizada</span>}
        </>
      )}
    </div>
  );
}

function JoinOverlay({ snapshot, onClose }: { snapshot: HostSnapshot; onClose: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/live/${snapshot.code}`;
  const host = typeof window === "undefined" ? "" : window.location.host;

  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 520, color: { dark: "#0f172a", light: "#ffffff" } }).then(setQr, () => setQr(null));
  }, [url]);

  return (
    <div data-live-control className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/95 p-10 text-white" onClick={onClose}>
      <div className="flex w-full max-w-6xl items-center gap-16" onClick={(e) => e.stopPropagation()}>
        <div className="shrink-0 rounded-3xl bg-white p-5">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt={`QR para unirse: ${url}`} className="h-[min(52vh,420px)] w-[min(52vh,420px)]" />
          ) : (
            <div className="h-[min(52vh,420px)] w-[min(52vh,420px)]" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-2xl text-slate-400">Únete con tu cuenta de estudiante en</p>
          <p className="mt-2 break-all text-5xl font-bold">{host}/live</p>
          <p className="mt-10 text-2xl text-slate-400">y escribe el código</p>
          <p className="mt-2 font-mono text-[7rem] font-extrabold leading-none tracking-[0.15em] text-cyan-300">{snapshot.code}</p>
          <p className="mt-10 text-2xl">
            <span className="font-bold text-emerald-300">{snapshot.participants.length}</span> {snapshot.participants.length === 1 ? "estudiante conectado" : "estudiantes conectados"}
            {snapshot.subjectName ? <span className="text-slate-400"> · {snapshot.subjectName}</span> : null}
          </p>
          <div className="mt-4 flex max-h-32 flex-wrap gap-2 overflow-hidden">
            {snapshot.participants.slice(-24).map((p) => (
              <span key={p.studentId} className={`rounded-full px-3 py-1 text-base ${p.online ? "bg-white/10" : "bg-white/5 text-slate-500"}`}>
                {p.name}
              </span>
            ))}
          </div>
          <p className="mt-8 text-sm text-slate-500">J o Esc para cerrar</p>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Presenter console panel
// ---------------------------------------------------------------------------

function LiveConsolePanel({ conn, activity, state, reportHref }: { conn: HostConnection; activity: ActivityDef | null; state: ActivityState | null; reportHref: string }) {
  const snap = conn.snapshot;
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [showPeople, setShowPeople] = useState(false);
  const results = activity && snap ? snap.results[activity.key] ?? null : null;
  const online = snap?.participants.filter((p) => p.online).length ?? 0;

  return (
    <div className="shrink-0 rounded-lg border border-cyan-500/30 bg-slate-900 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <ConnectionDot conn={conn} />
        <span className="text-xs font-semibold uppercase tracking-wide text-cyan-300">En vivo</span>
        <span>
          Código <span className="font-mono text-base font-bold tracking-widest">{snap?.code ?? "······"}</span>
        </span>
        <button type="button" className="text-slate-300 underline-offset-2 hover:underline" onClick={() => setShowPeople((v) => !v)}>
          👥 {online} conectados · {snap?.participants.length ?? 0} asistentes
        </button>
        <div className="ml-auto flex items-center gap-2">
          <a href={reportHref} target="_blank" rel="noreferrer" className="rounded-lg border border-white/15 px-3 py-1.5 hover:bg-white/10">
            Reporte
          </a>
          {!snap?.ended && (
            <button
              type="button"
              className={`rounded-lg px-3 py-1.5 ${confirmEnd ? "bg-rose-500 text-white" : "border border-rose-400/40 text-rose-300 hover:bg-rose-500/10"}`}
              onClick={() => {
                if (!confirmEnd) return setConfirmEnd(true);
                setConfirmEnd(false);
                void conn.request("session:end", null).catch(() => undefined);
              }}
              onBlur={() => setConfirmEnd(false)}
            >
              {confirmEnd ? "¿Terminar la sesión?" : "Terminar sesión"}
            </button>
          )}
        </div>
      </div>

      {conn.status === "failed" && <p className="mt-2 text-rose-300">{liveErrorText(conn.error)}</p>}

      {showPeople && snap && (
        <div className="mt-3 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
          {snap.participants.length === 0 && <span className="text-slate-500">Nadie se unió todavía.</span>}
          {snap.participants.map((p) => (
            <span key={p.studentId} className={`rounded-full px-2 py-0.5 text-xs ${p.online ? "bg-emerald-500/15 text-emerald-200" : "bg-white/5 text-slate-500"}`}>
              {p.name}
            </span>
          ))}
        </div>
      )}

      {activity ? (
        <div className="mt-3 border-t border-white/10 pt-3">
          <div className="mb-2 flex items-center gap-2">
            <span className="font-semibold">{KIND_LABEL[activity.kind]}</span>
            <span className="text-xs text-slate-500">id: {activity.key}</span>
            <span className="ml-auto text-slate-400">{state?.responseCount ?? 0} respuestas</span>
          </div>
          <ActivityControls conn={conn} activity={activity} state={state} />
          {results && <ConsoleResults activity={activity} results={results} />}
        </div>
      ) : (
        <p className="mt-3 border-t border-white/10 pt-3 text-slate-500">Esta diapositiva no tiene actividad interactiva.</p>
      )}
    </div>
  );
}

/** Teacher-only view: includes quiz answers while the quiz is still open. */
function ConsoleResults({ activity, results }: { activity: ActivityDef; results: ActivityResults }) {
  if ((activity.kind === "poll" || activity.kind === "quiz") && results.counts) {
    const total = Math.max(1, results.responseCount);
    return (
      <div className="mt-3 space-y-1.5">
        {activity.options.map((opt, i) => {
          const correct = activity.kind === "quiz" && activity.correct.includes(i);
          const n = results.counts![i] ?? 0;
          return (
            <div key={i} className="flex items-center gap-2">
              <span className={`w-5 text-center font-bold ${correct ? "text-emerald-300" : "text-slate-400"}`}>{correct ? "✓" : OPTION_LETTERS[i]}</span>
              <span className="w-40 truncate">
                <Inline nodes={opt} />
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                <div className={`h-full ${correct ? "bg-emerald-400" : "bg-cyan-400"}`} style={{ width: `${(n / total) * 100}%` }} />
              </div>
              <span className="w-8 text-right tabular-nums">{n}</span>
            </div>
          );
        })}
        {activity.kind === "quiz" && <p className="text-xs text-slate-400">{results.correctCount ?? 0} correctas</p>}
      </div>
    );
  }
  if (activity.kind === "open" && results.words) {
    return (
      <div className="mt-3 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
        {results.words.map((w) => (
          <span key={w.text} className="rounded bg-white/10 px-2 py-0.5 text-xs">
            {w.text} {w.count > 1 && <b>×{w.count}</b>}
          </span>
        ))}
      </div>
    );
  }
  if (activity.kind === "challenge" && results.testPassCounts) {
    return (
      <p className="mt-3 text-slate-300">
        {results.responseCount} envíos · {results.fullPasses ?? 0} con todas las pruebas · pruebas aprobadas: {results.testPassCounts.join(" / ")}
      </p>
    );
  }
  return null;
}
