import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { type GameId, GAMES } from "./games.ts";

export type Place = "town" | "camp" | "grove";

// In seconds.
export const CLOSE_IN = 0.55;
export const NIGHTFALL = 0.6;
export const DAYBREAK = 0.75;
// In seconds.
export const LEAD = 0.9;
export const AWAKE = 0.35;

export type Screen<T extends { readonly place: Place }, V> =
  | { readonly at: "playing"; readonly place: Place }
  | { readonly at: "dusk"; readonly from: Place; readonly to: T; readonly lead: number; readonly dark: number }
  | { readonly at: "dawn"; readonly place: Place; readonly dark: number }
  | {
      readonly at: "closing";
      readonly place: Place;
      readonly game: GameId;
      readonly door: Pt;
      readonly visit: V;
      readonly open: number;
    }
  | { readonly at: "inside"; readonly place: Place; readonly game: GameId; readonly door: Pt; readonly visit: V }
  | {
      readonly at: "opening";
      readonly place: Place;
      readonly game: GameId;
      readonly door: Pt;
      readonly open: number;
      readonly onward: T | null;
    };

export type Cue<T, V> =
  | { readonly kind: "tick"; readonly dt: number; readonly near: boolean }
  | { readonly kind: "walk"; readonly to: T }
  | { readonly kind: "door"; readonly game: GameId; readonly door: Pt; readonly visit: V }
  | { readonly kind: "ready" }
  | { readonly kind: "back" };

export const placeOf = (s: Screen<{ readonly place: Place }, unknown>): Place => (s.at === "dusk" ? s.from : s.place);

export const darkOf = (s: Screen<{ readonly place: Place }, unknown>): number =>
  s.at === "dusk" || s.at === "dawn" ? s.dark : 0;

export const openOf = (s: Screen<{ readonly place: Place }, unknown>): number =>
  s.at === "closing" || s.at === "opening" ? s.open : s.at === "inside" ? 0 : 1;

export function irisRadius(s: Screen<{ readonly place: Place }, unknown>, far: number, scale: number): number {
  if (s.at !== "closing" && s.at !== "inside" && s.at !== "opening") return far;
  const radius = Math.min(far, (GAMES[s.game].threshold ?? 0) * scale);
  const open = openOf(s);
  return radius + (far - radius) * open * open;
}

export const inGame = (s: Screen<{ readonly place: Place }, unknown>): boolean =>
  s.at === "closing" || s.at === "inside";

export const mayAct = (s: Screen<{ readonly place: Place }, unknown>): boolean =>
  s.at === "playing" || (s.at === "dawn" && s.dark < AWAKE);

export const takesWalk = (s: Screen<{ readonly place: Place }, unknown>): boolean =>
  s.at === "playing" || s.at === "dawn" || s.at === "opening";

const elsewhere = (from: Place, to: Place): boolean => to !== from || to === "camp";

export function next<T extends { readonly place: Place }, V>(s: Screen<T, V>, cue: Cue<T, V>): Screen<T, V> {
  switch (cue.kind) {
    case "tick":
      return tick(s, cue.dt, cue.near);
    case "walk":
      if (!takesWalk(s) || !elsewhere(placeOf(s), cue.to.place)) return s;
      if (s.at === "playing") return { at: "dusk", from: s.place, to: cue.to, lead: LEAD, dark: 0 };
      if (s.at === "dawn") return { at: "dusk", from: s.place, to: cue.to, lead: 0, dark: s.dark };
      if (s.at === "opening") return s.onward === null ? { ...s, onward: cue.to } : s;
      return s;
    case "door":
      if (!mayAct(s)) return s;
      return { at: "closing", place: placeOf(s), game: cue.game, door: cue.door, visit: cue.visit, open: 1 };
    case "ready":
      return s.at === "closing" ? inside(s) : s;
    case "back":
      if (s.at !== "closing" && s.at !== "inside") return s;
      return { at: "opening", place: s.place, game: s.game, door: s.door, open: openOf(s), onward: null };
  }
}

function inside<V>(s: { place: Place; game: GameId; door: Pt; visit: V }) {
  return { at: "inside" as const, place: s.place, game: s.game, door: s.door, visit: s.visit };
}

function tick<T extends { readonly place: Place }, V>(s: Screen<T, V>, dt: number, near: boolean): Screen<T, V> {
  if (dt <= 0) return s;
  switch (s.at) {
    case "playing":
    case "inside":
      return s;
    case "dusk": {
      if (s.lead > 0) return { ...s, lead: near ? 0 : Math.max(0, s.lead - dt) };
      const dark = Math.min(1, s.dark + dt / NIGHTFALL);
      return dark >= 1 ? { at: "dawn", place: s.to.place, dark: 1 } : { ...s, dark };
    }
    case "dawn": {
      const dark = Math.max(0, s.dark - dt / DAYBREAK);
      return dark <= 0 ? { at: "playing", place: s.place } : { ...s, dark };
    }
    case "closing": {
      const open = Math.max(0, s.open - dt / CLOSE_IN);
      return open <= 0 ? inside(s) : { ...s, open };
    }
    case "opening": {
      const open = Math.min(1, s.open + dt / CLOSE_IN);
      if (open < 1) return { ...s, open };
      return s.onward === null
        ? { at: "playing", place: s.place }
        : { at: "dusk", from: s.place, to: s.onward, lead: LEAD, dark: 0 };
    }
  }
}
