// bun apps/api/test/retired-dry-run.ts <database path>
// What reading every Works yard with smog gone (2026-12-12, `packages/factory/src/retired.ts`) does, on a database opened
// read-only: nothing is written, and only numbers are said (no player, no name, no id). Each yard is read by these rules,
// written again and read once more. It is held to its stored text: the same depot, Coins, goals, research and launches,
// but the launches Roots spent given back; Clean ground and Cleaner ground stay named until the next command that pays
// the till in, which pays their folios into the ledger (`payIn`): that is done here on a copy, and held to the folios'
// worth, the till never past what a reader reads back. And it is held, to the byte, to the same text with what smog kept
// taken out by hand: so the smog, a slowed piece's work and the research and track gone change nothing else. Pieces and what they hold are counted
// against the stored text too: a text kept by an older version can read otherwise by being read at all, and does so
// alike without smog. It counts the yards that kept smog and the plots it slowed when the text was written (step 1 or
// more: 1,000 on a plot of 192 tiles, by area). Exits 1 if a yard is unreadable or anything moved.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";
import { unpackCells } from "@sequoia-leaf/factory/cells.ts";
import { payIn } from "@sequoia-leaf/factory/did.ts";
import { REASON } from "@sequoia-leaf/factory/reasons.ts";
import {
  isRetired,
  NO_RETIRED,
  RETIRED_TRACK,
  retiredGood,
  retiredGoods,
  toldKept,
} from "@sequoia-leaf/factory/retired.ts";

import { landsOf } from "../src/world/land.ts";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
/** A kept count by name, sorted, with nothing kept at 0. */
const tallied = (v: unknown): [string, unknown][] =>
  Object.entries(isRec(v) ? v : {})
    .filter(([, n]) => n !== 0)
    .toSorted(([a], [b]) => a.localeCompare(b));

/** A yard's pieces as kept, in every place: how many of each kind, and how many of each thing they hold or carry. */
function pieces(rec: Rec): { kinds: [number, number][]; things: [number, number][] } | null {
  const [kinds, things] = [new Map<number, number>(), new Map<number, number>()];
  const add = (m: Map<number, number>, k: number, c = 1): void => void m.set(k, (m.get(k) ?? 0) + c);
  for (const place of [rec, ...list(rec.outposts).filter(isRec)]) {
    const bytes = typeof place.cells === "string" ? F.fromBase64(place.cells) : null;
    const kept = bytes ? unpackCells(bytes, Number.MAX_SAFE_INTEGER) : null;
    if (!Array.isArray(kept)) return null;
    for (const p of kept) {
      add(kinds, p.kind);
      for (const [k, c] of p.held ?? []) add(things, k, c);
      for (const k of [p.item, p.also, ...(p.under ?? [])]) if (k !== undefined && k !== F.NONE) add(things, k);
      if (p.out !== undefined && p.out !== F.NONE) add(things, p.out, 1 + (p.more ?? 0));
    }
  }
  const sorted = (m: Map<number, number>): [number, number][] => [...m].toSorted(([a], [b]) => a - b);
  return { kinds: sorted(kinds), things: sorted(things) };
}

/** A place's record without its smog. */
const smogless = (r: Rec): Rec => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "smog"));

/**
 * The text with what smog kept taken out by hand: no smog on any place, Clean ground and Cleaner ground gone from the
 * goals done, the line and what was given, the goals told of counted without them, and Roots' levels gone with the
 * `roots` launches they spent unspent again.
 */
function plainOf(raw: Rec, roots: number): Rec {
  const plain: Rec = { ...smogless(raw), done: list(raw.done).filter((id) => !isRetired(id)) };
  if (isRec(raw.depot)) plain.depot = Object.fromEntries(Object.entries(raw.depot).filter(([id]) => !retiredGood(id)));
  if (typeof raw.told === "number") plain.told = toldKept(raw.done, raw.told);
  if (Array.isArray(raw.outposts)) plain.outposts = raw.outposts.map((o) => (isRec(o) ? smogless(o) : o));
  if (Array.isArray(raw.line)) plain.line = raw.line.filter((id) => !isRetired(id));
  if (isRec(raw.got)) plain.got = Object.fromEntries(Object.entries(raw.got).filter(([id]) => !isRetired(id)));
  const l = raw.launches;
  if (!isRec(l) || !isRec(l.levels) || !(RETIRED_TRACK.id in l.levels)) return plain;
  const spent = isRec(l.spent) ? { ...l.spent } : {};
  const left = Number(spent[RETIRED_TRACK.fed] ?? 0) - roots;
  if (left > 0) spent[RETIRED_TRACK.fed] = left;
  else delete spent[RETIRED_TRACK.fed];
  const levels = Object.fromEntries(Object.entries(l.levels).filter(([k]) => k !== RETIRED_TRACK.id));
  return { ...plain, launches: { ...l, spent, levels } };
}

/** The levels of smog a place kept, by plot id, and whether each was at its first step or past, on that place's land. */
function slowed(kept: unknown, land: F.Land): { any: boolean; plots: number } {
  const levels = Object.entries(isRec(kept) ? kept : {});
  const plots = levels.filter(([id, v]) => {
    const tiles = land.plots.find((p) => p.id === id)?.tiles ?? 192;
    return Array.isArray(v) && typeof v[0] === "number" && v[0] >= Math.max(1, Math.floor((1000 * tiles) / 192));
  });
  return { any: levels.length > 0, plots: plots.length };
}

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/retired-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });
const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const bodies = (text: string): Map<string, string> =>
  new Map(
    F.landsNamed(text).flatMap((id) => {
      const body = bodyOf.get(id)?.body;
      return body === undefined ? [] : [[id, body]];
    }),
  );
