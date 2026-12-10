import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { collectAssetIds, findActivity, parsePresentation } from "@/lib/slides/parse-presentation";
import { deleteSlide, duplicateSlide, getSlideTexts, insertSlide, moveSlide, setSlideAttributes, slideIndexAtLine } from "@/lib/slides/edit-ops";
import { splitSource } from "@/lib/slides/source";

const FM = `---\ntitle: Prueba\n---\n`;

function deck(body: string, fm = FM) {
  return parsePresentation(`${fm}\n${body}`);
}

describe("parsePresentation", () => {
  it("splits slides on --- lines and extracts the leading heading as title", () => {
    const { deck: d, errors } = deck(`# Uno\n\nTexto\n\n---\n\n## Dos\n\n- a\n- b\n`);
    expect(errors).toEqual([]);
    expect(d.slides).toHaveLength(2);
    expect(d.slides[0].title).toEqual([{ type: "text", value: "Uno" }]);
    expect(d.slides[1].title).toEqual([{ type: "text", value: "Dos" }]);
    expect(d.slides[1].body[0].type).toBe("list");
  });

  it("does not split on --- inside a fenced code block", () => {
    const { deck: d, errors } = deck("```yaml\na: 1\n---\nb: 2\n```\n");
    expect(errors).toEqual([]);
    expect(d.slides).toHaveLength(1);
    expect(d.slides[0].body[0]).toMatchObject({ type: "code", lang: "yaml", value: "a: 1\n---\nb: 2" });
  });

  it("reads the {{slide}} directive, including multi-line attributes", () => {
    const { deck: d, errors } = deck(`{{slide\n  layout="center"\n  theme="dark"\n  kicker="INTRO"}}\n# Hola`);
    expect(errors).toEqual([]);
    const s = d.slides[0];
    expect(s.layout).toBe("center");
    expect(s.theme).toBe("dark");
    expect(s.kicker).toBe("INTRO");
    expect(s.valign).toBe("center");
    expect(s.directiveLines).toEqual({ from: 5, to: 8 });
  });

  it("requires a title in the frontmatter and reports invalid theme values", () => {
    const { errors } = parsePresentation(`---\ntheme: neon\n---\n\n# x`);
    expect(errors.map((e) => e.message).join(" ")).toContain('"title"');
    expect(errors.map((e) => e.message).join(" ")).toContain('"theme" inválido');
  });

  it("accepts an unquoted aspect ratio (YAML base-60 quirk)", () => {
    const { deck: d, errors } = parsePresentation(`---\ntitle: T\naspect: 4:3\n---\n\n# x`);
    expect(errors).toEqual([]);
    expect(d.frontmatter.aspect).toBe("4:3");
  });

  it("builds columns split by {{col}}", () => {
    const { deck: d, errors } = deck(`{{columns widths="2|1"}}\nIzquierda\n{{col}}\nDerecha\n{{/columns}}`);
    expect(errors).toEqual([]);
    const block = d.slides[0].body[0];
    expect(block.type).toBe("columns");
    if (block.type !== "columns") return;
    expect(block.widths).toEqual([2, 1]);
    expect(block.columns).toHaveLength(2);
  });

  it("builds numbered cards from headings with custom colors", () => {
    const { deck: d, errors } = deck(`{{cards numbered colors="blue|purple"}}\n### A\nuno\n### B\ndos\n### C\ntres\n{{/cards}}`);
    expect(errors).toEqual([]);
    const block = d.slides[0].body[0];
    if (block.type !== "cards") throw new Error("expected cards");
    expect(block.numbered).toBe(true);
    expect(block.cards.map((c) => c.color)).toEqual(["blue", "purple", "blue"]);
    expect(block.cols).toBe(3);
  });

  it("builds stats from a list with bold values", () => {
    const { deck: d, errors } = deck(`{{stats}}\n- **20%** Teoría\n- 25% Laboratorio\n{{/stats}}`);
    expect(errors).toEqual([]);
    const block = d.slides[0].body[0];
    if (block.type !== "stats") throw new Error("expected stats");
    expect(block.items.map((i) => i.value)).toEqual(["20%", "25%"]);
    expect(block.items[0].label).toEqual([{ type: "text", value: "Teoría" }]);
  });

  it("turns ###### headings into colored eyebrow labels", () => {
    const { deck: d } = deck(`###### ESTUDIANTE {purple}\n\n###### DOCENTE`);
    expect(d.slides[0].body).toEqual([
      { type: "eyebrow", color: "purple", children: [{ type: "text", value: "ESTUDIANTE" }] },
      { type: "eyebrow", color: "purple", children: [{ type: "text", value: "DOCENTE" }] },
    ]);
  });

  it("keeps task-list state for checklists", () => {
    const { deck: d } = deck(`- [x] sí\n- [ ] no`);
    const list = d.slides[0].body[0];
    if (list.type !== "list") throw new Error("expected list");
    expect(list.children.map((c) => (c.type === "listItem" ? c.checked : undefined))).toEqual([true, false]);
  });

  it("extracts speaker notes out of the slide body", () => {
    const { deck: d, errors } = deck(`# T\n\n{{notes}}\nRecordar el ejemplo.\n{{/notes}}`);
    expect(errors).toEqual([]);
    expect(d.slides[0].body).toEqual([]);
    expect(d.slides[0].notes).toHaveLength(1);
  });

  it("reports unclosed and mismatched containers with slide and line", () => {
    const { errors } = deck(`{{panel}}\n{{callout}}\nx\n{{/panel}}`);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].slide).toBe(1);
    expect(errors.some((e) => e.message.includes("{{/callout}}"))).toBe(true);
  });

  it("rejects unknown directives, unknown attributes and unsafe URLs", () => {
    const { errors } = deck(`{{slide layout="split" image="javascript:alert(1)" colour="x"}}\n{{video src="x"}}\n# T`);
    const text = errors.map((e) => e.message).join("\n");
    expect(text).toContain("Directiva desconocida");
    expect(text).toContain('Atributo desconocido "colour"');
    expect(text).toContain("image inválido");
  });

  it("rejects embedded HTML", () => {
    const { errors } = deck(`<script>alert(1)</script>`);
    expect(errors[0].message).toContain("HTML embebido");
  });

  it("accepts library images and records their ids", () => {
    const src = `${FM}\n{{slide layout="split" image="asset:abc123"}}\n# T\n\n![diagrama](asset:def456)\n\n{{image src="asset:abc123" width="60%"}}`;
    const { errors, deck: d } = parsePresentation(src);
    expect(errors).toEqual([]);
    expect(d.slides[0].image).toBe("asset:abc123");
    expect(collectAssetIds(src).sort()).toEqual(["abc123", "def456"]);
  });

  it("parses the bundled seminar example without errors", () => {
    const source = readFileSync(path.resolve(__dirname, "../../examples/slides-seminario-sample.md"), "utf8");
    const { errors, deck: d } = parsePresentation(source);
    expect(errors).toEqual([]);
    expect(d.slides.length).toBeGreaterThanOrEqual(6);
  });
});

