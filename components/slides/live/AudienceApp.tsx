"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { IdeWorkspace, type EditableFile } from "@/components/ide/IdeWorkspace";
import { slideSize } from "@/lib/slides/theme";
import type { ActivityDef, ChallengeActivity, MdNode } from "@/lib/slides/types";
import type { ActivityResults, ActivityState, AudienceSnapshot, ChallengeSubmitResult, MyResponse } from "@/lib/live/protocol";
import { SlideCanvas } from "../SlideCanvas";
import { SlideFrame } from "../SlideFrame";
import { Inline } from "../SlideBlocks";
import { KIND_LABEL, LiveRenderProvider, OPTION_LETTERS, formatSeconds, useCountdown, type LiveRenderValue } from "./LiveContext";
import { liveErrorText, useLiveAudience } from "./use-live";

type Request = ReturnType<typeof useLiveAudience>["request"];

const OPTION_BG = ["bg-blue-500", "bg-violet-500", "bg-emerald-500", "bg-amber-500", "bg-cyan-500", "bg-pink-500", "bg-rose-500", "bg-yellow-500"];

/**
 * A student's view of a live session (phone or laptop): the current slide,
 * the answer UI of the open activity, and — when it closes — the points they
 * earned. Joining requires a student account; it records attendance.
 */