const rows = db
  .query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works' ORDER BY player_id")
  .all();

const n = { yards: rows.length, unreadable: 0, unstable: 0, smoggy: 0, slowed: 0, plotsSlowed: 0, older: 0 };
const paid = { research: 0, coins: 0, roots: 0, launches: 0 };
const moved = new Map<string, number>();
const move = (what: string): void => void moved.set(what, (moved.get(what) ?? 0) + 1);
const heavy = F.LAUNCH_KINDS.indexOf(RETIRED_TRACK.fed);
for (const { state } of rows) {
  const raw: unknown = JSON.parse(state);
  const lands = landsOf(state, bodies(state));
  const y = isRec(raw) ? F.decode(state, lands) : null;
  if (!isRec(raw) || y === null) {
    n.unreadable++;
    continue;
  }
  const text = F.encode(y);
  const again = F.decode(text, lands);
  if (again === null || F.check(again) !== F.check(y) || F.encode(again) !== text) n.unstable++;
  const after: Rec = JSON.parse(text);
  // Smog as the text kept it, on each place's own land.
  const places = [raw, ...list(raw.outposts).filter(isRec)];
  const smog = places.map((p, k) => slowed(p.smog, k === 0 ? y.land : (y.outposts[k - 1]?.land ?? y.land)));
  if (smog.some((s) => s.any)) n.smoggy++;
  const plots = smog.reduce((s, p) => s + p.plots, 0);
  if (plots > 0) n.slowed++;
  n.plotsSlowed += plots;
  // What the research gone is owed: its folios at the depot's price at the yard's tier, rounded up; and what the next
  // pay-in pays for it, on a copy, into the ledger, its till kept as a reader reads it back.
  const owed = Math.ceil(
    retiredGoods(y.retired).reduce((s, [name, c]) => s + c * F.arrivalOf(F.itemNamed(name) ?? F.NONE, y.open.tier), 0) /
      F.MILLI,
  );
  if (owed > 0) [paid.research, paid.coins] = [paid.research + 1, paid.coins + owed];
  const copy = F.decode(text, lands);
  const back = copy ? payIn(copy).filter((c) => c.reason === REASON.back || c.reason === REASON.equipment) : [];
  const after2 = copy && F.decode(F.encode(copy), lands);
  if (back.reduce((s, c) => s + c.amount, 0) !== owed || !after2 || after2.till > F.TILL_MOST) move("the pay-in");
  const levels = isRec(raw.launches) && isRec(raw.launches.levels) ? raw.launches.levels : {};
  const roots = typeof levels[RETIRED_TRACK.id] === "number" ? F.levelsCost(Number(levels[RETIRED_TRACK.id])) : 0;
  if (roots > 0) [paid.roots, paid.launches] = [paid.roots + 1, paid.launches + roots];
  // Held to the same text without what smog kept, paid back: to the byte.
  const plain = F.decode(JSON.stringify(plainOf(raw, roots)), lands);
  y.retired = NO_RETIRED;
  if (plain === null || F.encode(plain) !== F.encode(y) || F.check(plain) !== F.check(y))
    move("the yard read without smog");
  // Held to the stored text: everything but what the change lets go or pays back.
  if (!same(pieces(raw), pieces(after))) n.older++;
  if (!same(tallied(raw.depot), tallied(after.depot))) move("depot");
  for (const k of ["bank", "sold", "paid", "handed"]) if (raw[k] !== after[k]) move(k);
  const kept = (v: unknown): unknown[] => list(v).filter((id) => !isRetired(id));
  if (!same(kept(raw.done), kept(after.done))) move("goals done");
  if (!same(kept(raw.line), list(after.line))) move("research line");
  const given = (r: Rec): unknown[] =>
    tallied(r.got)
      .filter(([id]) => !isRetired(id))
      .map(([id, v]) => [id, tallied(v)]);
  if (!same(given(raw), given(after))) move("given");
  const launched = (r: Rec, part: string): [string, unknown][] => tallied(isRec(r.launches) ? r.launches[part] : {});
  const spent = launched(raw, "spent")
    .map(([k, v]): [string, unknown] => [k, k === F.LAUNCH_KINDS[heavy] ? Number(v) - roots : v])
    .filter(([, v]) => v !== 0);
  if (!same(launched(raw, "ever"), launched(after, "ever"))) move("launches");
  if (!same(spent, launched(after, "spent"))) move("launches spent");
  const levelsKept = launched(raw, "levels").filter(([k]) => k !== RETIRED_TRACK.id);
  if (!same(levelsKept, launched(after, "levels"))) move("levels");
}

const fmt = (v: number): string => Math.round(v).toLocaleString("en-US");
console.log(`yards: ${n.yards}; unreadable: ${n.unreadable}; read, written and read again otherwise: ${n.unstable}`);
console.log(
  `kept smog on any plot: ${n.smoggy} yards; slowed when written: ${n.plotsSlowed} plots, in ${n.slowed} yards`,
);
console.log(
  `paid back: Clean ground and Cleaner ground, ${paid.research} yards, ${fmt(paid.coins)} Coins at the next pay-in; Roots, ${paid.roots} yards, ${fmt(paid.launches)} heavy rocket launches`,
);
console.log(
  `moved otherwise: ${moved.size === 0 ? "nothing" : [...moved].map(([what, c]) => `${what} in ${c} yards`).join(", ")}`,
);
console.log(`pieces or what they hold read otherwise than stored, alike without smog: ${n.older} yards`);
if (n.unreadable > 0 || n.unstable > 0 || moved.size > 0) process.exit(1);
