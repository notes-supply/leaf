/**
 * A blueprint as kept: its pieces packed into bytes (`packPrint`), as a yard keeps each of its
 * blueprints (`codec.ts`) and as a blueprint's code carries one (`code.ts`), and read back as plain
 * numbers before the rules vouch for them.
 */
import { fromBase64, Reader, toBase64, Writer } from "./bytes.ts";
import { packWays, type Piece, piecesOf, positionsOf } from "./pieces.ts";
import { NONE } from "./tables.ts";
import type { Print, PrintBox } from "./yard.ts";

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * A blueprint as kept: each piece in its order, as its kind (with 128 for a clock, which follows its
 * parts), x and y (a byte each, or `wide`, two each, the low byte first), then its way with a bit for
 * each part that follows (4 span, 8 tint, 16 a splitter's ways, 32 a shut crate, 64 recipe, 128 a
 * grade above 1), then those, a byte each; then for a clock its numerator and denominator, varints
 * (`clocks.ts`: only in a yard of version 27). Every kind is below 128.
 */
export function packPrint(b: Uint16Array, wide = false, clocks?: Uint32Array): Uint8Array {
  const o = new Writer();
  const at = (v: number): void => {
    o.byte(v & 255);
    if (wide) o.byte(v >> 8);
  };
  for (const p of piecesOf(b, clocks)) {
    o.byte(p.kind | (p.clock ? CLOCKED : 0));
    at(p.x);
    at(p.y);
    const parts = partsOf(p);
    o.byte(p.dir | (p.open === false ? 32 : 0) | parts.reduce((f, [bit, v]) => (v === undefined ? f : f | bit), 0));
    for (const [, v] of parts) if (v !== undefined) o.byte(v);
    if (p.clock) {
      o.varint(p.clock.n);
      o.varint(p.clock.d);
    }
  }
  return o.bytes();
}

/** In a piece's kind byte: a clock follows its parts. */
const CLOCKED = 128;

/** The parts of a piece that follow its way, a byte each, in their order and each with its bit: a part it has not, undefined. */
function partsOf(p: Piece): readonly (readonly [number, number | undefined])[] {
  const ways = packWays(p.shut ?? 0, (p.first ?? -1) + 1, p.ins ?? 0);
  return [
    [4, p.span > 0 ? p.span : undefined],
    [8, (p.tint ?? 0) > 0 ? p.tint : undefined],
    [16, ways > 0 ? ways : undefined],
    [64, p.recipe],
    [128, (p.grade ?? 1) > 1 ? p.grade : undefined],
  ];
}

/** A blueprint's pieces as kept, before they are vouched for: every part a plain number. */
export type KeptPrint = readonly {
  readonly kind: number;
  readonly x: number;
  readonly y: number;
  readonly dir: number;
  readonly span: number;
  readonly recipe: number;
  readonly open: boolean;
  readonly tint: number;
  readonly ways: number;
  /** Its clock, unchecked, where it is kept (`clocks.ts`). */
  readonly clock?: { readonly n: number; readonly d: number };
  /** Its grade, where it is kept: above the first. */
  readonly grade?: number;
}[];

/** A blueprint as kept: its pieces before they are vouched for, whether it is a plan of the whole yard, and of which outpost. */
export interface KeptBlueprint {
  readonly pieces: KeptPrint | null;
  readonly whole: boolean;
  readonly site?: number;
  /** Its boxes, each by its tile, with its design's number and mark, as kept: before they are vouched for. */
  readonly boxes?: readonly PrintBox[];
  /** A saved floor is checked against its shell when the blueprint is read. */
  readonly interiors?: unknown;
}

