import { describe, expect, it } from "vitest";
import { MAX_TAG_LENGTH, TagsSchema, normalizeTag, normalizeTags, tagKey } from "@/lib/tags";

describe("normalizeTag", () => {
  it("collapses and trims whitespace", () => {
    expect(normalizeTag("  Cultura   general ")).toBe("Cultura general");
  });

  it("caps the length", () => {
    expect(normalizeTag("x".repeat(50))).toHaveLength(MAX_TAG_LENGTH);
  });
});

describe("normalizeTags", () => {
  it("drops empty tags and duplicates ignoring case and accents, keeping the first spelling", () => {
    expect(normalizeTags(["Práctica", " practica ", "", "PRÁCTICA", "Cultura general"])).toEqual([
      "Práctica",
      "Cultura general",
    ]);
  });
});

describe("tagKey", () => {
  it("matches tags regardless of case and accents", () => {
    expect(tagKey("Sin valor Académico")).toBe(tagKey("sin valor academico"));
  });
});

describe("TagsSchema", () => {
  it("normalizes valid input", () => {
    expect(TagsSchema.parse([" Práctica ", "práctica"])).toEqual(["Práctica"]);
  });

  it("rejects more than 10 distinct tags", () => {
    expect(TagsSchema.safeParse(Array.from({ length: 11 }, (_, i) => `t${i}`)).success).toBe(false);
  });
});
