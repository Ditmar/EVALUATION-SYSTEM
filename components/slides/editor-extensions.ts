"use client";

import { autocompletion, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { markdown } from "@codemirror/lang-markdown";
import { Prec, type Extension } from "@codemirror/state";
import { Decoration, EditorView, MatchDecorator, ViewPlugin, keymap, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { BLOCK_TEMPLATES, resolveCursor, type BlockTemplate } from "@/lib/slides/templates";

export interface SlideEditorHooks {
  save: () => void;
  /** Opens the image picker; the chosen image is inserted at `pos`. */
  requestImage: (pos: number) => void;
  /** Uploads pasted/dropped image files and inserts them at `pos`. */
  uploadImages: (files: File[], pos: number) => void;
}

// --- "/" block menu -----------------------------------------------------------

const GROUP_RANK: Record<BlockTemplate["group"], number> = { Diapositivas: 0, Interactivas: 1, Componentes: 2, Contenido: 3, Diagramas: 4 };

/** True when the previous non-blank line is a slide separator or the frontmatter close (so a new slide needs no extra `---`). */
function atSlideStart(view: EditorView, lineNumber: number): boolean {
  for (let n = lineNumber - 1; n >= 1; n--) {
    const text = view.state.doc.line(n).text.trim();
    if (text) return text === "---";
  }
  return true;
}

export function insertTemplate(view: EditorView, template: BlockTemplate, from: number, to: number) {
  let text = template.text;
  const line = view.state.doc.lineAt(from);
  if (template.slide && text.startsWith("---\n\n") && atSlideStart(view, line.number)) text = text.slice(5);
  // Whole slides start on their own line; blocks start on a fresh line too.
  if (from > line.from && view.state.sliceDoc(line.from, from).trim()) text = "\n" + text;
  const { text: insert, cursor } = resolveCursor(text);
  view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + cursor }, scrollIntoView: true, userEvent: "input.complete" });
  view.focus();
}

function slashCompletions(hooks: { current: SlideEditorHooks }) {
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(/\/[\p{L}\w-]*$/u);
    if (!match) return null;
    const line = context.state.doc.lineAt(match.from);
    // Only at the start of a line (ignoring indentation): "/" elsewhere is just text (URLs, fractions...).
    if (context.state.sliceDoc(line.from, match.from).trim()) return null;
    if (match.from === match.to && !context.explicit) return null;

    const slashPos = match.from;
    const options: Completion[] = BLOCK_TEMPLATES.map((t) => ({
      label: t.label,
      detail: t.description,
      type: t.slide ? "class" : t.group === "Diagramas" ? "function" : "keyword",
      section: { name: t.group, rank: GROUP_RANK[t.group] },
      apply: (view: EditorView, _c: Completion, _from: number, to: number) => {
        if (t.action === "image") {
          view.dispatch({ changes: { from: slashPos, to, insert: "" } });
          hooks.current.requestImage(slashPos);
          return;
        }
        insertTemplate(view, t, slashPos, to);
      },
    }));

    return { from: slashPos + 1, options, validFor: /^[\p{L}\w-]*$/u };
  };
}

// --- Highlighting -------------------------------------------------------------

const directiveMatcher = new MatchDecorator({
  regexp: /\{\{\/?[a-zA-Z][\w-]*[^}\n]*\}?\}?/g,
  decoration: Decoration.mark({ class: "cm-slide-directive" }),
});

const separatorMatcher = new MatchDecorator({
  regexp: /^---\s*$/g,
  decorate: (add, from) => add(from, from, Decoration.line({ class: "cm-slide-separator" })),
});

function matcherPlugin(matcher: MatchDecorator) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = matcher.createDeco(view);
      }
      update(update: ViewUpdate) {
        this.decorations = matcher.updateDeco(update, this.decorations);
      }
    },
    { decorations: (v) => v.decorations }
  );
}

// --- Extensions ---------------------------------------------------------------

function imageFiles(list: FileList | null | undefined): File[] {
  return Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
}

export function slideEditorExtensions(hooks: { current: SlideEditorHooks }): Extension[] {
  return [
    markdown(),
    EditorView.lineWrapping,
    autocompletion({ override: [slashCompletions(hooks)], icons: false, defaultKeymap: true, maxRenderedOptions: 60 }),
    matcherPlugin(directiveMatcher),
    matcherPlugin(separatorMatcher),
    Prec.highest(
      keymap.of([
        {
          key: "Mod-s",
          preventDefault: true,
          run: () => {
            hooks.current.save();
            return true;
          },
        },
      ])
    ),
    EditorView.domEventHandlers({
      paste(event, view) {
        const files = imageFiles(event.clipboardData?.files);
        if (!files.length) return false;
        event.preventDefault();
        hooks.current.uploadImages(files, view.state.selection.main.head);
        return true;
      },
      drop(event, view) {
        const files = imageFiles(event.dataTransfer?.files);
        if (!files.length) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;
        hooks.current.uploadImages(files, pos);
        return true;
      },
    }),
    EditorView.theme({
      "&": { fontSize: "13px", height: "100%" },
      ".cm-scroller": { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", lineHeight: "1.6" },
      ".cm-tooltip-autocomplete ul li": { padding: "3px 8px !important" },
      ".cm-completionLabel": { fontWeight: "500" },
      ".cm-completionDetail": { color: "#64748b", fontStyle: "normal", marginLeft: "10px" },
      ".cm-completionSection": { fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.05em", color: "#94a3b8", padding: "6px 8px 2px" },
    }),
  ];
}
