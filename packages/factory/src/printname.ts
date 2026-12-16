/**
 * What a blueprint is called. Its owner may name it as it is saved, and name it again at any time
 * (`namePrint`); until then, and whenever the name it is given cleans to nothing or to that, it is
 * called by its place (`defaultName`: "Blueprint 3", in `content/printnames.ts`). Two may have the
 * same name. A blueprint pasted from a code is called by its place: a code carries pieces alone.
 *
 * A name is plain text, cleaned by the rules on Leaf and on the page alike (`cleanName`), so the name
 * Leaf keeps is the one the page shows. The command's notes say it as kept (`{ kind: "named" }`), and
 * the page puts Leaf's on its copy (`hearNames`), but never on a place a command it sent later
 * changed again: that command's own word holds there, so a place always ends up called what Leaf
 * last kept for it.
 *
 * Names are kept beside the blueprints (`names`, by place) only while one of them has a name of its
 * own, and such a yard is kept as version 19 (`BLUEPRINT_NAMES` in `codec.ts`): every other yard is
 * kept byte for byte as before. They are not mixed into the check: a visitor is given every
 * blueprint by its place's name, the yard and every command Leaf tells it alike (`unnamed`), since
 * what one player writes is not for another to read.
 */
import type { Act } from "./commands.ts";
import { PRINT_NAMES } from "./content/printnames.ts";
import type { News, Print, Yard } from "./yard.ts";

/** Whitespace of every kind, each run of which is one space: tabs, line breaks and the blank braille cell among them. */
const SPACES = new Set([
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x2800, 0x3000,
]);
const isSpace = (c: number): boolean => SPACES.has(c) || (c >= 0x2000 && c <= 0x200a);

/**
 * What is dropped wherever it stands, by its code points: control characters, invisible ones (the
 * soft hyphen, the joiners and spaces of no width but the one that joins emoji, fillers that look
 * like nothing), bidirectional marks, embeddings, overrides and isolates, tags that make no flag,
 * private use, and what is no character at all (a broken surrogate, a non-character). A list, not
 * a class of Unicode's, so that every engine drops the same.
 */
const DROPPED: readonly (readonly [number, number])[] = [
  [0x0000, 0x001f],
  [0x007f, 0x009f],
  [0x00ad, 0x00ad],
  [0x034f, 0x034f],
  [0x061c, 0x061c],
  [0x115f, 0x1160],
  [0x17b4, 0x17b5],
  [0x180b, 0x180f],
  [0x200b, 0x200c],
  [0x200e, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x206f],
  [0x3164, 0x3164],
  [0xd800, 0xdfff],
  [0xe000, 0xf8ff],
  [0xfdd0, 0xfdef],
  [0xfeff, 0xfeff],
  [0xffa0, 0xffa0],
  [0xfff0, 0xfffc],
  [0x1bca0, 0x1bca3],
  [0x1d173, 0x1d17a],
  [0xe0000, 0xe001f],
  [0xe0080, 0xe00ff],
  [0xe01f0, 0xe0fff],
  [0xf0000, 0x10ffff],
];
const dropped = (c: number): boolean => (c & 0xfffe) === 0xfffe || DROPPED.some(([from, to]) => c >= from && c <= to);

const MARK = /^\p{M}$/u;
const PICTURE = /^\p{Extended_Pictographic}$/u;
/** The zero width joiner: kept only between two emoji, as one (a family, a rainbow flag). */
const ZWJ = 0x200d;
const JOINER = String.fromCodePoint(ZWJ);
/** The black flag, the one emoji tags make a flag of (England's, Scotland's, Wales's). */
const BLACK_FLAG = 0x1f3f4;
const isTag = (c: number): boolean => c >= 0xe0020 && c <= 0xe007f;
const isTone = (c: number): boolean => c >= 0x1f3fb && c <= 0x1f3ff;
const isFlagHalf = (c: number): boolean => c >= 0x1f1e6 && c <= 0x1f1ff;

