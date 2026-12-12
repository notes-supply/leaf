import { type EarnedTitle, type PlayerName, titleOf } from "@sequoia-leaf/core";

import { link, register } from "./card.ts";
import { el } from "./dom.ts";
import { isRecord } from "./net.ts";

/** An older page can still show the name when it doesn't know the accolade. */
export function readPlayerName(v: Record<string, unknown>): PlayerName {
  const name = typeof v.name === "string" ? v.name : null;
  const t = v.title;
  if (!isRecord(t) || typeof t.at !== "number" || !Number.isFinite(new Date(t.at).getTime())) return { name };
  const entry = titleOf(t.id);
  return entry ? { name, title: { id: entry.id, at: t.at } } : { name };
}

// The date goes first so an award id can itself contain colons.
export const titleRef = ({ id, at }: EarnedTitle): string => `accolade:${at}:${id}`;

register("accolade", (key) => {
  const i = key.indexOf(":");
  const a = titleOf(key.slice(i + 1));
  const when = new Date(Number(key.slice(0, i)));
  if (!a || i < 1 || !Number.isFinite(when.getTime())) return null;
  return {
    name: a.name,
    glance: a.earned,
    tag: when.toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" }),
  };
});

/** A player's name, with the title they wear opening the accolade it came from. */
export function playerName({ name, title }: PlayerName): HTMLElement {
  const who = el("span", "", {}, name ?? "A member");
  if (title) {
    const word = el("span", "k-s k-gold k-worn", {}, titleOf(title.id)?.title);
    link(word, titleRef(title));
    who.append(" ", word);
  }
  return who;
}
