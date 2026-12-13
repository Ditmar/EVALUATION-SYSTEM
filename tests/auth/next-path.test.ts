import { expect, it } from "vitest";
import { safeNextPath } from "@/lib/auth/next-path";

it("keeps internal paths with their query", () => {
  expect(safeNextPath("/oauth/authorize?a=1&b=%2F", "/admin")).toBe("/oauth/authorize?a=1&b=%2F");
});

it.each([null, "", "https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "javascript:alert(1)"])("falls back for %j", (raw) => {
  expect(safeNextPath(raw, "/admin")).toBe("/admin");
});