/** A code point's part in a Hangul syllable: a first consonant (`L`), a vowel (`V`), a last consonant (`T`), a whole syllable with no last consonant (`LV`) or with one (`LVT`); none, "". */
type Hangul = "" | "L" | "V" | "T" | "LV" | "LVT";
/** The Hangul letters, by Unicode's fixed ranges: the same in every engine. */
const HANGUL_LETTERS: readonly (readonly [number, number, Hangul])[] = [
  [0x1100, 0x115f, "L"],
  [0xa960, 0xa97c, "L"],
  [0x1160, 0x11a7, "V"],
  [0xd7b0, 0xd7c6, "V"],
  [0x11a8, 0x11ff, "T"],
  [0xd7cb, 0xd7fb, "T"],
];
const hangulOf = (c: number): Hangul =>
  c >= 0xac00 && c <= 0xd7a3
    ? (c - 0xac00) % 28 === 0
      ? "LV"
      : "LVT"
    : (HANGUL_LETTERS.find(([from, to]) => c >= from && c <= to)?.[2] ?? "");
/** What may follow each part of a Hangul syllable in the same syllable: one written in its letters, as text not yet composed has it. */
const HANGUL_NEXT: Readonly<Record<Hangul, readonly Hangul[]>> = {
  "": [],
  L: ["L", "V", "LV", "LVT"],
  V: ["V", "T"],
  LV: ["V", "T"],
  T: ["T"],
  LVT: ["T"],
};

/** One character as it is gathered: its text, its first code point, how many code points it has, whether an emoji ends it, its marks and halves of a flag, a joiner waiting for an emoji, and the Hangul part it ends with. */
interface Gathering {
  text: string;
  base: number;
  size: number;
  picture: boolean;
  marks: number;
  halves: number;
  joiner: boolean;
  hangul: Hangul;
}

/** What becomes of a code point: it begins a character, goes on the one being gathered, or is dropped. */
type Fate = "begins" | "joins" | "dropped";

/** Whether a code point only ever goes on something: a mark, a joiner, a tag. */
const sitsOn = (ch: string, c: number): boolean => MARK.test(ch) || c === ZWJ || isTag(c);

/** What becomes of a code point, given the character being gathered (`at`), and what that does to it. */
function fateOf(at: Gathering, ch: string, c: number, clean: boolean): Fate {
  const onto = at.base >= 0 && at.base !== 0x20;
  if (c === 0x20 || !onto) return clean && sitsOn(ch, c) ? "dropped" : "begins";
  // A character holds so many code points at most: past them, what would go on it is dropped, or begins another.
  if (at.size >= PRINT_NAMES.parts) return clean && (sitsOn(ch, c) || isTone(c)) ? "dropped" : "begins";
  return c === ZWJ ? held(at, ch, clean) : joined(at, ch, clean) ? "joins" : goesOn(at, ch, c, clean);
}

/** A joiner: where it is cleaned, held until the emoji it joins, and dropped if none comes; else it goes on at once. */
function held(at: Gathering, ch: string, clean: boolean): Fate {
  at.joiner = at.picture;
  if (!clean) [at.text, at.size] = [at.text + ch, at.size + 1];
  return "dropped";
}

/** Whether an emoji goes on after the joiner waiting for it, the joiner first where it is cleaned (two code points more); the joiner waits no longer either way. */
function joined(at: Gathering, ch: string, clean: boolean): boolean {
  const joins = at.joiner && PICTURE.test(ch) && at.size + (clean ? 2 : 1) <= PRINT_NAMES.parts;
  at.joiner = false;
  if (joins && clean) [at.text, at.size] = [at.text + JOINER, at.size + 1];
  return joins;
}

/** What becomes of a code point that is not a joiner, after something it may go on. */
function goesOn(at: Gathering, ch: string, c: number, clean: boolean): Fate {
  if (HANGUL_NEXT[at.hangul].includes(hangulOf(c))) return "joins";
  if (MARK.test(ch)) return !clean || ++at.marks <= PRINT_NAMES.marks ? "joins" : "dropped";
  if (isTone(c)) return "joins";
  if (isTag(c)) return !clean || at.base === BLACK_FLAG ? "joins" : "dropped";
  return isFlagHalf(c) && at.halves === 1 && at.text.length === 2 ? "joins" : "begins";
}

