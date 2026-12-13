/** Lo que sustituye a un dato personal dentro de una respuesta. */
export const REDACTED = "[dato del estudiante]";

export interface StudentIdentity {
  nombres: string;
  apellidos: string;
  ci: string;
  correo: string | null;
}

const ACCENTS: Record<string, string> = { a: "aá", e: "eé", i: "ií", o: "oó", u: "uúü", n: "nñ" };

const stripAccents = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Patrón que encuentra `value` sin importar mayúsculas, tildes ni separadores entre palabras. */
function loosePattern(value: string): string {
  return stripAccents(value.toLowerCase())
    .trim()
    .split(/\s+/)
    .map((word) => [...word].map((c) => (ACCENTS[c] ? `[${ACCENTS[c]}]` : c.replace(/[\\^$.*+?()[\]{}|/]/, "\\$&"))).join(""))
    .join("[\\s_.,-]+");
}

/**
 * Quita de una respuesta el nombre, el CI y el correo de su autor ("// Autor:
 * Juan Pérez"). Solo busca el nombre junto con el apellido: un nombre suelto
 * ("Ana", "Rosa") puede ser parte legítima del código. Es una ayuda, no una
 * garantía: un apodo o un usuario de GitHub pasan.
 */
export function redactIdentity(text: string, { nombres, apellidos, ci, correo }: StudentIdentity): string {
  const first = (value: string) => value.trim().split(/\s+/)[0] ?? "";
  const names = [
    [nombres, apellidos],
    [nombres, first(apellidos)],
    [first(nombres), apellidos],
    [first(nombres), first(apellidos)],
  ]
    .filter(([name, surname]) => name.trim() && surname.trim())
    .flatMap(([name, surname]) => [`${name} ${surname}`, `${surname} ${name}`]);

  // Un CI muy corto coincidiría con cualquier número del código.
  const identifiers = [correo ?? "", ci.trim().length >= 5 ? ci : ""].filter((value) => value.trim());

  // Lo más largo primero, para no dejar a medias un nombre completo.
  const patterns = [...new Set([...names, ...identifiers])].sort((a, b) => b.length - a.length).map(loosePattern);
  if (patterns.length === 0) return text;
  return text.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:${patterns.join("|")})(?![\\p{L}\\p{N}])`, "giu"), REDACTED);
}
