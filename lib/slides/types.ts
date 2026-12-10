/**
 * Slides Markdown Specification v0.1 — intermediate representation.
 *
 * Same policy as `lib/laboratory/types.ts` and `lib/blog/types.ts`: nothing
 * outside `lib/slides/parse-presentation.ts` (and its helpers) reads raw
 * presentation Markdown. The renderer only ever sees these typed nodes.
 */

import type { IdeConfig } from "@/lib/code-runner/types";

export const SLIDE_THEMES = ["light", "dark"] as const;
export type SlideTheme = (typeof SLIDE_THEMES)[number];

export const SLIDE_LAYOUTS = ["default", "title", "section", "center", "split", "image", "blank"] as const;
export type SlideLayout = (typeof SLIDE_LAYOUTS)[number];

export const ACCENT_COLORS = ["blue", "purple", "cyan", "green", "orange", "pink", "red", "yellow"] as const;
export type AccentColor = (typeof ACCENT_COLORS)[number];

export const PANEL_TONES = ["dark", "light", "accent", "muted", "none"] as const;
export type PanelTone = (typeof PANEL_TONES)[number];

export const CALLOUT_TONES = ["success", "danger", "info", "warning", "neutral"] as const;
export type CalloutTone = (typeof CALLOUT_TONES)[number];

export const SLIDE_ASPECTS = { "16:9": 1280, "16:10": 1152, "4:3": 960 } as const;
export type SlideAspect = keyof typeof SLIDE_ASPECTS;

/** Native canvas height in px; width depends on the aspect ratio. Everything is laid out at this size and scaled with CSS. */
export const SLIDE_HEIGHT = 720;

export type VerticalAlign = "top" | "center" | "bottom";

export interface PresentationFrontmatter {
  title: string;
  subtitle: string | null;
  author: string | null;
  date: string | null;
  /** Breadcrumb prefix shown before each slide's `kicker` ("SEMINARIO DE SISTEMAS / ..."). */
  header: string | null;
  /** Small text at the bottom-left of every slide. */
  footer: string | null;
  theme: SlideTheme;
  accent: AccentColor;
  aspect: SlideAspect;
  numbering: boolean;
  tags: string[];
}

/** Whitelisted Markdown node kinds — anything else is a parse error, never a best-effort render. */
export type MdNode =
  | { type: "heading"; depth: 1 | 2 | 3 | 4 | 5 | 6; children: MdNode[] }
  | { type: "paragraph"; children: MdNode[] }
  | { type: "text"; value: string }
  | { type: "strong"; children: MdNode[] }
  | { type: "emphasis"; children: MdNode[] }
  | { type: "delete"; children: MdNode[] }
  | { type: "inlineCode"; value: string }
  | { type: "code"; lang: string | null; value: string; title: string | null; height: number | null }
  | { type: "list"; ordered: boolean; start: number | null; children: MdNode[] }
  | { type: "listItem"; checked: boolean | null; children: MdNode[] }
  | { type: "table"; align: Array<"left" | "right" | "center" | null>; children: MdNode[] }
  | { type: "tableRow"; children: MdNode[] }
  | { type: "tableCell"; children: MdNode[] }
  | { type: "image"; url: string; alt: string | null; title: string | null }
  | { type: "thematicBreak" }
  | { type: "blockquote"; children: MdNode[] }
  | { type: "link"; url: string; children: MdNode[] }
  | { type: "break" }
  | { type: "math"; value: string }
  | { type: "inlineMath"; value: string };

export interface CardItem {
  color: AccentColor;
  title: MdNode[];
  body: SlideBlock[];
}

export interface StatItem {
  color: AccentColor;
  value: string;
  label: MdNode[];
}

// ---------------------------------------------------------------------------
// Interactive activities (live sessions)
// ---------------------------------------------------------------------------

