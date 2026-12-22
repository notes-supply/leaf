/**
 * A blueprint as a code a player copies and pastes elsewhere (`blueprintCode`): a short prefix that
 * says the code's version, then in base64 with no padding a check of the blueprint's pieces (24 bits),
 * how many bytes of pieces follow (16 bits), and the pieces packed as a kept yard packs them
 * (`packPrint`). The same blueprint always gives the same code. A code cut short is never one of fewer
 * pieces, since fewer bytes follow than it says; a mistyped one fails its check. A plan of the whole
 * yard has none: it goes back where it was taken, in its own yard.
 *
 * The base64 is the plain one (`+` and `/`), not the URL one: Discord reads `__` as underlining and
 * leaves the underscores out of text copied off the message.
 *
 * A code pasted is read by the rules, on the page and on Leaf (`codePieces`): it is a blueprint only if
 * it is the code of one Save could have kept, every part of every piece as Save keeps it (its kind,
 * way, grade, span, colour, recipe and a splitter's ways or a sorter's side), from the corner of its
 * box, one piece a tile; so that it reads as exactly the text it was written as. Kept in a place
 * (`pasteBlueprint`), it is held to the place's limits as Save is (how many pieces, how big), but not
 * to what the yard has unlocked: a piece the yard may not build is refused when the blueprint is set
 * down, as any other.
 *
 * A blueprint keeping a box (`designs.ts`) has a code of its own version (`BOXED_PREFIX`): after its pieces,
 * how many boxes (varint), then each box's tile across and down and its design's number (varints) and mark
 * (32 bits), under the same check. The code says which design each box does, not the design: set down by a
 * player who keeps none of that mark, it is refused naming the design's number (`printPieces`).
 *
 * A floor or a clock needs `PLAN_PREFIX`. The length and check cover the complete blueprint record
 * that Save keeps, including any boxes. An older reader refuses the prefix before reading a piece.
 */
import { isDir } from "./build.ts";
import { fromBase64, Reader, toBase64, Writer } from "./bytes.ts";
import { ownerPrint, readOwnerPrint } from "./codec.ts";
import { floorSize } from "./floors.ts";
import { blueprintPieces, boxOf, cellsOf, keptOf, packPieces, type Piece, printOf, unpackWays } from "./pieces.ts";
import { type KeptPrint, packPrint, unpackPrint } from "./prints.ts";
import { retiredItem } from "./retired.ts";
import { BOX, BOX_MOST, FIXED, isKind, locked, type Open, SPAN_MOST, SPANS } from "./tables.ts";
import type { Print, PrintBox, Yard } from "./yard.ts";

/** What every code begins with: which version of the code it is; and a code of a blueprint keeping a box. */
export const CODE_PREFIX = "wb1.";
export const BOXED_PREFIX = "wb2.";
const PLAN_PREFIX = "wb3.";
/**
 * The bytes a code's boxes take beyond what the tiles under them could: how many there are. A box's own
 * bytes (its piece, at most 13 with a clock, and its tile, number and mark, at most 13 more) are fewer than its nine
 * tiles' at the most a piece takes (`PIECE_MOST`), which the longest code already allows each tile.
 */
const BOXES_MOST = 3;

/** The most bytes a piece takes in a code: its kind, where, its way and what follows, and five of those. */
const PIECE_MOST = 9;
/** The bytes before a code's pieces: their check (3), then how many bytes of them follow (2). */
const HEAD = 5;

/** One paste command fits the largest outside blueprint. Floors must fit the same limit. */
export const CODE_MOST =
  CODE_PREFIX.length + Math.ceil((HEAD + BOX_MOST.w * BOX_MOST.h * PIECE_MOST + BOXES_MOST) / 3) * 4;

/** Whether a command's code is text no longer than any code can be: the rules read it as they do it. */
export const isCode = (v: unknown): v is string => typeof v === "string" && v.length <= CODE_MOST;

/** A code as pasted, with the spaces and line breaks it often comes with left out: the text the rules read, and the page sends. */
export const cleanCode = (code: string): string => code.replace(/\s+/g, "");

/** Why a code is refused when it is not one. */
const NOT_A_CODE = "That is not a blueprint code";

/** 24 bits of a blueprint's packed pieces, written before them. */
function checkOf(packed: Uint8Array): number {
  let h = 0x811c9dc5;
  for (const b of packed) h = Math.imul(h ^ b, 0x01000193);
  return (h >>> 0) & 0xffffff;
}

/**
 * The code of a blueprint's pieces packed as a kept yard packs them (`packPrint`): the prefix, their check and
 * length, then them; and for a blueprint keeping a box, its boxes after them, under the boxes' prefix.
 */
