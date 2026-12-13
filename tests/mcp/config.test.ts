import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appUrl, mcpUrl } from "@/lib/mcp/config";

describe("appUrl", () => {
  beforeEach(() => {
    for (const key of ["APP_URL", "NEXT_PUBLIC_APP_URL", "RAILWAY_PUBLIC_DOMAIN"]) vi.stubEnv(key, "");
    vi.stubEnv("PORT", "8080");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("falls back to localhost with the server port", () => {
    expect(appUrl()).toBe("http://localhost:8080");
  });

  it("uses Railway's public domain when APP_URL is missing", () => {
    vi.stubEnv("RAILWAY_PUBLIC_DOMAIN", "mi-app.up.railway.app");
    expect(mcpUrl()).toBe("https://mi-app.up.railway.app/api/mcp");
  });

  it("prefers APP_URL, with or without scheme", () => {
    vi.stubEnv("RAILWAY_PUBLIC_DOMAIN", "mi-app.up.railway.app");
    vi.stubEnv("APP_URL", "https://examenes.ejemplo.edu/");
    expect(appUrl()).toBe("https://examenes.ejemplo.edu");
    vi.stubEnv("APP_URL", "examenes.ejemplo.edu");
    expect(appUrl()).toBe("https://examenes.ejemplo.edu");
  });
});
