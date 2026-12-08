// Real members' news never says how much Leaf anybody was paid, nor more than the server's event does.
import { isRecord } from "@sequoia-leaf/kit/net.ts";

import type { Happening, Person, Tone } from "./guild.ts";

export type Line = readonly [string, Tone];

export function inTownLine(n: number): string {
  if (n <= 0) return "The town is quiet.";
  return n === 1 ? "1 is in town." : `${n} are in town.`;
}

export function names(who: readonly Person[]): string {
  const said = who.map((p) => (p.you ? "You" : p.name));
  const shown = said.length > 3 ? [...said.slice(0, 2), `${said.length - 2} more`] : said;
  if (shown.length <= 1) return shown[0] ?? "Somebody";
  return `${shown.slice(0, -1).join(", ")} and ${shown.at(-1) ?? ""}`;
}

const one = (p: Person): string => (p.you ? "You" : p.name);

export const LEVELS_TOLD = 5;

export function lineFor(h: Happening): Line | null {
  switch (h.kind) {
    case "party":
      return [`${names(h.who)} came back from ${h.raid}.`, "coral"];
    case "war":
      return [`${names(h.who)} fought at ${h.land}.`, "rose"];
    case "reached":
      return !h.who.you && h.level % LEVELS_TOLD !== 0 ? null : [`${one(h.who)} reached level ${h.level}.`, "leaf"];
    case "milestone":
      return [`${one(h.who)} reached a milestone: ${h.label}.`, "gold"];
  }
}

export function likedLine(event: unknown): Line | null {
  const by = isRecord(event) && isRecord(event.data) && isRecord(event.data.by) ? event.data.by.username : null;
  return typeof by === "string" && by !== "" ? [`${by} likes your camp.`, "rose"] : null;
}

// In milliseconds.
export const PACE = 20_000;
// In milliseconds.
export const STALE = 5 * 60_000;

export function makePace<T>(): { add(item: T, now: number): void; due(now: number): T[] } {
  const queue: { item: T; at: number }[] = [];
  let last = -Infinity;
  return {
    add(item, now) {
      queue.push({ item, at: now });
    },
    due(now) {
      while (queue[0] && now - queue[0].at > STALE) queue.shift();
      const next = queue[0];
      if (!next || now - last < PACE) return [];
      queue.shift();
      last = now;
      return [next.item];
    },
  };
}