export function packedCode(packed: Uint8Array, boxes?: readonly PrintBox[]): string {
  const tail = boxes && boxes.length > 0 ? packBoxes(boxes) : new Uint8Array();
  const body = new Uint8Array(packed.length + tail.length);
  body.set(packed);
  body.set(tail, packed.length);
  return checkedCode(tail.length > 0 ? BOXED_PREFIX : CODE_PREFIX, body, packed.length);
}

function checkedCode(prefix: string, body: Uint8Array, length: number): string {
  const check = checkOf(body);
  const all = new Uint8Array(HEAD + body.length);
  all.set([check >> 16, (check >> 8) & 255, check & 255, length >> 8, length & 255]);
  all.set(body, HEAD);
  return `${prefix}${toBase64(all).replace(/=+$/, "")}`;
}

/** A blueprint's boxes as a code carries them: how many, then each one's tile, design's number and mark. */
function packBoxes(boxes: readonly PrintBox[]): Uint8Array {
  const o = new Writer();
  o.varint(boxes.length);
  for (const b of boxes) {
    o.varint(b.x);
    o.varint(b.y);
    o.varint(b.design);
    for (const shift of [24, 16, 8, 0]) o.byte((b.mark >>> shift) & 255);
  }
  return o.bytes();
}

/** A code's boxes read back from their bytes, or null for bytes that are not boxes. */
function unpackBoxes(bytes: Uint8Array): PrintBox[] | null {
  const r = new Reader(bytes);
  const out: PrintBox[] = [];
  for (let n = r.varint(), k = 0; k < n && !r.over; k++) {
    const [x, y, design] = [r.varint(), r.varint(), r.varint()];
    const mark = ((r.byte() << 24) | (r.byte() << 16) | (r.byte() << 8) | r.byte()) >>> 0;
    out.push({ x, y, design, mark });
  }
  return r.over || !r.done ? null : out;
}

/** The code of a blueprint's pieces, `PIECE_PARTS` a piece as a blueprint keeps them, and its boxes. */
const codeOf = (pieces: Uint16Array, boxes?: readonly PrintBox[]): string => packedCode(packPrint(pieces), boxes);

/** A code carries the whole layout or is not offered. Names stay with their owner. */
export function blueprintCode(print: Print): string | null {
  if (print.whole) return null;
  if (!print.interiors && !print.clocks) {
    const code = codeOf(print.pieces, print.boxes);
    return isCode(code) ? code : null;
  }
  // Only ASCII keys, numbers, booleans and base64 occur in a kept blueprint.
  const text = JSON.stringify(ownerPrint(print));
  if (PLAN_PREFIX.length + Math.ceil(((HEAD + text.length) * 4) / 3) > CODE_MOST) return null;
  const body = Uint8Array.from(text, (c) => c.charCodeAt(0));
  return checkedCode(PLAN_PREFIX, body, body.length);
}

/** The packed pieces a code carries after its prefix, and its boxes, if as many bytes of pieces follow as it says and its check is theirs. */
function packedOf(text: string): { packed: Uint8Array; boxes: PrintBox[] | null } | null {
  const boxed = text.startsWith(BOXED_PREFIX);
  const body = text.slice(CODE_PREFIX.length);
  const bytes = fromBase64(body.padEnd(Math.ceil(body.length / 4) * 4, "="));
  if (!bytes || bytes.length <= HEAD) return null;
  const all = bytes.subarray(HEAD);
  const length = ((bytes[3] ?? 0) << 8) + (bytes[4] ?? 0);
  if (boxed ? length >= all.length : length !== all.length) return null;
  if (((bytes[0] ?? 0) << 16) + ((bytes[1] ?? 0) << 8) + (bytes[2] ?? 0) !== checkOf(all)) return null;
  const boxes = boxed ? unpackBoxes(all.subarray(length)) : null;
  return boxed && boxes === null ? null : { packed: all.subarray(0, length), boxes };
}

/** A piece from a plain or boxed code, with just the settings Save keeps for its kind. */
function pieceOf(p: KeptPrint[number]): Piece | null {
  const { kind: k, dir: d, span } = p;
  if (!isKind(k) || FIXED[k] === 1 || !isDir(d)) return null;
  const kept = keptOf(
    { recipe: p.recipe, open: p.open ? undefined : false, tint: p.tint, ...unpackWays(p.ways), grade: p.grade },
    k,
  );
  return { kind: k, x: p.x, y: p.y, dir: d, span, ...kept };
}