describe("slide edit operations", () => {
  const source = `${FM}\n# A\n\n---\n\n# B\n\n---\n\n# C\n`;

  it("moves, duplicates, deletes and inserts slides", () => {
    expect(getSlideTexts(moveSlide(source, 0, 2)).slides).toEqual(["# B", "# C", "# A"]);
    expect(getSlideTexts(duplicateSlide(source, 1)).slides).toEqual(["# A", "# B", "# B", "# C"]);
    expect(getSlideTexts(deleteSlide(source, 0)).slides).toEqual(["# B", "# C"]);
    const inserted = insertSlide(source, 0, "\n# Nueva\n");
    expect(inserted.index).toBe(1);
    expect(getSlideTexts(inserted.source).slides).toEqual(["# A", "# Nueva", "# B", "# C"]);
  });

  it("adds, rewrites and removes the {{slide}} directive in place", () => {
    const first = parsePresentation(source).deck.slides[1];
    const added = setSlideAttributes(source, first, { layout: "center", theme: "dark" });
    expect(added).toContain('{{slide layout="center" theme="dark"}}\n# B');

    const reparsed = parsePresentation(added).deck.slides[1];
    expect(reparsed.layout).toBe("center");
    const changed = setSlideAttributes(added, reparsed, { ...reparsed.attrs, theme: "", kicker: "X" });
    expect(changed).toContain('{{slide layout="center" kicker="X"}}');

    const removed = setSlideAttributes(changed, parsePresentation(changed).deck.slides[1], {});
    expect(removed).toBe(source);
  });

  it("maps editor lines to slides", () => {
    const slides = parsePresentation(source).deck.slides;
    expect(slideIndexAtLine(slides, 1)).toBe(0);
    expect(slideIndexAtLine(slides, slides[1].startLine)).toBe(1);
    expect(slideIndexAtLine(slides, 999)).toBe(2);
  });

  it("keeps frontmatter separate from the first slide", () => {
    const split = splitSource(source);
    expect(split.yaml).toBe("title: Prueba");
    expect(split.chunks[0].startLine).toBe(4);
  });
});

