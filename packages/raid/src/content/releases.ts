export const ALL_OPEN = Date.UTC(2026, 11, 6);
export const CLOSES = {
  "banner-1": Date.UTC(2026, 11, 8),
  "groot-night": Date.UTC(2026, 11, 22),
  "penguin-month": Date.UTC(2027, 0, 5),
  "up-the-tree": Date.UTC(2027, 0, 19),
  nexus: Date.UTC(2027, 0, 26),
  "groot-night-again": Date.UTC(2027, 0, 12),
} as const;
export const NEXUS_OPENS = Date.UTC(2026, 11, 29);

export const RELEASES = [
  { id: "base", at: 0, joins: "opening" },
  { id: "groot", at: 0, joins: "next" },
  { id: "gaz-stall", at: 0, joins: "next" },
  { id: "groot-night", at: ALL_OPEN, joins: "opening" },
  { id: "penguin-month", at: ALL_OPEN, joins: "opening" },
  { id: "up-the-tree", at: ALL_OPEN, joins: "opening" },
  { id: "banner-1-ends", at: CLOSES["banner-1"], joins: "opening" },
  { id: "groot-night-ends", at: CLOSES["groot-night"], joins: "opening" },
  { id: "nexus", at: NEXUS_OPENS, joins: "opening" },
  { id: "penguin-month-ends", at: CLOSES["penguin-month"], joins: "opening" },
  { id: "groot-night-again-ends", at: CLOSES["groot-night-again"], joins: "opening" },
  { id: "up-the-tree-ends", at: CLOSES["up-the-tree"], joins: "opening" },
  { id: "nexus-ends", at: CLOSES.nexus, joins: "opening" },
] as const;
export type ReleaseId = (typeof RELEASES)[number]["id"];

declare const eraBrand: unique symbol;
// An era is how many releases are open: it only grows.
export type Era = number & { readonly [eraBrand]: true };

export const isEra = (v: unknown): v is Era =>
  typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= RELEASES.length;
function era(n: number): Era {
  if (!isEra(n)) throw new RangeError(`An era is a whole number from 1 to ${RELEASES.length}, not ${n}`);
  return n;
}

// Every release open: what any stored id may be one of.
export const LAST_ERA: Era = era(RELEASES.length);

// Only Leaf's clock: a page reads the era Leaf sent it.
export const eraAt = (now: number): Era => era(Math.max(1, RELEASES.filter((r) => r.at <= now).length));

export const eraOf = (release: ReleaseId): Era => era(RELEASES.findIndex((r) => r.id === release) + 1);

// What "no era" means, for everything kept before there was one: the era live when eras came in, the base and the expansion's first release.
export const LEGACY_ERA: Era = eraOf("groot");

export function pullsEra(at: Era): Era {
  let n: number = at;
  while (n > 1 && RELEASES[n - 1]?.joins === "next") n--;
  return era(n);
}
