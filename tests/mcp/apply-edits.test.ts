import { describe, expect, it } from "vitest";
import { applyEdits } from "@/lib/mcp/apply-edits";

describe("applyEdits", () => {
  it("applies edits in order, each on the previous result", () => {
    expect(applyEdits("uno dos", [{ old_text: "uno", new_text: "tres" }, { old_text: "tres dos", new_text: "fin" }])).toBe("fin");
  });

  it("refuses a missing or ambiguous fragment", () => {
    expect(() => applyEdits("a a", [{ old_text: "a", new_text: "b" }])).toThrow("2 veces");
    expect(() => applyEdits("a", [{ old_text: "z", new_text: "b" }])).toThrow("Edición 1");
  });

  it("inserts replacement patterns literally", () => {
    expect(applyEdits("x", [{ old_text: "x", new_text: "$& $1 $$" }])).toBe("$& $1 $$");
  });

  it("keeps CRLF documents in CRLF", () => {
    expect(applyEdits("a\r\nb\r\nc", [{ old_text: "a\nb", new_text: "1\n2" }])).toBe("1\r\n2\r\nc");
  });
});
