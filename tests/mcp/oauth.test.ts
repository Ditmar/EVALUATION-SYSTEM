import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authorizationRedirect, describeRedirect, isAllowedRedirectUri, isOwnResource, matchesRedirectUri, verifyPkce } from "@/lib/mcp/oauth";
import { normalizeScopes } from "@/lib/mcp/scopes";

beforeEach(() => vi.stubEnv("APP_URL", "https://examenes.ejemplo.edu/"));
afterEach(() => vi.unstubAllEnvs());

describe("redirect URIs", () => {
  it("accepts https and http only on the local machine", () => {
    expect(isAllowedRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(isAllowedRedirectUri("http://127.0.0.1:4000/callback")).toBe(true);
    for (const uri of ["http://evil.com/cb", "http://localhost.evil.com/cb", "javascript:alert(1)", "https://a@evil.com/", "https://a.com/#x", "nope"]) {
      expect(isAllowedRedirectUri(uri), uri).toBe(false);
    }
  });

  it("matches exactly, ignoring only the loopback port", () => {
    expect(matchesRedirectUri(["http://localhost/callback"], "http://localhost:51234/callback")).toBe(true);
    expect(matchesRedirectUri(["http://localhost/callback"], "http://localhost:51234/other")).toBe(false);
    expect(matchesRedirectUri(["http://localhost/callback"], "http://127.0.0.1:51234/callback")).toBe(false);
    expect(matchesRedirectUri(["https://claude.ai/cb"], "https://claude.ai:8443/cb")).toBe(false);
    expect(matchesRedirectUri(["https://claude.ai/cb"], "https://claude.ai/cb/")).toBe(false);
  });

  it("only vouches for exact known hosts", () => {
    expect(describeRedirect("https://claude.ai/cb").trust).toBe("known");
    expect(describeRedirect("https://claude.ai.evil.com/cb").trust).toBe("unknown");
    expect(describeRedirect("http://localhost:9/cb").trust).toBe("local");
  });
});

describe("PKCE", () => {
  const verifier = "a".repeat(43);
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  it("accepts the matching verifier only", () => {
    expect(verifyPkce(verifier, challenge)).toBe(true);
    expect(verifyPkce("b".repeat(43), challenge)).toBe(false);
    expect(verifyPkce("corto", challenge)).toBe(false);
    expect(verifyPkce(verifier, "x")).toBe(false);
  });
});

it("binds tokens to this server's MCP URL", () => {
  expect(isOwnResource(null)).toBe(true);
  expect(isOwnResource("https://examenes.ejemplo.edu/api/mcp")).toBe(true);
  expect(isOwnResource("https://otro.com/api/mcp")).toBe(false);
});

it("returns iss and state without losing the callback's own query", () => {
  const url = new URL(authorizationRedirect("https://app.com/cb?tenant=1", "a&b", { code: "c" }));
  expect(Object.fromEntries(url.searchParams)).toEqual({ tenant: "1", code: "c", state: "a&b", iss: "https://examenes.ejemplo.edu" });
});

it("normalizes scopes: reading is always included, unknown ones are dropped", () => {
  expect(normalizeScopes([])).toEqual(["content:read"]);
  expect(normalizeScopes(["content:publish", "admin"])).toEqual(["content:read", "content:publish"]);
});