/**
 * Some text as the characters a player sees: a letter or symbol with the marks on it; an emoji with
 * its skin tone, its variation and each emoji a joiner joins to it; both halves of a flag; a black
 * flag with its tags; the Hangul letters of one syllable, as text pasted before it is composed has
 * them (and an old syllable with no composed form always). Not `Intl.Segmenter`: Leaf and the page
 * must cut alike, and engines segment by the Unicode their own build knows. A space is a character of its own. `clean`: a mark, joiner or tag with nothing
 * to sit on is dropped, as is a joiner that joins no emoji, a tag on anything but the black flag and
 * each mark past `PRINT_NAMES.marks` on one character; without, each is counted as it comes.
 */
export function characters(text: string, clean = false): string[] {
  const out: string[] = [];
  let at: Gathering = { text: "", base: -1, size: 0, picture: false, marks: 0, halves: 0, joiner: false, hangul: "" };
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    const fate = fateOf(at, ch, c, clean);
    if (fate === "joins") {
      [at.text, at.size, at.hangul] = [at.text + ch, at.size + 1, hangulOf(c)];
      if (isFlagHalf(c)) at.halves = 2;
    } else if (fate === "begins") {
      if (at.text !== "") out.push(at.text);
      const halves = isFlagHalf(c) ? 1 : 0;
      at = {
        text: ch,
        base: c,
        size: 1,
        picture: PICTURE.test(ch),
        marks: 0,
        halves,
        joiner: false,
        hangul: hangulOf(c),
      };
    }
  }
  if (at.text !== "") out.push(at.text);
  return out;
}

/**
 * A name as the rules keep it: what is dropped dropped and every kind of space a space, in Unicode's
 * composed form (NFC); each run of spaces one, none at either end; and cut to `PRINT_NAMES.most`
 * characters, whole (`characters`), so that no emoji, flag or letter with its accents is ever cut in
 * two. Letters, digits, punctuation and emoji of any language stay. Empty, it is no name.
 */
export function cleanName(text: string): string {
  let kept = "";
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if (isSpace(c)) kept += " ";
    else if (!dropped(c)) kept += ch;
  }
  const out: string[] = [];
  for (const ch of characters(kept.normalize("NFC"), true)) {
    if (ch === " " && (out.length === 0 || out.at(-1) === " ")) continue;
    if (out.length === PRINT_NAMES.most) break;
    out.push(ch);
  }
  if (out.at(-1) === " ") out.pop();
  // Dropping a mark may let two others compose.
  return out.join("").normalize("NFC");
}

/** How many characters some text is, as a player counts them (`characters`): for a field, as it is typed. */
export const nameLength = (text: string): number => characters(text).length;

/** Some text cut to as many characters as a name may have, whole: for a field, as it is typed. */
export const cutName = (text: string): string => characters(text).slice(0, PRINT_NAMES.most).join("");

/** What the blueprint in a place is called until it is named: its place's number, counted from 1. */
export const defaultName = (slot: number): string => `${PRINT_NAMES.word} ${slot + 1}`;

/** What the blueprint in a place is called: its own name, or its place's. */
export const printName = (y: Yard, slot: number): string => y.blueprints[slot]?.name ?? defaultName(slot);

/** A blueprint with a name, cleaned: one that cleans to nothing or to its place's name has none of its own. */
function withName(print: Print, slot: number, name: string): Print {
  const clean = cleanName(name);
  // Only its name changes: a plan of an outpost's whole yard stays that outpost's (`site`).
  const { name: _, ...rest } = print;
  return clean === "" || clean === defaultName(slot) ? rest : { ...rest, name: clean };
}

