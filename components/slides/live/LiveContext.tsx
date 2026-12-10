"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { ActivityResults, ActivityState, LeaderboardEntry } from "@/lib/live/protocol";

/**
 * What the slide renderer needs to draw interactive blocks with live data.
 * Absent (editor, thumbnails, public link, PDF) → blocks render a static
 * preview. The projector provides every activity; a student's device only
 * the current one.
 */
export interface LiveRenderValue {
  mode: "host" | "audience";
  /** serverNow − Date.now(): countdowns follow the server's clock. */
  clockOffset: number;
  activities: Record<string, ActivityState>;
  results: Record<string, ActivityResults>;
  leaderboard: LeaderboardEntry[];
  joinCode: string | null;
  participantCount: number;
  /** Audience: highlights the student's own row in rankings. */
  meId?: string;
}

const LiveRenderContext = createContext<LiveRenderValue | null>(null);

export function LiveRenderProvider({ value, children }: { value: LiveRenderValue | null; children: ReactNode }) {
  return <LiveRenderContext.Provider value={value}>{children}</LiveRenderContext.Provider>;
}

export function useLiveRender(): LiveRenderValue | null {
  return useContext(LiveRenderContext);
}

/** Seconds left until `closesAt` (server clock), refreshed 4×/s; null without a deadline. */
export function useCountdown(closesAt: number | null | undefined, clockOffset: number): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!closesAt) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [closesAt]);
  if (!closesAt) return null;
  return Math.max(0, Math.ceil((closesAt - (now + clockOffset)) / 1000));
}

export function formatSeconds(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export const KIND_LABEL: Record<ActivityState["kind"], string> = {
  poll: "Encuesta",
  quiz: "Pregunta",
  open: "Respuesta abierta",
  challenge: "Reto de código",
};

export const OPTION_LETTERS = "ABCDEFGH";
