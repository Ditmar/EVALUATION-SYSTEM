import { describe, expect, it } from "vitest";
import { findActivity, parsePresentation, unescapeTestValue } from "@/lib/slides/parse-presentation";
import { stripInteractiveSecrets } from "@/lib/slides/source";
import { audienceSlide } from "@/lib/live/sanitize";
import type { ActivityDef } from "@/lib/slides/types";

const FM = `---\ntitle: Prueba\n---\n`;

function parse(body: string) {
  return parsePresentation(`${FM}\n${body}`);
}

function activityOf(body: string): ActivityDef {
  const { deck, errors } = parse(body);
  expect(errors).toEqual([]);
  const def = findActivity(deck.slides[0].body);
  expect(def).not.toBeNull();
  return def!;
}

const QUIZ = `# ¿Cuánto es 2+2?\n\n{{quiz id="suma" time="20"}}\n- [ ] 3\n- [x] 4\n- [ ] 5\n{{/quiz}}\n`;
const CHALLENGE = [
  "# Suma",
  "",
  '{{challenge id="suma" language="python" time="300" points="50"}}',
  "Lee dos enteros y muestra su suma.",
  "",
  "```python",
  "a, b = map(int, input().split())",
  "```",
  "",
  '{{test input="2 3" output="5"}}',
  '{{test input="1\\n2" output="3\\n" hidden}}',
  "{{/challenge}}",
  "",
].join("\n");

describe("interactive activities", () => {
  it("parses a quiz: options from the list, correct ones from [x], defaults", () => {
    const def = activityOf(QUIZ);
    expect(def).toMatchObject({ kind: "quiz", key: "suma", time: 20, points: 100, correct: [1], multiple: false });
    if (def.kind !== "quiz") throw new Error();
    expect(def.options).toHaveLength(3);
    expect(def.prompt).toEqual([]);
  });

  it("marks a quiz with several correct options as multiple", () => {
    const def = activityOf(`{{quiz}}\nElige los pares\n- [x] 2\n- [ ] 3\n- [x] 4\n{{/quiz}}\n`);
    expect(def).toMatchObject({ kind: "quiz", correct: [0, 2], multiple: true, key: "slide-1", time: null });
    expect(def.prompt).toHaveLength(1);
  });

  it("requires a correct answer and at least two options", () => {
    expect(parse(`{{quiz}}\n- [ ] a\n- [ ] b\n{{/quiz}}`).errors[0].message).toMatch(/respuesta correcta/);
    expect(parse(`{{poll}}\n- solo una\n{{/poll}}`).errors[0].message).toMatch(/al menos 2 opciones/);
  });

  it("parses poll and open activities with their attributes", () => {
    expect(activityOf(`{{poll multiple time="15" points="5"}}\n- a\n- b\n{{/poll}}`)).toMatchObject({ kind: "poll", multiple: true, time: 15, points: 5 });
    expect(activityOf(`{{open display="list" max-length="60"}}\n¿Ideas?\n{{/open}}`)).toMatchObject({ kind: "open", display: "list", maxLength: 60, points: 10 });
  });

  it("parses a challenge: starter file from the fence, tests with escapes, IDE config", () => {
    const def = activityOf(CHALLENGE);
    if (def.kind !== "challenge") throw new Error("expected challenge");
    expect(def.points).toBe(50);
    expect(def.ide.language).toBe("python");
    expect(def.ide.entry).toBe("main.py");
    expect(def.ide.starterFiles[0].content).toContain("input().split()");
    expect(def.tests).toEqual([
      { input: "2 3", output: "5", hidden: false },
      { input: "1\n2", output: "3\n", hidden: true },
    ]);
    expect(def.testCount).toBe(2);
    // The statement stays; the starter code is not repeated in it.
    expect(def.prompt.map((b) => b.type)).toEqual(["paragraph"]);
  });

  it("rejects a challenge without tests or language, and {{test}} outside a challenge", () => {
    expect(parse(`{{challenge language="python"}}\n{{/challenge}}`).errors[0].message).toMatch(/al menos un \{\{test/);
    expect(parse(`{{challenge}}\n{{test output="1"}}\n{{/challenge}}`).errors[0].message).toMatch(/language/);
    expect(parse(`{{test output="1"}}`).errors[0].message).toMatch(/solo puede usarse dentro de \{\{challenge\}\}/);
  });

  it("allows one activity per slide and unique ids across the deck", () => {
    expect(parse(`{{poll}}\n- a\n- b\n{{/poll}}\n{{poll}}\n- a\n- b\n{{/poll}}`).errors[0].message).toMatch(/una actividad interactiva/);
    const dup = parse(`{{poll id="x"}}\n- a\n- b\n{{/poll}}\n\n---\n\n{{poll id="x"}}\n- a\n- b\n{{/poll}}`);
    expect(dup.errors[0].message).toMatch(/ya se usa en la diapositiva 1/);
  });

  it("finds activities nested in columns", () => {
    const { deck, errors } = parse(`{{columns}}\nTexto\n{{col}}\n{{poll}}\n- a\n- b\n{{/poll}}\n{{/columns}}`);
    expect(errors).toEqual([]);
    expect(findActivity(deck.slides[0].body)?.kind).toBe("poll");
  });

  it("parses {{leaderboard}}", () => {
    const { deck, errors } = parse(`# Ranking\n\n{{leaderboard top="5"}}`);
    expect(errors).toEqual([]);
    expect(deck.slides[0].body).toEqual([{ type: "leaderboard", top: 5 }]);
  });

  it("unescapes \\n, \\t and \\\\ in test values", () => {
    expect(unescapeTestValue("a\\nb\\tc\\\\n")).toBe("a\nb\tc\\n");
  });
});

describe("audience safety", () => {
  it("stripInteractiveSecrets hides quiz answers and every challenge test", () => {
    const md = `${FM}\n${QUIZ}\n---\n\n${CHALLENGE}\n---\n\n- [x] checklist fuera de un quiz\n\n\`\`\`md\n{{test output="1"}}\n\`\`\`\n`;
    const out = stripInteractiveSecrets(md);
    expect(out).not.toMatch(/- \[x\] 4/);
    expect(out).toMatch(/- \[ \] 4/);
    expect(out).not.toMatch(/\{\{test input/);
    expect(out).toMatch(/- \[x\] checklist fuera de un quiz/);
    expect(out).toMatch(/\{\{test output="1"\}\}/); // inside a code fence: untouched
    const def = findActivity(parsePresentation(out).deck.slides[0].body);
    expect(def?.kind === "quiz" && def.correct).toEqual([]);
  });

  it("stripInteractiveSecrets removes multi-line {{test}} directives", () => {
    const out = stripInteractiveSecrets(`{{challenge language="python"}}\n{{test input="1"\n  output="2"}}\nfin\n{{/challenge}}`);
    expect(out).toBe(`{{challenge language="python"}}\nfin\n{{/challenge}}`);
  });

  it("audienceSlide drops notes, quiz answers and hidden tests", () => {
    const quizSlide = parse(`${QUIZ}\n{{notes}}\nSecreto\n{{/notes}}`).deck.slides[0];
    const safe = audienceSlide(quizSlide);
    expect(safe.notes).toEqual([]);
    const def = findActivity(safe.body);
    expect(def?.kind === "quiz" && def.correct).toEqual([]);

    const challenge = audienceSlide(parse(CHALLENGE).deck.slides[0]);
    const c = findActivity(challenge.body);
    if (c?.kind !== "challenge") throw new Error();
    expect(c.tests).toEqual([{ input: "2 3", output: "5", hidden: false }]);
    expect(c.testCount).toBe(2);
  });
});
