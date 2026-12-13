import { ContentError } from "@/lib/content/errors";

export interface TextEdit {
  old_text: string;
  new_text: string;
}

const toLf = (value: string) => value.replace(/\r\n/g, "\n");

/**
 * Reemplazos exactos, en orden, cada uno sobre el resultado del anterior.
 * `old_text` debe aparecer una sola vez: ante la duda no se cambia nada.
 */
export function applyEdits(source: string, edits: TextEdit[]): string {
  // El Markdown pegado en el panel puede traer CRLF; la IA siempre escribe LF.
  const usesCrlf = source.includes("\r\n");
  const result = edits.reduce((text, edit, index) => {
    const oldText = toLf(edit.old_text);
    const found = text.split(oldText).length - 1;
    if (found !== 1) {
      throw new ContentError(
        found === 0
          ? `Edición ${index + 1}: no se encontró old_text. Copia el fragmento exacto con get_content.`
          : `Edición ${index + 1}: old_text aparece ${found} veces. Incluye más contexto para que sea único.`,
        400
      );
    }
    // Con función: en un texto, "$&" y "$1" tendrían significado especial.
    return text.replace(oldText, () => toLf(edit.new_text));
  }, toLf(source));
  return usesCrlf ? result.replace(/\n/g, "\r\n") : result;
}
