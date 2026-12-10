import { describe, expect, it } from "vitest";
import {
  challengePoints,
  countChoices,
  groupWords,
  isQuizCorrect,
  normalizeOutput,
  outputMatches,
  quizPoints,
  rankBy,
  validateAnswer,
} from "@/lib/live/scoring";
import type { OpenActivity, PollActivity, QuizActivity } from "@/lib/slides/types";

const opt = (t: string) => [{ type: "text" as const, value: t }];
const quiz: QuizActivity = { kind: "quiz", key: "q", prompt: [], time: 20, points: 100, options: [opt("a"), opt("b"), opt("c")], correct: [1], multiple: false };
const poll: PollActivity = { kind: "poll", key: "p", prompt: [], time: null, points: 10, options: [opt("a"), opt("b")], multiple: true };
const open: OpenActivity = { kind: "open", key: "o", prompt: [], time: null, points: 10, display: "cloud", maxLength: 10 };

describe("validateAnswer", () => {
  it("accepts one valid choice for single-answer activities", () => {
    expect(validateAnswer(quiz, { choices: [1] })).toEqual({ ok: true, value: { choices: [1] } });
    expect(validateAnswer(quiz, { choices: [0, 1] }).ok).toBe(false);
    expect(validateAnswer(quiz, { choices: [3] }).ok).toBe(false);
    expect(validateAnswer(quiz, { choices: [] }).ok).toBe(false);
    expect(validateAnswer(quiz, "1").ok).toBe(false);
  });

  it("dedupes and sorts multiple choices", () => {
    expect(validateAnswer(poll, { choices: [1, 0, 1] })).toEqual({ ok: true, value: { choices: [0, 1] } });
  });

  it("normalizes open text and enforces max length", () => {
    expect(validateAnswer(open, { text: "  hola   mundo " })).toEqual({ ok: true, value: { text: "hola mundo" } });
    expect(validateAnswer(open, { text: "   " }).ok).toBe(false);
    expect(validateAnswer(open, { text: "x".repeat(11) }).ok).toBe(false);
  });
});

describe("points", () => {
  it("quiz: 100% instantly, 50% at the buzzer, 0 when wrong", () => {
    expect(quizPoints(quiz, [1], 0)).toBe(100);
    expect(quizPoints(quiz, [1], 10_000)).toBe(75);
    expect(quizPoints(quiz, [1], 20_000)).toBe(50);
    expect(quizPoints(quiz, [1], 99_000)).toBe(50);
    expect(quizPoints(quiz, [0], 0)).toBe(0);
    expect(quizPoints({ ...quiz, time: null }, [1], 99_000)).toBe(100);
  });

  it("quiz with several correct options needs the exact set", () => {
    expect(isQuizCorrect({ correct: [0, 2] }, [2, 0])).toBe(true);
    expect(isQuizCorrect({ correct: [0, 2] }, [0])).toBe(false);
    expect(isQuizCorrect({ correct: [0, 2] }, [0, 1, 2])).toBe(false);
  });

  it("challenge points are proportional to the tests passed", () => {
    expect(challengePoints({ points: 100 }, 2, 3)).toBe(67);
    expect(challengePoints({ points: 100 }, 0, 0)).toBe(0);
  });
});

describe("output comparison", () => {
  it("ignores trailing spaces, CRLF and trailing blank lines, but not inner differences", () => {
    expect(normalizeOutput("5  \r\n6\n\n")).toBe("5\n6");
    expect(outputMatches("5\n", "5")).toBe(true);
    expect(outputMatches(" 5", "5")).toBe(false);
    expect(outputMatches("5\n\n6", "5\n6")).toBe(false);
  });
});

describe("aggregation", () => {
  it("counts choices per option", () => {
    expect(countChoices(3, [{ choices: [0] }, { choices: [0, 2] }, { choices: [5] }])).toEqual([2, 0, 1]);
  });

  it("groups open answers case-insensitively, most frequent first", () => {
    expect(groupWords(["API", "api", "Api", "REST", "rest ", "graphql"])).toEqual([
      { text: "API", count: 3 },
      { text: "REST", count: 2 },
      { text: "graphql", count: 1 },
    ]);
  });

  it("ranks with ties sharing a position", () => {
    const ranked = rankBy(
      [
        { name: "Ana", score: 10 },
        { name: "Beto", score: 30 },
        { name: "Carla", score: 10 },
        { name: "Dani", score: 5 },
      ],
      (x) => x.score
    );
    expect(ranked.map((r) => [r.name, r.rank])).toEqual([
      ["Beto", 1],
      ["Ana", 2],
      ["Carla", 2],
      ["Dani", 4],
    ]);
  });
});