/** A kept blueprint's pieces read back from their bytes (`wide`: x and y two bytes each), or null for bytes that are not pieces. */
export function unpackPrint(
  bytes: Uint8Array | null,
  wide = false,
  onRecipe?: (id: number, flags: number, offset: number) => void,
): KeptPrint | null {
  if (!bytes) return null;
  const r = new Reader(bytes);
  const at = (): number => (wide ? r.byte() | (r.byte() << 8) : r.byte());
  const out: KeptPrint[number][] = [];
  while (!r.done) {
    const k = r.byte();
    const x = at();
    const y = at();
    const flags = r.position;
    const f = r.byte();
    const span = f & 4 ? r.byte() : 0;
    const tint = f & 8 ? r.byte() : 0;
    const ways = f & 16 ? r.byte() : 0;
    const recipe = f & 64 ? r.byte() : NONE;
    if (f & 64) onRecipe?.(recipe, flags, r.position - 1);
    const grade = f & 128 ? r.byte() : undefined;
    const clock = k & CLOCKED ? { n: r.varint(), d: r.varint() } : undefined;
    const kind = k & ~CLOCKED;
    if (r.over) return null;
    out.push({
      kind,
      x,
      y,
      dir: f & 3,
      span,
      recipe,
      open: (f & 32) === 0,
      tint,
      ways,
      ...(grade === undefined ? {} : { grade }),
      ...(clock === undefined ? {} : { clock }),
    });
  }
  return out;
}

/** Whether a plan of the whole yard needs the second byte for each coordinate. */
function widePast(pieces: Uint16Array): boolean {
  for (const p of positionsOf(pieces)) if (p.x > 255 || p.y > 255) return true;
  return false;
}

// A blueprint is replaced whole when it changes and its pieces are never written in place, so its
// kept text is made once, keyed by its pieces, and every later save reuses it.
const KEPT = new WeakMap<Uint16Array, string>();
const PLANS = new WeakMap<Uint16Array, { readonly whole: string; readonly wide?: true }>();

/**
 * A blueprint as a yard keeps it: its pieces in base64; a plan of the whole yard as `{ whole }`, and
 * where a piece of it stands past the 256th column or row, `{ whole, wide: true }` with every x and y
 * in two bytes; a plan of an outpost with its `site`. A plan any Leaf before could keep is kept as it kept it.
 */
export function keptPrint(b: Print): string | Readonly<Record<string, unknown>> {
  const boxes = b.boxes && b.boxes.length > 0 ? { boxes: b.boxes.map((o) => [o.x, o.y, o.design, o.mark]) } : null;
  if (!b.whole) {
    const text = KEPT.get(b.pieces) ?? toBase64(packPrint(b.pieces, false, b.clocks));
    KEPT.set(b.pieces, text);
    // A blueprint with a box keeps each box's design beside its pieces (`designs.ts`).
    return boxes ? { print: text, ...boxes } : text;
  }
  let plan = PLANS.get(b.pieces);
  if (plan === undefined) {
    const wide = widePast(b.pieces);
    plan = { whole: toBase64(packPrint(b.pieces, wide, b.clocks)), ...(wide ? { wide: true as const } : {}) };
    PLANS.set(b.pieces, plan);
  }
  const sited = b.site === undefined ? plan : { ...plan, site: b.site };
  return boxes ? { ...sited, ...boxes } : sited;
}
/** A blueprint as kept read back (`keptPrint`): a plan of the whole yard is `{ whole }` or `{ whole, wide }`, any other its text alone. */
export function keptBlueprint(v: unknown): KeptBlueprint {
  const all = isRec(v) && typeof v.whole === "string";
  const text = all ? v.whole : isRec(v) && typeof v.print === "string" ? v.print : v;
  const boxes = isRec(v) ? boxesOf(v.boxes) : [];
  const wide = all && v.wide === true;
  // A plan of an outpost's names its site (`OUTPOSTS`).
  const site =
    all && typeof v.site === "number" && Number.isInteger(v.site) && Math.abs(v.site) <= 0xffffffff
      ? v.site
      : undefined;
  return {
    pieces: typeof text === "string" ? unpackPrint(fromBase64(text), wide) : null,
    whole: all,
    ...(isRec(v) && v.interiors !== undefined ? { interiors: v.interiors } : {}),
    ...(site === undefined ? {} : { site }),
    ...(boxes.length > 0 ? { boxes } : {}),
  };
}

/** A blueprint's boxes as kept, each that is one: its tile, its design's number and its mark, whole numbers. */
function boxesOf(v: unknown): PrintBox[] {
  const whole = (n: unknown, most: number): n is number =>
    typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= most;
  return (Array.isArray(v) ? v : []).flatMap((b): PrintBox[] =>
    Array.isArray(b) && whole(b[0], 0xffff) && whole(b[1], 0xffff) && whole(b[2], 1e9) && whole(b[3], 0xffffffff)
      ? [{ x: b[0], y: b[1], design: b[2], mark: b[3] }]
      : [],
  );
}
