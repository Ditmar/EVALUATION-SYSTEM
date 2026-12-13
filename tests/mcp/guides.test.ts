import { describe, expect, it } from "vitest";
import { validateContent } from "@/lib/mcp/content";
import { CONTENT_TYPES, readGuide } from "@/lib/mcp/guides";

describe("authoring guides", () => {
  it.each(CONTENT_TYPES)("%s: the files exist and the bundled example is valid", async (type) => {
    const [spec, example] = await readGuide(type);
    expect(spec.length).toBeGreaterThan(500);
    if (!example) return;
    const source = example.replace(/^Ejemplo completo:\n\n/, "");
    const input = type === "exam" ? { exam: JSON.parse(source) } : { markdown: source };
    expect(validateContent(type, input)).toMatchObject({ valid: true });
  });
});
