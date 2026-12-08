import type { CampOwner, Place } from "@sequoia-leaf/kit/presence.ts";

import { span } from "./letter.ts";
import { awayFor, inGame, type InRoom, type Where } from "./where.ts";

export type PartName = "In town" | "Elsewhere" | "Seen lately";

const PARTS: readonly PartName[] = ["In town", "Elsewhere", "Seen lately"];

export interface AboutRow {
  id: string;
  name: string;
  part: PartName;
  line: string;
  you: boolean;
  gone?: true;
}

export interface AboutPart {
  title: PartName;
  rows: AboutRow[];
}

export interface About {
  rows: ReadonlyMap<string, AboutRow>;
  count: number;
  alone: boolean;
}

export const partsOf = (a: About): AboutPart[] =>
  PARTS.flatMap((title) => {
    const rows = [...a.rows.values()].filter((r) => r.part === title);
    return rows.length > 0 ? [{ title, rows }] : [];
  });

export const ALONE = "Only you, for now.";

export const WHERE: Readonly<Record<Exclude<Place, "camp">, string>> = {
  town: "in town",
  works: "at the Works",
  table: "at the raid table",
  grove: "in the Grove",
  country: "in the country",
};

export function campWords(id: string, camp: CampOwner | null, me: string): string {
  if (camp === null) return "in a camp";
  if (camp.id === id) return "in their camp";
  return camp.id === me ? "visiting you" : `visiting ${camp.name}`;
}

export const placeWords = (w: Where, me: string): string =>
  w.at === "camp" ? campWords(w.id, w.camp, me) : WHERE[w.at];

export const awayWords = (ms: number): string => `away for ${span(ms / 60_000)}`;

export function doingWords(w: Where, now: number, me: string): string[] {
  if (w.state === "gone") return [];
  const gone = awayFor(w, now);
  return [...(w.at === "town" ? [] : [placeWords(w, me)]), ...(gone === null ? [] : [awayWords(gone)])];
}

export function cardLine(w: Where | undefined, now: number, me: string): string | null {
  const said = w ? doingWords(w, now, me).join(", ") : "";
  return said === "" ? null : said.charAt(0).toUpperCase() + said.slice(1);
}

export const agoLine = (seen: number, now: number): string => `${span(Math.max(0, (now - seen) / 60_000))} ago`;

const line = (...parts: readonly (string | null)[]): string => parts.filter((p) => p !== null && p !== "").join(" · ");
const byName = (a: { name: string }, b: { name: string }): number =>
  a.name.localeCompare(b.name, "en", { sensitivity: "base" });

export function whoIsAbout(o: { me: InRoom; all: ReadonlyMap<string, Where>; now: number }): About {
  const rows = new Map<string, AboutRow>();
  const put = (part: PartName, m: { id: string; name: string }, words: string, you = false): void => {
    if (!rows.has(m.id)) rows.set(m.id, { id: m.id, name: m.name, part, line: words, you });
  };
  const all = [...o.all.values()];

  put("In town", o.me, line(o.me.rank), true);
  const here = all.filter(inGame).toSorted(byName);
  const doing = (w: Where): string => line(w.rank, ...doingWords(w, o.now, o.me.id));
  for (const w of here.filter((x) => x.at === "town")) put("In town", w, doing(w));
  for (const w of here.filter((x) => x.at !== "town")) put("Elsewhere", w, doing(w));
  for (const w of all) {
    if (w.state !== "gone") continue;
    const camp = w.at === "camp" ? placeWords(w, o.me.id) : null;
    put("Seen lately", w, line(w.rank, camp, agoLine(w.seen, o.now)));
  }

  const count = [...rows.values()].filter((r) => r.part !== "Seen lately").length;
  return { rows, count, alone: count === 1 && rows.size === 1 };
}

export function held(showed: About, now: About): About {
  const rows = new Map<string, AboutRow>();
  for (const [id, was] of showed.rows) {
    const is = now.rows.get(id);
    if (is?.part === was.part) rows.set(id, is);
    else
      rows.set(id, {
        ...was,
        line: is === undefined ? was.line : is.part === "In town" ? line(is.line, WHERE.town) : is.line,
        gone: true,
      });
  }
  for (const [id, is] of now.rows) if (!rows.has(id)) rows.set(id, is);
  return { rows, count: now.count, alone: now.alone && showed.alone };
}