/** Every tile of a piece must fit, including a tunnel's far mouth. Each floor has its own tiles. */
function apart(pieces: readonly Piece[], floor?: { w: number; h: number }): boolean {
  const taken = new Set<number>();
  for (const p of pieces) {
    if ((SPANS[p.kind] === 1) !== p.span > 0 || p.span > SPAN_MOST) return false;
    if (p.interior) {
      const size = floorSize(p.kind, p.interior.walls);
      if (!size || !apart(p.interior.pieces, size)) return false;
    }
    for (const [x, z] of cellsOf(p)) {
      if (floor && (x < 1 || z < 1 || x > floor.w || z > floor.h)) return false;
      const t = x + z * 1024;
      if (taken.has(t)) return false;
      taken.add(t);
    }
  }
  return true;
}

/**
 * The pieces of the blueprint a code is, or nothing if it is not one Save could have kept. Spaces and
 * line breaks in it are let be: a code is often pasted with some.
 */
export const codePieces = (code: string): Piece[] | null => codePrint(code)?.pieces ?? null;

function withoutRetiredRecipes(bytes: Uint8Array): Uint8Array {
  const remove = new Set<number>();
  unpackPrint(bytes, false, (id, flags, offset) => {
    if (!retiredItem(id)) return;
    bytes[flags] = (bytes[flags] ?? 0) & ~64;
    remove.add(offset);
  });
  return remove.size ? bytes.filter((_, n) => !remove.has(n)) : bytes;
}

function oldPlan(text: string, packed: Uint8Array, print: Print): boolean {
  if (print.whole || (!print.clocks && !print.interiors) || checkedCode(PLAN_PREFIX, packed, packed.length) !== text)
    return false;
  const raw = String.fromCharCode(...packed);
  const plan: unknown = JSON.parse(raw);
  if (JSON.stringify(plan) !== raw) return false;
  const migrated = JSON.stringify(plan, (key, value: unknown) => {
    if (typeof value !== "string" || (key !== "" && key !== "print" && key !== "pieces")) return value;
    const bytes = fromBase64(value);
    return bytes && toBase64(bytes) === value ? toBase64(withoutRetiredRecipes(bytes)) : value;
  });
  return migrated === JSON.stringify(ownerPrint(print));
}

/** The pieces and boxes of the blueprint a code is (`codePieces`), each box on a tile a box of its pieces stands on. */
export function codePrint(code: string): { readonly pieces: Piece[]; readonly boxes?: PrintBox[] } | null {
  if (!isCode(code)) return null;
  const text = cleanCode(code);
  const plan = text.startsWith(PLAN_PREFIX);
  if (!plan && !text.startsWith(CODE_PREFIX) && !text.startsWith(BOXED_PREFIX)) return null;
  const read = packedOf(text);
  if (!read) return null;
  let pieces: Piece[];
  let boxes = read.boxes;
  if (plan) {
    const print = readOwnerPrint(String.fromCharCode(...read.packed));
    if (!print || (blueprintCode(print) !== text && !oldPlan(text, read.packed, print))) return null;
    pieces = blueprintPieces(print);
    boxes = print.boxes ? [...print.boxes] : null;
  } else {
    const kept = unpackPrint(read.packed);
    if (!kept || kept.length === 0) return null;
    pieces = kept.map(pieceOf).filter((p) => p !== null);
    if (pieces.length < kept.length) return null;
    const canonical = codeOf(packPieces(pieces), boxes ?? undefined);
    if (
      canonical !== text &&
      (packedCode(read.packed, boxes ?? undefined) !== text ||
        packedCode(withoutRetiredRecipes(read.packed), boxes ?? undefined) !== canonical)
    )
      return null;
  }
  if (boxes?.some((b) => !pieces.some((p) => p.kind === BOX && p.x === b.x && p.y === b.y))) return null;
  const box = boxOf(pieces);
  if (box.x !== 0 || box.y !== 0 || !apart(pieces)) return null;
  return boxes ? { pieces, boxes } : { pieces };
}

/** Why some pieces cannot be kept in a place, as Save is held: how many they are and how big. */
function fits(open: Open, slot: number, pieces: readonly Piece[]): string | null {
  const { w, h } = boxOf(pieces);
  return locked(open, { blueprint: slot, pieces: pieces.length, w, h });
}

/** Why a code pasted could not be kept in any of a yard's places (each holds what the others do), or nothing if it could. */
export function codeRefusal(open: Open, code: string): string | null {
  const pieces = codePieces(code);
  return pieces ? fits(open, 0, pieces) : NOT_A_CODE;
}

/** Keeps the blueprint a code is in a place, over what was kept there. Says why it cannot be done, or nothing when it is. */
export function pasteBlueprint(y: Yard, slot: number, code: string): string | null {
  const print = codePrint(code);
  const why = print ? fits(y.open, slot, print.pieces) : NOT_A_CODE;
  if (why === null && print)
    y.blueprints[slot] = {
      ...printOf(print.pieces, false),
      ...(print.boxes ? { boxes: print.boxes } : {}),
    };
  return why;
}
