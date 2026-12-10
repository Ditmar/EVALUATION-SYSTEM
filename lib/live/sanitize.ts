import type { ActivityDef, Slide, SlideBlock } from "@/lib/slides/types";

/**
 * What a student's browser may receive. The projector renders the full deck
 * (it belongs to the teacher), but every slide sent to the audience goes
 * through here: no speaker notes, no quiz answers, no hidden tests.
 */
export function audienceActivity(def: ActivityDef): ActivityDef {
  switch (def.kind) {
    case "quiz":
      return { ...def, correct: [] };
    case "challenge":
      return { ...def, tests: def.tests.filter((t) => !t.hidden) };
    default:
      return def;
  }
}

function mapBlocks(blocks: SlideBlock[]): SlideBlock[] {
  return blocks.map((block): SlideBlock => {
    switch (block.type) {
      case "activity":
        return { type: "activity", activity: audienceActivity(block.activity) };
      case "columns":
        return { ...block, columns: block.columns.map(mapBlocks) };
      case "panel":
      case "callout":
        return { ...block, children: mapBlocks(block.children) };
      case "cards":
        return { ...block, cards: block.cards.map((c) => ({ ...c, body: mapBlocks(c.body) })) };
      default:
        return block;
    }
  });
}

export function audienceSlide(slide: Slide): Slide {
  return { ...slide, body: mapBlocks(slide.body), notes: [], errors: [] };
}