export function AudienceApp({ code }: { code: string }) {
  const loginHref = `/student/login?next=${encodeURIComponent(`/live/${code}`)}`;
  const live = useLiveAudience(code, () => {
    window.location.href = loginHref;
  });
  const snap = live.snapshot;

  const renderValue: LiveRenderValue | null = useMemo(() => {
    if (!snap) return null;
    return {
      mode: "audience",
      clockOffset: live.clockOffset,
      activities: snap.activity ? { [snap.activity.key]: snap.activity } : {},
      results: snap.results ? { [snap.results.key]: snap.results } : {},
      leaderboard: snap.leaderboard,
      joinCode: null,
      participantCount: snap.me.participants,
      meId: snap.me.studentId,
    };
  }, [snap, live.clockOffset]);

  if (!snap) {
    return (
      <Shell>
        <div className="mx-auto mt-24 max-w-sm rounded-2xl bg-white p-8 text-center shadow-card">
          {live.status === "failed" ? (
            <>
              <p className="text-lg font-semibold text-slate-900">No pudiste unirte</p>
              <p className="mt-2 text-sm text-slate-600">{liveErrorText(live.error)}</p>
              <div className="mt-6 flex justify-center gap-3">
                <a href="/live" className="btn-secondary">
                  Otro código
                </a>
                {live.error === "unauthorized" && (
                  <a href={loginHref} className="btn-primary">
                    Iniciar sesión
                  </a>
                )}
              </div>
            </>
          ) : (
            <p className="animate-pulse text-slate-500">Conectando con la sesión {code}…</p>
          )}
        </div>
      </Shell>
    );
  }

  if (live.ended || snap.ended) return <EndedView snap={snap} />;

  const { width, height } = slideSize(snap.frontmatter.aspect);

  return (
    <LiveRenderProvider value={renderValue}>
      <Shell>
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${live.status === "connected" ? "bg-emerald-500" : "animate-pulse bg-amber-400"}`} title={live.status === "connected" ? "Conectado" : "Reconectando…"} />
            <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">{snap.title}</p>
            <span className="text-xs tabular-nums text-slate-500">
              {snap.slideIndex + 1}/{snap.total}
            </span>
            <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold tabular-nums text-white" title="Tus puntos en esta sesión">
              {snap.me.total} pts{snap.me.rank ? ` · #${snap.me.rank}` : ""}
            </span>
          </div>
        </header>

        <main className="mx-auto max-w-5xl space-y-4 px-3 py-4 sm:px-4">
          {snap.slide && (
            <SlideFrame width={width} height={height} className="overflow-hidden rounded-xl shadow-card">
              <SlideCanvas key={snap.slideIndex} slide={snap.slide} frontmatter={snap.frontmatter} total={snap.total} />
            </SlideFrame>
          )}
          {snap.activityDef && snap.activity && (
            <ActivityPanel
              key={`${snap.activity.key}:${snap.activity.openedAt ?? "idle"}`}
              def={snap.activityDef}
              state={snap.activity}
              results={snap.results}
              myResponse={snap.myResponse}
              snap={snap}
              clockOffset={live.clockOffset}
              request={live.request}
            />
          )}
        </main>
      </Shell>
    </LiveRenderProvider>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-slate-100">{children}</div>;
}

// ---------------------------------------------------------------------------
// Activity panel
// ---------------------------------------------------------------------------

interface PanelProps {
  def: ActivityDef;
  state: ActivityState;
  results: ActivityResults | null;
  myResponse: MyResponse | null;
  snap: AudienceSnapshot;
  clockOffset: number;
  request: Request;
}

function ActivityPanel(props: PanelProps) {
  const { def, state, clockOffset } = props;
  const remaining = useCountdown(state.phase === "open" ? state.closesAt : null, clockOffset);
  const urgent = remaining !== null && remaining <= 5;

  return (
    <section className="rounded-2xl bg-white p-4 shadow-card sm:p-5">
      <div className="mb-4 flex items-center gap-2">
        <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white">{KIND_LABEL[def.kind]}</span>
        {props.snap.slide && state.slideIndex !== props.snap.slideIndex && <span className="text-xs text-slate-500">(sigue abierta)</span>}
        {state.phase === "open" && remaining !== null && (
          <span className={`ml-auto rounded-lg px-3 py-1 font-mono text-lg font-bold tabular-nums ${urgent ? "animate-pulse bg-rose-500 text-white" : "bg-slate-100 text-slate-900"}`}>
            {formatSeconds(remaining)}
          </span>
        )}
        {state.phase === "open" && remaining === null && <span className="ml-auto text-sm font-semibold text-emerald-600">● Abierta</span>}
      </div>

      {state.phase === "idle" && <p className="py-6 text-center text-slate-500">El docente iniciará esta actividad en un momento…</p>}
      {state.phase === "open" && <OpenPhase {...props} />}
      {state.phase === "closed" && <ClosedPhase {...props} />}
    </section>
  );
}

function OpenPhase(props: PanelProps) {
  switch (props.def.kind) {
    case "poll":
    case "quiz":
      return <ChoiceAnswer {...props} def={props.def} />;
    case "open":
      return <TextAnswer {...props} def={props.def} />;
    case "challenge":
      return <ChallengeAnswer {...props} def={props.def} />;
  }
}

function ErrorText({ error }: { error: string | null }) {
  return error ? <p className="mt-2 text-sm text-rose-600">{error}</p> : null;
}

function ChoiceAnswer({ def, myResponse, request }: PanelProps & { def: Extract<ActivityDef, { kind: "poll" | "quiz" }> }) {
  const answered = (myResponse?.value as { choices?: number[] } | undefined)?.choices ?? null;
  const [selected, setSelected] = useState<number[]>(answered ?? []);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = def.kind === "quiz" && answered !== null;

  async function submit(choices: number[]) {
    setSending(true);
    setError(null);
    try {
      await request("activity:respond", { key: def.key, value: { choices } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  function toggle(i: number) {
    if (locked || sending) return;
    if (def.multiple) setSelected((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]));
    else setSelected([i]);
  }

  const changed = JSON.stringify([...selected].sort()) !== JSON.stringify(answered ?? []);

  return (
    <div>
      {def.multiple && !locked && <p className="mb-2 text-sm text-slate-500">Puedes elegir varias opciones.</p>}
      <div className="grid gap-2.5 sm:grid-cols-2">
        {def.options.map((opt, i) => {
          const on = selected.includes(i);
          return (
            <button
              key={i}
              type="button"
              disabled={locked}
              onClick={() => toggle(i)}
              className={`flex min-h-[64px] items-center gap-3 rounded-xl border-2 p-3 text-left text-base font-medium transition ${
                on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-900 hover:border-slate-400"
              } ${locked && !on ? "opacity-50" : ""}`}
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg font-bold text-white ${OPTION_BG[i % OPTION_BG.length]}`}>
                {OPTION_LETTERS[i]}
              </span>
              <span className="min-w-0 flex-1">
                <Inline nodes={opt} />
              </span>
            </button>
          );
        })}
      </div>
      {locked ? (
        <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-center font-medium text-emerald-800">✓ Respuesta enviada. Los resultados aparecen al cerrar la pregunta.</p>
      ) : (
        <div className="mt-4 flex items-center gap-3">
          <button type="button" className="btn-primary flex-1 py-3 text-base sm:flex-none sm:px-10" disabled={sending || selected.length === 0 || !changed} onClick={() => submit(selected)}>
            {sending ? "Enviando…" : answered ? "Cambiar voto" : def.kind === "quiz" ? "Responder" : "Votar"}
          </button>
          {answered && !changed && <span className="text-sm text-emerald-700">✓ Voto registrado</span>}
        </div>
      )}
      {def.kind === "quiz" && !locked && <p className="mt-2 text-xs text-slate-500">Solo puedes responder una vez: cuanto más rápido aciertes, más puntos.</p>}
      <ErrorText error={error} />
    </div>
  );
}

function TextAnswer({ def, myResponse, request }: PanelProps & { def: Extract<ActivityDef, { kind: "open" }> }) {
  const previous = (myResponse?.value as { text?: string } | undefined)?.text ?? "";
  const [text, setText] = useState(previous);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setSending(true);
    setError(null);
    try {
      await request("activity:respond", { key: def.key, value: { text } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="flex gap-2">
        <input
          className="input flex-1 py-3 text-base"
          value={text}
          maxLength={def.maxLength}
          onChange={(e) => setText(e.target.value)}
          placeholder="Escribe tu respuesta"
          autoFocus
        />
        <button type="submit" className="btn-primary px-6" disabled={sending || !text.trim() || text.trim() === previous}>
          {previous ? "Cambiar" : "Enviar"}
        </button>
      </div>
      <p className="mt-1.5 text-xs text-slate-500">
        {text.length}/{def.maxLength}
        {previous && <span className="ml-2 text-emerald-700">✓ Enviado: «{previous}»</span>}
      </p>
      <ErrorText error={error} />
    </form>
  );
}

function ChallengeAnswer({ def, myResponse, request, snap }: PanelProps & { def: ChallengeActivity }) {
  const draftKey = `live-draft:${snap.sessionId}:${def.key}`;
  const saved = (myResponse?.value as { files?: EditableFile[] } | undefined)?.files;
  const [files, setFiles] = useState<EditableFile[] | undefined>(() => {
    try {
      const draft = localStorage.getItem(draftKey);
      if (draft) return JSON.parse(draft) as EditableFile[];
    } catch {
      // no storage: start from the server copy
    }
    return saved?.length ? saved : undefined;
  });
  const [stdin, setStdin] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ChallengeSubmitResult | null>(myResponse?.challenge ?? null);

  const currentFiles = useCallback(
    () => files ?? def.ide.starterFiles.filter((f) => !f.readonly).map(({ name, content }) => ({ name, content })),
    [files, def.ide.starterFiles]
  );

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      setResult(await request("challenge:submit", { key: def.key, files: currentFiles() }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      {def.tests.length > 0 && (
        <details className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm" open>
          <summary className="cursor-pointer font-medium text-slate-700">
            Ejemplos ({def.tests.length} de {def.testCount} pruebas visibles)
          </summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {def.tests.map((t, i) => (
              <div key={i} className="rounded border border-slate-200 bg-white p-2 font-mono text-xs">
                <p className="text-slate-500">Entrada</p>
                <pre className="whitespace-pre-wrap">{t.input || "(vacía)"}</pre>
                <p className="mt-1 text-slate-500">Salida esperada</p>
                <pre className="whitespace-pre-wrap">{t.output}</pre>
              </div>
            ))}
          </div>
        </details>
      )}

      <IdeWorkspace
        config={def.ide}
        value={files ? { files, stdin } : undefined}
        onChange={(v) => {
          setFiles(v.files);
          setStdin(v.stdin);
          try {
            localStorage.setItem(draftKey, JSON.stringify(v.files));
          } catch {
            // quota/disabled: the draft just isn't kept
          }
        }}
        runner={({ files: f, stdin: input }) => request("challenge:run", { key: def.key, files: f, stdin: input })}
      />

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary px-6 py-2.5" disabled={submitting} onClick={submit}>
          {submitting ? "Evaluando pruebas…" : "Enviar solución"}
        </button>
        <span className="text-xs text-slate-500">Se ejecutan todas las pruebas (también las ocultas). Puedes enviar varias veces: cuenta tu mejor resultado.</span>
      </div>
      <ErrorText error={error} />
      {result && <ChallengeResultView result={result} maxPoints={def.points} />}
    </div>
  );
}

function ChallengeResultView({ result, maxPoints }: { result: ChallengeSubmitResult; maxPoints: number }) {
  const all = result.passed === result.total;
  return (
    <div className={`rounded-xl border p-3 ${all ? "border-emerald-300 bg-emerald-50" : "border-amber-300 bg-amber-50"}`}>
      <p className="font-semibold text-slate-900">
        {all ? "¡Todas las pruebas pasaron!" : `${result.passed} de ${result.total} pruebas pasaron`}
        <span className="ml-2 text-sm font-normal text-slate-600">
          este envío: {result.points}/{maxPoints} pts · mejor: {result.bestPoints}
        </span>
      </p>
      {result.compileError && <pre className="mt-2 max-h-40 overflow-auto rounded bg-slate-900 p-2 text-xs text-rose-200">{result.compileError}</pre>}
      <ul className="mt-2 space-y-1.5 text-sm">
        {result.tests.map((t) => (
          <li key={t.index} className="rounded bg-white/70 p-2">
            <span className={t.passed ? "text-emerald-700" : "text-rose-700"}>{t.passed ? "✓" : "✕"}</span> Prueba {t.index + 1}
            {t.hidden && <span className="ml-1 text-xs text-slate-500">(oculta)</span>}
            {!t.passed && t.status !== "ok" && <span className="ml-2 text-xs text-slate-500">{STATUS_TEXT[t.status] ?? t.status}</span>}
            {!t.hidden && !t.passed && t.expected !== undefined && (
              <div className="mt-1 grid gap-2 font-mono text-xs sm:grid-cols-2">
                <div>
                  <p className="text-slate-500">Esperado</p>
                  <pre className="whitespace-pre-wrap rounded bg-slate-100 p-1">{t.expected}</pre>
                </div>
                <div>
                  <p className="text-slate-500">Tu salida</p>
                  <pre className="whitespace-pre-wrap rounded bg-slate-100 p-1">{t.actual || t.stderr || "(sin salida)"}</pre>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const STATUS_TEXT: Record<string, string> = {
  runtime_error: "error en ejecución",
  compile_error: "no compila",
  timeout: "tiempo agotado",
  memory: "memoria excedida",
  unavailable: "servidor no disponible",
};

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

function ClosedPhase({ def, results, myResponse, snap }: PanelProps) {
  const points = myResponse?.points ?? 0;
  const rankInActivity = results?.ranking.find((r) => r.studentId === snap.me.studentId)?.rank ?? null;

  let headline: string;
  let tone: string;
  if (!myResponse) {
    headline = "No respondiste esta actividad";
    tone = "bg-slate-100 text-slate-700";
  } else if (def.kind === "quiz") {
    headline = myResponse.isCorrect ? "¡Correcto!" : "Incorrecto";
    tone = myResponse.isCorrect ? "bg-emerald-500 text-white" : "bg-rose-500 text-white";
  } else if (def.kind === "challenge") {
    headline = myResponse.isCorrect ? "¡Reto resuelto!" : "Reto entregado";
    tone = myResponse.isCorrect ? "bg-emerald-500 text-white" : "bg-amber-400 text-slate-900";
  } else {
    headline = "¡Gracias por participar!";
    tone = "bg-blue-500 text-white";
  }

  return (
    <div className="space-y-3">
      <div className={`rounded-2xl p-5 text-center ${tone}`}>
        <p className="text-xl font-bold">{headline}</p>
        <p className="mt-1 text-4xl font-extrabold tabular-nums">+{points} pts</p>
        <p className="mt-1 text-sm opacity-90">
          Total: {snap.me.total} pts{snap.me.rank ? ` · puesto #${snap.me.rank} de ${snap.me.participants}` : ""}
          {rankInActivity ? ` · #${rankInActivity} en esta actividad` : ""}
        </p>
      </div>

      {(def.kind === "quiz" || def.kind === "poll") && results?.counts && (
        <ChoiceResults options={def.options} counts={results.counts} correct={results.correct} mine={(myResponse?.value as { choices?: number[] } | undefined)?.choices ?? []} />
      )}

      {results && results.ranking.length > 0 && (
        <div className="rounded-xl border border-slate-200 p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Puntos obtenidos en esta actividad</p>
          <ol className="space-y-1 text-sm">
            {results.ranking.slice(0, 5).map((r) => (
              <li key={r.studentId} className={`flex items-center gap-2 rounded px-2 py-1 ${r.studentId === snap.me.studentId ? "bg-blue-50 font-semibold" : ""}`}>
                <span className="w-6 text-center text-slate-500">{["🥇", "🥈", "🥉"][r.rank - 1] ?? r.rank}</span>
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                <span className="font-semibold tabular-nums text-emerald-700">+{r.points}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function ChoiceResults({ options, counts, correct, mine }: { options: MdNode[][]; counts: number[]; correct: number[] | null; mine: number[] }) {
  const total = Math.max(1, counts.reduce((a, b) => a + b, 0));
  return (
    <div className="space-y-1.5">
      {options.map((opt, i) => {
        const ok = correct?.includes(i);
        return (
          <div key={i} className={`relative overflow-hidden rounded-lg border p-2.5 text-sm ${ok ? "border-emerald-400" : "border-slate-200"}`}>
            <div className={`absolute inset-y-0 left-0 ${ok ? "bg-emerald-100" : "bg-slate-100"}`} style={{ width: `${(counts[i] / total) * 100}%` }} />
            <div className="relative flex items-center gap-2">
              <span className="w-5 font-bold text-slate-500">{ok ? "✓" : OPTION_LETTERS[i]}</span>
              <span className="min-w-0 flex-1">
                <Inline nodes={opt} />
                {mine.includes(i) && <span className="ml-2 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">TU RESPUESTA</span>}
              </span>
              <span className="tabular-nums text-slate-600">{counts[i]}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function EndedView({ snap }: { snap: AudienceSnapshot }) {
  useEffect(() => {
    document.title = `${snap.title} · sesión finalizada`;
  }, [snap.title]);
  return (
    <Shell>
      <div className="mx-auto mt-16 max-w-md rounded-2xl bg-white p-8 text-center shadow-card">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Sesión finalizada</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">{snap.title}</h1>
        <p className="mt-6 text-5xl font-extrabold tabular-nums text-slate-900">{snap.me.total} pts</p>
        {snap.me.rank && (
          <p className="mt-1 text-slate-600">
            Puesto #{snap.me.rank} de {snap.me.participants}
          </p>
        )}
        <p className="mt-6 text-sm text-slate-500">Tu asistencia quedó registrada. ¡Gracias por participar!</p>
        {snap.leaderboard.length > 0 && (
          <ol className="mt-6 space-y-1 text-left text-sm">
            {snap.leaderboard.slice(0, 5).map((e) => (
              <li key={e.studentId} className={`flex gap-2 rounded px-2 py-1 ${e.studentId === snap.me.studentId ? "bg-blue-50 font-semibold" : ""}`}>
                <span className="w-6 text-center">{["🥇", "🥈", "🥉"][e.rank - 1] ?? e.rank}</span>
                <span className="flex-1 truncate">{e.name}</span>
                <span className="tabular-nums">{e.total}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Shell>
  );
}
