/**
 * The rate card's pictures for Discord (`apps/api/src/announce/rate-board.ts`), drawn off the page: three sheets in
 * the game's own panel (a dark board in a frame of wood, its title on shingles), and Leaf's mark for the message's
 * face. Leaf says the numbers and the names (`RatesPicture`); this draws them, and never decides one.
 *
 * A sheet is its numbers and little else. Each says one thing one way: what play pays in large numbers, quests and
 * milestones as tables, a row each with its numbers at the right. Words are one size and never bold, numbers are the
 * brightest things on it, and Leaf is always the same green.
 *
 * A sheet is 275 wide and no more than 175 tall. At twice its size it fits the 550 by 350 that Discord shows a lone
 * picture in on a desktop, so there each of its pixels is a square of four and none is smoothed.
 */
import { exact, whole } from "@sequoia-leaf/core";
import { leafPicture } from "@sequoia-leaf/kit/mark.ts";
import { BARK, GOLD, INK, SKY, STONE } from "@sequoia-leaf/kit/palette.ts";
import { outlined, paint, R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

/** One thing a quest asks for: `amount` of `what`, as in "3 of one raid". */
export interface Goal {
  readonly amount: number;
  readonly what: string;
}

/** One quest a slot may hold: any of its goals finishes it. */
export interface Choice {
  readonly goals: readonly Goal[];
  readonly leaf: number;
  readonly xp: number;
}

/**
 * What Leaf asks to be drawn: the sheet of what play pays (raids by gambits, and wars), the sheet of quests (each
 * slot's choices), the sheet of milestones (each tier, and what each ladder pays for it), or Leaf's mark.
 */
export type RatesPicture =
  | {
      readonly kind: "rates";
      readonly raids: readonly { readonly gambits: number; readonly leaf: number }[];
      readonly wars: { readonly open: number; readonly claim: number };
    }
  | {
      readonly kind: "quests";
      readonly slots: readonly { readonly name: string; readonly choices: readonly Choice[] }[];
    }
  | {
      readonly kind: "milestones";
      /** Each ladder under a short name, as "Raids", with what it pays for each tier, lowest first. */
      readonly ladders: readonly {
        readonly name: string;
        readonly tiers: readonly { readonly id: string; readonly name: string; readonly leaf: number }[];
      }[];
    }
  | { readonly kind: "mark" };

const W = 275;
/** A sheet's frame: a dark edge, three of wood, a dark edge. Its head: four rows of shingles and the eave under them. */
const FRAME = 5;
const HEAD = 16;
const EAVE = 2;
/**
 * Where a sheet's words start and end, how far under the eave, and how far over the frame's foot. The foot is left
 * bare for Discord's "ALT" badge, which it lays over a described picture's bottom left corner: 38 by 26 of the
 * picture's pixels on a desktop, 19 by 13 of a sheet's.
 */
const LEFT = FRAME + 8;
const RIGHT = W - LEFT;
const TOP = FRAME + HEAD + EAVE + 5;
const FOOT = FRAME + 13;
/** A line of words (the font's letters are 7 tall, and stand 1 under where they are written), a row of a sheet, a row of medals, and the room between a sheet's parts. */
const LINE = 8;
const ROW = 10;
const TIER = 13;
const PART = 4;
/** Between a table's name and its rows. */
const NAMED = 2;
/** From where one column of numbers ends to where the next does. */
const COLUMN = 50;
/** A large number is three times the size of the words, its digits 21 tall, or the largest size at which all fit. */
const BIG = 3;
/** Between a part's name and its large numbers, and above and below the rule between two parts. */
const AIR = 7;

/** The kit's panel, as `kit.css` names them: its board, every other row of a sheet, a rule, and the four inks. */
const PLUM = "#171025";
const BAND = "#221732";
const RULE = SKY[1];
const BRIGHT = "#fff6e2";
const DIM = "#cdc3dc";
const LEAFY = "#a8f07c";
const HEADED = "#ffe082";

/** Each tier's medal, in the tones of the mod's own (light, mid, shade). */
const TIERS: Readonly<Record<string, readonly [string, string, string]>> = {
  bronze: ["#d8955a", "#a8622f", "#6e3a19"],
  silver: ["#d3dbe4", "#9ba6b4", "#5f6875"],
  gold: ["#ffd35a", "#dca024", "#94600d"],
  platinum: ["#ddf2ec", "#a6c7c0", "#5f817c"],
  diamond: ["#a3f0f6", "#4ccbe0", "#21809f"],
  obsidian: ["#a37bdc", "#62399c", "#331c5a"],
  mythril: ["#93f2da", "#36c9a5", "#177a64"],
};
const NO_TIER = [STONE[3], STONE[2], STONE[0]] as const;

interface Words {
  readonly px?: number;
  readonly colour?: string;
  readonly align?: "left" | "center" | "right";
}
/** Words on a sheet: never bold (the font's bold W and m read as H and n), and with no shadow on the dark board. */
const say = (g: Ctx, text: string, x: number, y: number, o: Words = {}): number =>
  write(g, text, x, y, { colour: BRIGHT, ...o, shadow: false });

/** A number's width counts the space after its last digit: one ending at `x` is drawn that much further right. */
const ending = (g: Ctx, text: string, x: number, y: number, o: Words = {}): number =>
  say(g, text, x + (o.px ?? 1), y, { ...o, align: "right" });
/** As `ending`, for one centred on `x`. */
const centred = (g: Ctx, text: string, x: number, y: number, o: Words = {}): number =>
  say(g, text, x + Math.floor((o.px ?? 1) / 2), y, { ...o, align: "center" });

/** A round medal: a rim in its tier's tones round a dark disc, under a dark edge. */
function medal(tier: string): HTMLCanvasElement {
  const [light, mid, shade] = TIERS[tier] ?? NO_TIER;
  return outlined(
    paint(9, 9, (x, y) => {
      const d = Math.hypot(x - 4, y - 4);
      if (d > 4.4) return null;
      if (d < 2.3) return BARK[0];
      return x + y < 6 ? light : x + y > 10 ? shade : mid;
    }),
    INK,
  );
}

/**
 * A sheet `tall`: the kit's panel, a dark board in a frame of wood with a brass nail in each corner, and its title on
 * shingles along its top. Its words go on it after.
 */
function sheet(title: string, tall: number, seed: number): { c: HTMLCanvasElement; g: Ctx } {
  const { c, g } = makeCanvas(W, tall);
  R(g, 0, 0, W, tall, INK);
  R(g, 1, 1, W - 2, tall - 2, BARK[3]);
  R(g, 1, 1, W - 2, 1, BARK[4]);
  R(g, 1, tall - 2, W - 2, 1, BARK[1]);
  R(g, W - 2, 1, 1, tall - 2, BARK[1]);
  R(g, FRAME - 1, FRAME - 1, W - 2 * (FRAME - 1), tall - 2 * (FRAME - 1), INK);
  R(g, FRAME, FRAME, W - 2 * FRAME, tall - 2 * FRAME, PLUM);
  for (const x of [2, W - 4]) for (const y of [2, tall - 4]) R(g, x, y, 2, 2, GOLD[1]);

  shingles(g, FRAME, FRAME, W - 2 * FRAME, HEAD, () => 0, [SKY[0], SKY[1], SKY[2], SKY[3]], seed);
  R(g, FRAME, FRAME + HEAD, W - 2 * FRAME, EAVE, BARK[1]);
  R(g, FRAME, FRAME + HEAD, W - 2 * FRAME, 1, BARK[3]);
  const leaf = leafPicture();
  g.drawImage(leaf, LEFT - 2, FRAME + 1);
  write(g, title, LEFT - 2 + leaf.width + 4, FRAME + 4, { colour: BRIGHT });
  return { c, g };
}

/** A part's name at the left, and what its numbers count at the right. */
function part(g: Ctx, name: string, counted: string, y: number): void {
  say(g, name, LEFT, y, { colour: HEADED });
  ending(g, counted, RIGHT, y, { colour: DIM });
}

/** Large numbers side by side, each in the middle of its share of the sheet, with what it is for under it. */
function strip(g: Ctx, numbers: readonly (readonly [string, string])[], y: number): void {
  const share = (RIGHT - LEFT) / Math.max(1, numbers.length);
  const px = [BIG, 2].find((size) => numbers.every(([number]) => widthOf(g, number, size) <= share - 4)) ?? 1;
  numbers.forEach(([number, under], i) => {
    const mid = Math.round(LEFT + share * (i + 0.5));
    // A number stands its own size under where it is written, and a smaller one stands on the same line as a large.
    centred(g, number, mid, y + 7 * (BIG - px) - px, { px, colour: LEAFY });
    centred(g, under, mid, y + 7 * BIG + 4, { colour: DIM });
  });
}
/** How tall a strip is: its numbers, and the words under them. */
const STRIP = 7 * BIG + 4 + LINE;

const gambitsText = (n: number): string => (n === 1 ? "1 gambit" : `${n} gambits`);

function ratesSheet(p: Extract<RatesPicture, { kind: "rates" }>): HTMLCanvasElement {
  const tall = TOP + 2 * (LINE + AIR + STRIP) + 2 * AIR + 1 + FOOT;
  const { c, g } = sheet("Leaf rates", tall, 7);
  let y = TOP;
  part(g, "Raids", "Leaf a raid", y);
  y += LINE + AIR;
  strip(
    g,
    p.raids.map((raid) => [whole(raid.leaf), gambitsText(raid.gambits)] as const),
    y,
  );
  y += STRIP + AIR;
  R(g, LEFT, y, RIGHT - LEFT, 1, RULE);
  y += 1 + AIR;
  part(g, "Wars", "Leaf a war point", y);
  y += LINE + AIR;
  strip(
    g,
    [
      [exact(p.wars.open), "FFA wars and snipes"],
      [exact(p.wars.claim), "our own claim"],
    ],
    y,
  );
  return c;
}

/** The rows of a sheet from `y`: a band behind every other one, from the frame's one side to its other. */
function bands(g: Ctx, y: number, rows: number, pitch: number): void {
  for (let k = 0; k < rows; k += 2) R(g, FRAME, y + k * pitch, W - 2 * FRAME, pitch, BAND);
}

/** Where each of a sheet's `many` columns of numbers ends, the last at the sheet's right. */
const endOf = (i: number, many: number): number => RIGHT - (many - 1 - i) * COLUMN;

const goalsText = (choice: Choice): string =>
  choice.goals.map((goal) => `${whole(goal.amount)} ${goal.what}`).join(" or ");

function questsSheet(p: Extract<RatesPicture, { kind: "quests" }>): HTMLCanvasElement {
  const rows = p.slots.reduce((total, slot) => total + slot.choices.length, 0);
  const tall = TOP + p.slots.length * (LINE + NAMED) + rows * ROW + Math.max(0, p.slots.length - 1) * PART + FOOT;
  const { c, g } = sheet("Quests", tall, 11);
  let y = TOP;
  p.slots.forEach((slot, i) => {
    say(g, slot.name, LEFT, y, { colour: HEADED });
    if (i === 0) {
      ending(g, "Leaf", endOf(0, 2), y, { colour: DIM });
      ending(g, "XP", endOf(1, 2), y, { colour: DIM });
    }
    y += LINE + NAMED;
    bands(g, y, slot.choices.length, ROW);
    for (const choice of slot.choices) {
      say(g, goalsText(choice), LEFT, y, { colour: DIM });
      ending(g, whole(choice.leaf), endOf(0, 2), y, { colour: LEAFY });
      ending(g, whole(choice.xp), endOf(1, 2), y);
      y += ROW;
    }
    y += PART;
  });
  return c;
}

function milestonesSheet(p: Extract<RatesPicture, { kind: "milestones" }>): HTMLCanvasElement {
  const tiers = p.ladders[0]?.tiers ?? [];
  const tall = TOP + LINE + NAMED + tiers.length * TIER + FOOT;
  const { c, g } = sheet("Milestones", tall, 5);
  const many = p.ladders.length;
  let y = TOP;
  say(g, "Leaf at each tier", LEFT, y, { colour: HEADED });
  p.ladders.forEach((ladder, i) => ending(g, ladder.name, endOf(i, many), y, { colour: DIM }));
  y += LINE + NAMED;
  bands(g, y, tiers.length, TIER);
  for (const tier of tiers) {
    g.drawImage(medal(tier.id), LEFT, y + 1);
    say(g, tier.name, LEFT + 16, y + 2, { colour: DIM });
    p.ladders.forEach((ladder, i) => {
      const leaf = ladder.tiers.find((held) => held.id === tier.id)?.leaf;
      if (leaf !== undefined) ending(g, whole(leaf), endOf(i, many), y + 2, { colour: LEAFY });
    });
    y += TIER;
  }
  return c;
}

/** Leaf's mark on the dusk, for a round face: the leaf that stands beside every amount of Leaf. */
function mark(): HTMLCanvasElement {
  const { c, g } = makeCanvas(72, 72);
  R(g, 0, 0, 72, 72, SKY[1]);
  const leaf = leafPicture();
  g.drawImage(leaf, 8, 8, leaf.width * 4, leaf.height * 4);
  return c;
}

const KINDS: ReadonlySet<string> = new Set(["rates", "quests", "milestones", "mark"]);
export const isRates = (p: { readonly kind: string }): p is RatesPicture => KINDS.has(p.kind);

/** A picture as Leaf asks for it, at its own size: the caller scales it up by whole pixels. */
export function drawRates(p: RatesPicture): HTMLCanvasElement {
  if (p.kind === "rates") return ratesSheet(p);
  if (p.kind === "quests") return questsSheet(p);
  if (p.kind === "milestones") return milestonesSheet(p);
  return mark();
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isText = (v: unknown): v is string => typeof v === "string" && v.length <= 40;
const isAmount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
/** A list of at most `most`, each read by `read`: null if it is no list, too long, or one of them is not read. */
function all<T>(v: unknown, most: number, read: (x: Record<string, unknown>) => T | null): T[] | null {
  if (!Array.isArray(v) || v.length > most) return null;
  const out = v.flatMap((x: unknown) => {
    const one = isRecord(x) ? read(x) : null;
    return one === null ? [] : [one];
  });
  return out.length === v.length ? out : null;
}

const goalOf = (v: Record<string, unknown>): Goal | null =>
  isAmount(v.amount) && isText(v.what) ? { amount: v.amount, what: v.what } : null;
function choiceOf(v: Record<string, unknown>): Choice | null {
  const goals = all(v.goals, 4, goalOf);
  return goals && isAmount(v.leaf) && isAmount(v.xp) ? { goals, leaf: v.leaf, xp: v.xp } : null;
}

/** A picture as Leaf writes it (`apps/api/src/announce/rate-board.ts`), or null. */
export function readRates(v: unknown): RatesPicture | null {
  if (!isRecord(v)) return null;
  if (v.kind === "mark") return { kind: "mark" };
  if (v.kind === "rates") {
    const raids = all(v.raids, 6, (x) =>
      isAmount(x.gambits) && isAmount(x.leaf) ? { gambits: x.gambits, leaf: x.leaf } : null,
    );
    const wars = v.wars;
    if (raids === null || !isRecord(wars) || !isAmount(wars.open) || !isAmount(wars.claim)) return null;
    return { kind: "rates", raids, wars: { open: wars.open, claim: wars.claim } };
  }
  if (v.kind === "quests") {
    const slots = all(v.slots, 4, (x) => {
      const choices = all(x.choices, 4, choiceOf);
      return choices && isText(x.name) ? { name: x.name, choices } : null;
    });
    return slots === null ? null : { kind: "quests", slots };
  }
  if (v.kind === "milestones") {
    const ladders = all(v.ladders, 2, (x) => {
      const tiers = all(x.tiers, 7, (t) =>
        isText(t.id) && isText(t.name) && isAmount(t.leaf) ? { id: t.id, name: t.name, leaf: t.leaf } : null,
      );
      return tiers && isText(x.name) ? { name: x.name, tiers } : null;
    });
    return ladders === null ? null : { kind: "milestones", ladders };
  }
  return null;
}
