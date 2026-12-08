import { describe, expect, it } from "vitest";
import { compareTermsDesc, nextTerm, pickDefaultTerm, termLabel } from "@/lib/terms";

describe("termLabel", () => {
  it("formats semesters as period/year", () => {
    expect(termLabel({ year: 2026, period: 1 })).toBe("1/2026");
    expect(termLabel({ year: 2026, period: 2 })).toBe("2/2026");
  });

  it("names summer and winter courses", () => {
    expect(termLabel({ year: 2026, period: 3 })).toBe("Verano 2026");
    expect(termLabel({ year: 2026, period: 4 })).toBe("Invierno 2026");
  });
});

describe("compareTermsDesc", () => {
  it("sorts newest first, with winter between the semesters and summer last", () => {
    const terms = [
      { year: 2026, period: 1 },
      { year: 2025, period: 2 },
      { year: 2026, period: 3 },
      { year: 2026, period: 2 },
      { year: 2026, period: 4 },
    ];
    expect(terms.sort(compareTermsDesc).map(termLabel)).toEqual([
      "Verano 2026",
      "2/2026",
      "Invierno 2026",
      "1/2026",
      "2/2025",
    ]);
  });
});

describe("pickDefaultTerm", () => {
  it("prefers the newest open term", () => {
    const picked = pickDefaultTerm([
      { id: "a", year: 2026, period: 1, status: "OPEN" as const },
      { id: "b", year: 2026, period: 2, status: "CLOSED" as const },
      { id: "c", year: 2025, period: 2, status: "OPEN" as const },
    ]);
    expect(picked?.id).toBe("a");
  });

  it("falls back to the newest term when all are closed", () => {
    const picked = pickDefaultTerm([
      { id: "a", year: 2025, period: 2, status: "CLOSED" as const },
      { id: "b", year: 2026, period: 1, status: "CLOSED" as const },
    ]);
    expect(picked?.id).toBe("b");
  });

  it("returns null with no terms", () => {
    expect(pickDefaultTerm([])).toBeNull();
  });
});

describe("nextTerm", () => {
  it("goes 1 → 2 in the same year and 2 → 1 of the next year", () => {
    expect(nextTerm({ year: 2026, period: 1 })).toEqual({ year: 2026, period: 2 });
    expect(nextTerm({ year: 2026, period: 2 })).toEqual({ year: 2027, period: 1 });
  });
});