describe("frontmatter and diff helpers", () => {
  it("rewrites frontmatter keeping the body and unknown keys", async () => {
    const { setFrontmatter, minimalChange } = await import("@/lib/slides/edit-ops");
    const src = `---\ntitle: Viejo\ncustom: 1\n---\n\n# A\n`;
    const next = setFrontmatter(src, { title: "Nuevo", theme: "dark", aspect: "16:9" });
    const { deck: d, errors } = parsePresentation(next);
    expect(errors).toEqual([]);
    expect(d.frontmatter.title).toBe("Nuevo");
    expect(d.frontmatter.theme).toBe("dark");
    expect(next).toContain("custom: 1");
    expect(next.endsWith("# A\n")).toBe(true);
    expect(minimalChange("abcXdef", "abcYYdef")).toEqual({ from: 3, to: 4, insert: "YY" });
    expect(minimalChange("same", "same")).toBeNull();
  });
});

describe("bundled decks", () => {
  it("match the example files and parse without errors", async () => {
    const { GUIDE_DECK, INTERACTIVE_EXAMPLE, SEMINAR_EXAMPLE } = await import("@/lib/slides/examples");
    // Normalized: git may check the .md files out with CRLF on Windows.
    const read = (f: string) => readFileSync(path.resolve(__dirname, "../../examples", f), "utf8").replace(/\r\n/g, "\n");
    expect(SEMINAR_EXAMPLE).toBe(read("slides-seminario-sample.md"));
    expect(INTERACTIVE_EXAMPLE).toBe(read("slides-clase-interactiva.md"));
    expect(GUIDE_DECK).toBe(read("slides-guia.md"));
    const guide = parsePresentation(GUIDE_DECK);
    expect(guide.errors).toEqual([]);
    expect(guide.deck.slides.length).toBeGreaterThan(8);
    const interactive = parsePresentation(INTERACTIVE_EXAMPLE);
    expect(interactive.errors).toEqual([]);
    const kinds = new Set(interactive.deck.slides.map((s) => findActivity(s.body)?.kind).filter(Boolean));
    expect([...kinds].sort()).toEqual(["challenge", "open", "poll", "quiz"]);
  });
});

describe("stripSpeakerNotes", () => {
  it("removes notes blocks but keeps {{notes}} text inside code fences", async () => {
    const { stripSpeakerNotes } = await import("@/lib/slides/source");
    const src = `${FM}\n# A\n\n{{notes}}\nsecreto\n{{/notes}}\n\n\`\`\`md\n{{notes}}\n\`\`\`\n`;
    const out = stripSpeakerNotes(src);
    expect(out).not.toContain("secreto");
    expect(out).toContain("```md\n{{notes}}\n```");
    expect(parsePresentation(out).deck.slides[0].notes).toEqual([]);
  });
});
