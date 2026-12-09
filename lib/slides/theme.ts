import { SLIDE_ASPECTS, SLIDE_HEIGHT, type AccentColor, type SlideAspect } from "./types";

export const ACCENT_HEX: Record<AccentColor, string> = {
  blue: "#3b82f6",
  purple: "#8b5cf6",
  cyan: "#22d3ee",
  green: "#19d3a2",
  orange: "#fbb347",
  pink: "#ec4899",
  red: "#f43f5e",
  yellow: "#facc15",
};

export const ACCENT_LABEL: Record<AccentColor, string> = {
  blue: "Azul",
  purple: "Morado",
  cyan: "Cian",
  green: "Verde",
  orange: "Naranja",
  pink: "Rosa",
  red: "Rojo",
  yellow: "Amarillo",
};

const CHART_PALETTE = ["blue", "purple", "green", "orange", "cyan", "pink", "red", "yellow"] as const;

/**
 * Mermaid `base` theme tuned to the slide palette, so diagrams and charts
 * (pie, xychart) use the same accents as cards and stats on both themes.
 */
export function mermaidInit(theme: "light" | "dark"): Record<string, unknown> {
  const dark = theme === "dark";
  const palette = CHART_PALETTE.map((c) => ACCENT_HEX[c]);
  const pies = Object.fromEntries(palette.map((hex, i) => [`pie${i + 1}`, hex]));
  return {
    theme: "base",
    themeVariables: {
      darkMode: dark,
      background: "transparent",
      fontSize: "18px",
      primaryColor: dark ? "#12253f" : "#e0ecff",
      primaryBorderColor: dark ? "#3b82f6" : "#3b82f6",
      primaryTextColor: dark ? "#f8fafc" : "#0f172a",
      secondaryColor: dark ? "#1d1b3f" : "#ede9fe",
      tertiaryColor: dark ? "#0e2a2a" : "#dcfce7",
      lineColor: dark ? "#93a3bb" : "#52607a",
      textColor: dark ? "#e2e8f0" : "#0f172a",
      mainBkg: dark ? "#12253f" : "#e0ecff",
      nodeBorder: "#3b82f6",
      clusterBkg: dark ? "#0d1a2d" : "#f1f5f9",
      edgeLabelBackground: dark ? "#0d1a2d" : "#f4f7fb",
      actorBkg: dark ? "#12253f" : "#e0ecff",
      actorBorder: "#3b82f6",
      actorTextColor: dark ? "#f8fafc" : "#0f172a",
      signalColor: dark ? "#e2e8f0" : "#0f172a",
      signalTextColor: dark ? "#e2e8f0" : "#0f172a",
      noteBkgColor: dark ? "#3b2f12" : "#fef3c7",
      noteTextColor: dark ? "#fde68a" : "#713f12",
      ...pies,
      pieStrokeColor: dark ? "#070f1d" : "#ffffff",
      pieOuterStrokeColor: "transparent",
      pieSectionTextColor: "#ffffff",
      pieTitleTextColor: dark ? "#f8fafc" : "#0f172a",
      pieLegendTextColor: dark ? "#e2e8f0" : "#0f172a",
      xyChart: {
        backgroundColor: "transparent",
        titleColor: dark ? "#f8fafc" : "#0f172a",
        xAxisLabelColor: dark ? "#cbd5e1" : "#334155",
        yAxisLabelColor: dark ? "#cbd5e1" : "#334155",
        xAxisLineColor: dark ? "#475569" : "#94a3b8",
        yAxisLineColor: dark ? "#475569" : "#94a3b8",
        xAxisTickColor: dark ? "#475569" : "#94a3b8",
        yAxisTickColor: dark ? "#475569" : "#94a3b8",
        plotColorPalette: palette.join(", "),
      },
    },
  };
}

export function slideSize(aspect: SlideAspect): { width: number; height: number } {
  return { width: SLIDE_ASPECTS[aspect], height: SLIDE_HEIGHT };
}
