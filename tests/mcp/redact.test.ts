import { describe, expect, it } from "vitest";
import { REDACTED, redactIdentity } from "@/lib/mcp/redact";

const student = { nombres: "José Luis", apellidos: "Pérez-Gómez Núñez", ci: "7654321-1A", correo: "j.perez+uni@mail.com" };
const redact = (text: string) => redactIdentity(text, student);

describe("redactIdentity", () => {
  it.each([
    "José Luis Pérez-Gómez Núñez",
    "jose luis perez-gomez nunez",
    "PÉREZ-GÓMEZ NÚÑEZ, JOSÉ LUIS",
    "José Pérez-Gómez",
    "jose_perez-gomez",
    "7654321-1A",
    "J.Perez+uni@mail.com",
  ])("removes %j", (value) => {
    expect(redact(`// Autor: ${value}\nprint(1)`)).toBe(`// Autor: ${REDACTED}\nprint(1)`);
  });

  it("leaves code and lone first names alone", () => {
    const code = 'String[] nombres = {"José", "Luis"}; // 17654321-1AB';
    expect(redact(code)).toBe(code);
  });

  it("ignores missing data and short CIs", () => {
    expect(redactIdentity("x = 12", { nombres: "", apellidos: "", ci: "12", correo: null })).toBe("x = 12");
  });

  it("does not choke on regex characters", () => {
    expect(redactIdentity("a", { nombres: "A(b", apellidos: "c]d*", ci: "[1234]", correo: "a\\b@c.d" })).toBe("a");
  });
});
