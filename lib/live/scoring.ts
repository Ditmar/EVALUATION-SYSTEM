import type { ActivityDef, ChallengeActivity, OpenActivity, PollActivity, QuizActivity } from "@/lib/slides/types";

/**
 * Pure rules of live activities: what a valid answer is, how many points it
 * earns and how answers are aggregated. No DB, no sockets — unit tested in
 * tests/live/scoring.test.ts.
 */

export type ValidatedAnswer = { ok: true; value: { choices: number[] } | { text: string } } | { ok: false; error: string };

/** Checks a student's raw answer against the activity (poll, quiz or open; challenges go through Piston). */
export function validateAnswer(def: ActivityDef, raw: unknown): ValidatedAnswer {
  if (def.kind === "open") {
    const text = typeof raw === "object" && raw !== null ? (raw as { text?: unknown }).text : undefined;
    if (typeof text !== "string") return { ok: false, error: "Respuesta inválida." };
    const clean = normalizeOpenText(text);
    if (!clean) return { ok: false, error: "Escribe una respuesta." };
    if (clean.length > def.maxLength) return { ok: false, error: `Máximo ${def.maxLength} caracteres.` };
    return { ok: true, value: { text: clean } };
  }
  if (def.kind === "challenge") return { ok: false, error: "Los retos de código se envían con «Enviar solución»." };

  const choices = typeof raw === "object" && raw !== null ? (raw as { choices?: unknown }).choices : undefined;
  if (!Array.isArray(choices) || choices.length === 0) return { ok: false, error: "Elige una opción." };
  const unique = Array.from(new Set(choices));
  if (!unique.every((c) => Number.isInteger(c) && c >= 0 && c < def.options.length)) return { ok: false, error: "Opción inválida." };
  if (!def.multiple && unique.length !== 1) return { ok: false, error: "Elige solo una opción." };
  return { ok: true, value: { choices: (unique as number[]).sort((a, b) => a - b) } };
}

/** Trim, collapse whitespace; case is kept for display but ignored when grouping. */
export function normalizeOpenText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function isQuizCorrect(def: Pick<QuizActivity, "correct">, choices: number[]): boolean {
  const want = [...def.correct].sort((a, b) => a - b);
  const got = Array.from(new Set(choices)).sort((a, b) => a - b);
  return want.length === got.length && want.every((c, i) => c === got[i]);
}

/**
 * Kahoot-style: a correct answer is worth between 50% and 100% of the
 * points, decreasing linearly with the time taken when the quiz has a timer;
 * without a timer every correct answer is worth the full points.
 */
export function quizPoints(def: Pick<QuizActivity, "points" | "time" | "correct">, choices: number[], elapsedMs: number): number {
  if (!isQuizCorrect(def, choices)) return 0;
  if (!def.time) return def.points;
  const fraction = Math.min(1, Math.max(0, elapsedMs / (def.time * 1000)));
  return Math.round(def.points * (1 - fraction / 2));
}

/** Poll and open questions reward participation. */
export function participationPoints(def: Pick<PollActivity | OpenActivity, "points">): number {
  return def.points;
}

export function challengePoints(def: Pick<ChallengeActivity, "points">, passed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((def.points * passed) / total);
}

/** Program output comparison: ignores trailing spaces on each line and trailing blank lines (and \r). */
export function normalizeOutput(output: string): string {
  return output
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .join("\n")
    .replace(/\n+$/, "");
}

export function outputMatches(actual: string, expected: string): boolean {
  return normalizeOutput(actual) === normalizeOutput(expected);
}

export function countChoices(optionCount: number, answers: { choices: number[] }[]): number[] {
  const counts = new Array<number>(optionCount).fill(0);
  for (const a of answers) for (const c of a.choices) if (c >= 0 && c < optionCount) counts[c]++;
  return counts;
}

/** Groups open answers case-insensitively, keeping the most common spelling; most frequent first. */
export function groupWords(texts: string[], limit = 80): { text: string; count: number }[] {
  const groups = new Map<string, { spellings: Map<string, number>; count: number }>();
  for (const raw of texts) {
    const text = normalizeOpenText(raw);
    if (!text) continue;
    const key = text.toLocaleLowerCase("es");
    const g = groups.get(key) ?? { spellings: new Map(), count: 0 };
    g.count++;
    g.spellings.set(text, (g.spellings.get(text) ?? 0) + 1);
    groups.set(key, g);
  }
  return Array.from(groups.values())
    .map((g) => ({ text: [...g.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0], count: g.count }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, "es"))
    .slice(0, limit);
}

/** Standard competition ranking ("1, 2, 2, 4") by `score`, highest first; ties ordered by name. */
export function rankBy<T extends { name: string }>(items: T[], score: (item: T) => number): Array<T & { rank: number }> {
  const sorted = [...items].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name, "es"));
  let rank = 0;
  let prev: number | null = null;
  return sorted.map((item, i) => {
    const s = score(item);
    if (prev === null || s !== prev) rank = i + 1;
    prev = s;
    return { ...item, rank };
  });
}