/** Names the blueprint in a place, as `cleanName` keeps it, and the yard's news says what it is called now. Nothing for an empty place. */
export function nameOnto(y: Yard, slot: number, name: string): void {
  const print = y.blueprints[slot];
  if (!print) return;
  y.blueprints[slot] = withName(print, slot, name);
  y.news.push({ kind: "named", slot, name: printName(y, slot) });
}

/** Names the blueprint in a place (`namePrint`): why it cannot be, or nothing when it is. Only its name changes. */
export function namePrint(y: Yard, slot: number, name: string): string | null {
  if (!y.blueprints[slot]) return "There is no blueprint there";
  nameOnto(y, slot, name);
  return null;
}

/**
 * Puts on the page's copy the name Leaf's notes say a blueprint was given, so that the page shows
 * the name Leaf keeps; nothing for any other news, or a place with no blueprint.
 */
export function heardName(y: Yard, n: News): void {
  if (n.kind !== "named") return;
  const print = y.blueprints[n.slot];
  if (print) y.blueprints[n.slot] = withName(print, n.slot, n.name);
}

/** The commands that change what a place for a blueprint keeps, or what it is called. */
const KEEPING = new Set<unknown>(["saveBlueprint", "saveYard", "pasteBlueprint", "deleteBlueprint", "namePrint"]);

/** The place a command changes what is kept in, or what it is called, as the wire has it; -1 for a command that changes none. */
export const placeChanged = (c: { readonly do: unknown; readonly slot?: unknown }): number =>
  KEEPING.has(c.do) && typeof c.slot === "number" ? c.slot : -1;

/** A command the page sent, as the wire has it, and Leaf's answer to it: what it did, or why not. */
interface Answered {
  readonly command: { readonly do: unknown; readonly slot?: unknown; readonly [field: string]: unknown };
  readonly answer: { readonly notes: readonly News[] } | { readonly refused: string };
}

/**
 * Puts on the page's copy the names Leaf's answers say it kept (`heardName`), in the order the
 * commands were sent, but not on a place a later command changed again: one answered after it, or
 * one sent and not answered yet (`later`). That command's own answer holds there: its name, or for
 * a blueprint kept, pasted or thrown away with no name, what the copy did, which is what Leaf did.
 * So a place ends up called what Leaf last kept for it, as the check cannot say: names are not in
 * it. A command Leaf turned down has the page take Leaf's yard (`yard.ts`).
 */
export function hearNames(y: Yard, answered: readonly Answered[], later: readonly Answered["command"][]): void {
  answered.forEach(({ answer }, k) => {
    if (!("notes" in answer)) return;
    const after = [...answered.slice(k + 1).map((a) => a.command), ...later];
    for (const n of answer.notes)
      if (n.kind === "named" && !after.some((c) => placeChanged(c) === n.slot)) heardName(y, n);
  });
}

/** The names a yard keeps beside its blueprints, by place: none unless one has a name of its own. */
export function keptNames(y: Yard): { names?: (string | null)[] } {
  const last = y.blueprints.findLastIndex((b) => b?.name !== undefined);
  return last < 0 ? {} : { names: y.blueprints.slice(0, last + 1).map((b) => b?.name ?? null) };
}

/** Puts back the names kept beside a yard's blueprints, each cleaned, on a blueprint that is there; anything else kept is let go. */
export function namesOnto(y: Yard, kept: unknown): void {
  if (!Array.isArray(kept)) return;
  for (let slot = 0; slot < Math.min(kept.length, y.blueprints.length); slot++) {
    const [name, print] = [kept[slot], y.blueprints[slot]];
    if (typeof name === "string" && print) y.blueprints[slot] = withName(print, slot, name);
  }
}

/**
 * A command as a visitor is told it (`FACTORY.echo`): with no name its owner gave a blueprint, so
 * that the visitor's copy calls it by its place.
 */
export function unnamed(a: Act): Act {
  if (a.do === "namePrint" || a.do === "saveFactory") return { ...a, name: "" };
  if (a.do !== "saveBlueprint" && a.do !== "saveYard") return a;
  const { name: _, ...rest } = a;
  return rest;
}