export const ACTIVITY_KINDS = ["poll", "quiz", "open", "challenge"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export interface ChallengeTest {
  input: string;
  output: string;
  /** Hidden tests are graded but their input/expected output never reach students. */
  hidden: boolean;
}

interface ActivityBase {
  /** Stable id inside the deck (`id="..."` or `slide-<n>`): the key of the activity in a live session. */
  key: string;
  /** Question text (any Markdown/components) shown above the answer UI. */
  prompt: SlideBlock[];
  /** Countdown in seconds; null = the presenter closes it by hand. */
  time: number | null;
  /** Maximum points a student can earn (participation points for poll/open). */
  points: number;
}

export interface PollActivity extends ActivityBase {
  kind: "poll";
  options: MdNode[][];
  multiple: boolean;
}

export interface QuizActivity extends ActivityBase {
  kind: "quiz";
  options: MdNode[][];
  /** Indexes of the correct options. Empty in the audience copy (never sent to students before closing). */
  correct: number[];
  multiple: boolean;
}

export interface OpenActivity extends ActivityBase {
  kind: "open";
  display: "cloud" | "list";
  maxLength: number;
}

export interface ChallengeActivity extends ActivityBase {
  kind: "challenge";
  ide: IdeConfig;
  /** In the audience copy only the visible tests remain; `testCount` keeps the real total. */
  tests: ChallengeTest[];
  testCount: number;
}

export type ActivityDef = PollActivity | QuizActivity | OpenActivity | ChallengeActivity;

/** A block on a slide: plain Markdown, or one of the `{{...}}` layout components. */
export type SlideBlock =
  | MdNode
  | { type: "eyebrow"; color: AccentColor; children: MdNode[] }
  | { type: "columns"; widths: number[]; valign: VerticalAlign; columns: SlideBlock[][] }
  | { type: "cards"; numbered: boolean; cols: number; cards: CardItem[] }
  | { type: "stats"; line: boolean; items: StatItem[] }
  | { type: "panel"; tone: PanelTone; color: AccentColor; align: "left" | "center"; children: SlideBlock[] }
  | { type: "callout"; tone: CalloutTone; children: SlideBlock[] }
  | { type: "figure"; src: string; alt: string; caption: string | null; fit: "contain" | "cover"; width: string | null; height: string | null }
  | { type: "spacer"; size: number }
  | { type: "activity"; activity: ActivityDef }
  | { type: "leaderboard"; top: number };

export interface Slide {
  /** 0-based position among rendered slides. */
  index: number;
  /** 1-based line numbers (in the full source, frontmatter included) of the slide's first and last line. */
  startLine: number;
  endLine: number;
  /** 1-based line range of the `{{slide ...}}` directive, if the slide has one. */
  directiveLines: { from: number; to: number } | null;
  /** Raw `{{slide}}` attributes, kept so the editor can rewrite the directive without losing unknown keys. */
  attrs: Record<string, string>;
  layout: SlideLayout;
  theme: SlideTheme;
  accent: AccentColor;
  kicker: string | null;
  background: string | null;
  /** Side image for `layout="split"`. */
  image: string | null;
  imageSide: "left" | "right";
  valign: VerticalAlign;
  numbered: boolean;
  /** Inline children of the slide's leading `#`/`##` heading, rendered as the slide title. */
  title: MdNode[] | null;
  body: SlideBlock[];
  notes: MdNode[];
  errors: string[];
}

export interface PresentationDeck {
  frontmatter: PresentationFrontmatter;
  slides: Slide[];
}

export interface PresentationParseError {
  message: string;
  /** 1-based slide number, when the error belongs to one. */
  slide?: number;
  /** 1-based line in the full source, when known. */
  line?: number;
}

/**
 * Always returns a deck (so the editor can keep previewing while the author
 * types), plus every problem found. A presentation is valid — publishable —
 * only when `errors` is empty.
 */
export interface PresentationParseResult {
  deck: PresentationDeck;
  errors: PresentationParseError[];
}
