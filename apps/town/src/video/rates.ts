/**
 * The rate card's pictures for Discord (`apps/api/src/announce/rate-board.ts`), drawn off the page: the town's notice
 * board at dusk, close up, with what Leaf pays on the papers pinned to it, and Leaf's mark for the message's face.
 * Leaf says the numbers and the names (`RatesPicture`); this draws them, and never decides one.
 *
 * A board is 275 by 175. At twice its size it is the 550 by 350 that Discord shows a lone picture in on a desktop, so
 * there each of its pixels is a square of four and none is smoothed.
 */
import { exact, whole } from "@sequoia-leaf/core";
import { leafPicture } from "@sequoia-leaf/kit/mark.ts";
import { BARK, CREAM, GREEN, INK, PAPER, SKY, STONE } from "@sequoia-leaf/kit/palette.ts";
import { outlined, paint, R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";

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
 * What Leaf asks to be drawn: the board of what play pays (raids by gambits, wars, and the two ladders of milestones
 * by tier), the board of quests (each slot's choices, what levels take and pay, and what a swap costs), or Leaf's mark.
 */
export type RatesPicture =
  | {
      readonly kind: "rates";
      readonly raids: readonly { readonly gambits: number; readonly leaf: number }[];
      readonly wars: { readonly open: number; readonly claim: number };
      readonly ladders: readonly {
        readonly name: string;
        readonly tiers: readonly { readonly id: string; readonly leaf: number }[];
      }[];
    }
  | {
      readonly kind: "quests";
      readonly slots: readonly { readonly name: string; readonly choices: readonly Choice[] }[];
      readonly levels: {
        readonly xp: number;
        readonly xpMore: number;
        readonly leaf: number;
        readonly leafMore: number;
      };
      readonly swaps: { readonly free: number; readonly leaf: number } | null;
    }
  | { readonly kind: "mark" };

const W = 275;
const H = 175;
/** Where the papers go: the board's face, 3 inside its frame, and 3 between one paper and the next. */
const LEFT = 7;
const TOP = 19;
const WIDE = 261;
const DEEP = 145;
const GAP = 3;
/** Inside a paper's edge, the column a paper's name stands in, and from one line of words to the next. */
const PAD = 3;
const NAME = 38;
const LINE = 9;

/** On paper: a number, the words beside it, an amount of Leaf, and a paper's name, in the roof's colour. */
const DARK = INK;
const SAID = BARK[1];
const LEAFY = GREEN[1];
const NAMED = SKY[2];
/** A pin's shaded side: the town's own red, a tone down (`sprites.ts`). */
const PIN_SHADE = "#b0483a";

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
  readonly bold?: boolean;
  readonly colour?: string;
  readonly align?: "left" | "center" | "right";
}
const say = (g: Ctx, text: string, x: number, y: number, o: Words = {}): number =>
  write(g, text, x, y, { colour: DARK, ...o, shadow: false });

/** Words and numbers in a line from `x`, each in its own colour and weight; how wide the line came out. */
function line(g: Ctx, parts: readonly (readonly [string, Words?])[], x: number, y: number): number {
  let at = x;
  for (const [text, o = {}] of parts) at += say(g, text, at, y, { colour: SAID, ...o });
  return at - x;
}

/** A round medal: a rim in its tier's tones round a dark disc, under a dark edge. */
function medal(tier: string): HTMLCanvasElement {
  const [light, mid, shade] = TIERS[tier] ?? NO_TIER;
  return outlined(
    paint(11, 11, (x, y) => {
      const d = Math.hypot(x - 5, y - 5);
      if (d > 5.4) return null;
      if (d < 3.3) return BARK[0];
      return x + y < 8 ? light : x + y > 12 ? shade : mid;
    }),
    INK,
  );
}

/** The largest of `sizes` at which `wide(px)` is no more than `room`, or the smallest of them. */
const fitting = (sizes: readonly number[], room: number, wide: (px: number) => number): number =>
  sizes.find((px) => wide(px) <= room) ?? sizes.at(-1) ?? 1;

const sum = (widths: readonly number[]): number => widths.reduce((total, w) => total + w, 0);

/**
 * A paper's name, in capitals: the font's bold W and m read as H and n, so a name is told from the words under it by
 * its case and colour, not its weight.
 */
const named = (g: Ctx, name: string, x: number, y: number): number =>
  say(g, name.toUpperCase(), x, y, { colour: NAMED });

/** A paper pinned to the board, a corner of it folded, its name at its top left when it has one. */
function paper(g: Ctx, x: number, y: number, w: number, h: number, name = ""): void {
  R(g, x + 1, y + 1, w, h, BARK[1]);
  R(g, x, y, w, h, PAPER[2]);
  R(g, x, y, w, 1, CREAM);
  R(g, x + w - 1, y, 1, h, PAPER[1]);
  R(g, x, y + h - 1, w, 1, PAPER[0]);
  for (let k = 0; k < 4; k++) {
    R(g, x + w - 1 - k, y + h - 4 + k, k + 2, 1, k === 3 ? BARK[1] : BARK[3]);
    R(g, x + w - 2 - k, y + h - 4 + k, 1, 1, PAPER[0]);
  }
  const pin = x + Math.floor(w / 2) - 1;
  R(g, pin, y - 1, 3, 3, PIN_SHADE);
  R(g, pin, y - 1, 2, 2, SKY[5]);
  if (name !== "") named(g, name, x + PAD + 2, y + PAD);
}

/** A tuft of grass: each blade's place in it, and how tall. */
const TUFTS: readonly (readonly (readonly [number, number])[])[] = [
  [
    [0, 2],
    [2, 3],
    [3, 1],
  ],
  [
    [0, 3],
    [2, 2],
  ],
  [
    [0, 1],
    [1, 3],
    [3, 2],
  ],
  [[0, 2]],
];

/**
 * The board, close up: its roof against the dusk, its sign, its face from edge to edge, and the grass at its feet.
 * Papers go on its face after.
 */
function board(title: string, seed: number): { c: HTMLCanvasElement; g: Ctx } {
  const { c, g } = makeCanvas(W, H);
  R(g, 0, 0, W, H, SKY[2]);

  // The board is drawn in a picture of its own, which its dark edge then goes round: all in it is one up and to the
  // left of where it lands. Its face ends `GAP` under the last paper.
  const made = makeCanvas(W - 2, H - 2);
  const b = made.g;
  const wide = made.c.width;
  const foot = TOP + DEEP + GAP - 1;
  R(b, 0, 12, wide, H, BARK[1]);
  R(b, 0, 12, wide, 1, BARK[2]);
  R(b, 3, 15, wide - 6, foot - 15, BARK[3]);
  for (let y = 15 + 24; y < foot - 8; y += 24) {
    R(b, 3, y, wide - 6, 1, BARK[2]);
    // A plank's grain: a few short marks, placed by the seed, the same every time.
    for (let k = 0; k < 6; k++) R(b, 8 + Math.floor(hash(k, y, seed) * (wide - 24)), y - 9, 5, 1, BARK[2]);
  }
  shingles(b, 0, 0, wide, 12, (r) => Math.round((12 - r) * 0.5), [SKY[0], SKY[1], SKY[2], SKY[3]], seed);

  const leaf = leafPicture();
  const sign = leaf.width + 3 + widthOf(b, title, 1) + 11;
  const sx = Math.floor((wide - sign) / 2);
  R(b, sx, 0, sign, 15, BARK[1]);
  R(b, sx + 1, 1, sign - 2, 13, BARK[3]);
  R(b, sx + 1, 1, sign - 2, 1, BARK[4]);
  b.drawImage(leaf, sx + 5, 1);
  write(b, title, sx + 5 + leaf.width + 3, 3, { colour: CREAM });

  g.drawImage(outlined(made.c, INK), 0, 0);
  // Grass at the board's foot: tufts in front of its frame, no two the same way apart.
  R(g, 0, H - 3, W, 3, GREEN[1]);
  R(g, 0, H - 3, W, 1, GREEN[2]);
  for (let x = 3 + Math.floor(hash(0, 3, seed) * 9); x < W - 4; x += 9 + Math.floor(hash(x, 2, seed) * 19)) {
    const tuft = TUFTS[Math.floor(hash(x, 1, seed) * TUFTS.length)] ?? [];
    for (const [dx, tall] of tuft) R(g, x + dx, H - 3 - tall, 1, tall + 1, tall > 2 ? GREEN[3] : GREEN[2]);
  }
  return { c, g };
}

const gambitsText = (n: number): string => (n === 1 ? "gambit" : "gambits");

function ratesBoard(p: Extract<RatesPicture, { kind: "rates" }>): HTMLCanvasElement {
  const { c, g } = board("Leaf rates", 7);
  const inner = LEFT + NAME;
  const room = WIDE - NAME - PAD;
  let y = TOP;

  paper(g, LEFT, y, WIDE, 46, "Raids");
  g.drawImage(leafPicture(), LEFT + PAD + 2, y + 16);
  // Each column as wide as its number or the words under it, the room left over shared between them.
  const said = p.raids.map((raid) => ` ${gambitsText(raid.gambits)}`);
  const under = p.raids.map((raid, i) => widthOf(g, String(raid.gambits), 1, true) + widthOf(g, said[i] ?? "", 1));
  const colsAt = (px: number) =>
    p.raids.map((raid, i) => Math.max(widthOf(g, whole(raid.leaf), px) - px, under[i] ?? 0));
  const big = fitting([3, 2, 1], room - 4 * p.raids.length, (px) => sum(colsAt(px)));
  const cols = colsAt(big);
  const spare = (room - sum(cols)) / Math.max(1, cols.length);
  let at = inner + spare / 2;
  p.raids.forEach((raid, i) => {
    const mid = Math.round(at + (cols[i] ?? 0) / 2);
    // A number's width counts the space after its last digit: it is centred without it.
    say(g, whole(raid.leaf), mid + Math.floor(big / 2), y + 28 - 8 * big, { px: big, colour: LEAFY, align: "center" });
    line(
      g,
      [[String(raid.gambits), { bold: true, colour: DARK }], [said[i] ?? ""]],
      mid - Math.floor((under[i] ?? 0) / 2),
      y + 31,
    );
    at += (cols[i] ?? 0) + spare;
  });
  y += 46 + GAP;

  paper(g, LEFT, y, WIDE, 31, "Wars");
  const wars = [
    [exact(p.wars.open), "FFA wars, snipes"],
    [exact(p.wars.claim), "our own claim"],
  ] as const;
  const warsAt = (px: number) => sum(wars.map(([rate, where]) => widthOf(g, rate, px) + 3 + widthOf(g, where, 1))) + 14;
  const size = fitting([2, 1], room, warsAt);
  let x = inner;
  for (const [rate, where] of wars) {
    const wide = say(g, rate, x, y + 23 - 8 * size, { px: size, colour: LEAFY, bold: size === 1 });
    say(g, "per war point", x + wide + 3, y + 6, { colour: SAID });
    say(g, where, x + wide + 3, y + 15, { colour: SAID });
    x += wide + 3 + widthOf(g, where, 1) + 14;
  }
  y += 31 + GAP;

  // The medals in a row, the first ladder's Leaf above each and the second's below, each ladder named at its side.
  paper(g, LEFT, y, WIDE, 62);
  const [above, below] = p.ladders;
  const tiers = above?.tiers ?? [];
  const leafOf = (ladder: typeof above, tier: string): string => {
    const leaf = ladder?.tiers.find((held) => held.id === tier)?.leaf;
    return leaf === undefined ? "" : whole(leaf);
  };
  const widths = tiers.map((tier) =>
    Math.max(13, widthOf(g, leafOf(above, tier.id), 1), widthOf(g, leafOf(below, tier.id), 1)),
  );
  const between = tiers.length < 2 ? 0 : (WIDE - 2 * (PAD + 2) - sum(widths)) / (tiers.length - 1);
  let from = LEFT + PAD + 2;
  tiers.forEach((tier, i) => {
    const mid = Math.round(from + (widths[i] ?? 0) / 2);
    say(g, leafOf(above, tier.id), mid, y + 14, { align: "center" });
    g.drawImage(medal(tier.id), mid - 6, y + 25);
    say(g, leafOf(below, tier.id), mid, y + 40, { align: "center" });
    from += (widths[i] ?? 0) + between;
  });
  if (above) named(g, above.name, LEFT + PAD + 2, y + PAD);
  if (below) named(g, below.name, LEFT + PAD + 2, y + 50);
  return c;
}

/** `text` in lines no wider than `room`, broken at spaces. */
function wrapped(g: Ctx, text: string, room: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && widthOf(g, `${last} ${word}`, 1) <= room) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** A quest's goals, each on its own lines, the second and later after "or". */
const goalLines = (g: Ctx, choice: Choice, room: number): string[] =>
  choice.goals.flatMap((goal, i) => wrapped(g, `${i === 0 ? "" : "or "}${whole(goal.amount)} ${goal.what}`, room));

function questsBoard(p: Extract<RatesPicture, { kind: "quests" }>): HTMLCanvasElement {
  const { c, g } = board("Quests", 11);
  const many = Math.max(1, p.slots.length);
  const wide = Math.floor((WIDE - (many - 1) * GAP) / many);
  const tall = 109;
  const top = TOP;
  p.slots.forEach((slot, i) => {
    const x = LEFT + i * (wide + GAP);
    const room = wide - 2 * (PAD + 2);
    paper(g, x, top, wide, tall, slot.name);
    const first = slot.choices[0];
    // A slot whose choices all pay the same says what it pays once, large, above them.
    const same = first !== undefined && slot.choices.every((ch) => ch.leaf === first.leaf && ch.xp === first.xp);
    let y = top + PAD + 11;
    if (same) {
      const xp = widthOf(g, whole(first.xp), 1, true) + widthOf(g, " XP", 1);
      // A number's width counts the space after it, which the paper's edge has room for.
      const px = fitting([2, 1], room + PAD - 3 - xp, (size) => widthOf(g, whole(first.leaf), size, size === 1));
      const leaf = say(g, whole(first.leaf), x + PAD + 2, y, { px, colour: LEAFY, bold: px === 1 });
      line(g, [[whole(first.xp), { bold: true, colour: DARK }], [" XP"]], x + PAD + 2 + leaf + 3, y + 8 * px - 8);
      y += 8 * px + 3;
    }
    slot.choices.forEach((choice, k) => {
      if (k > 0 || same) {
        R(g, x + PAD + 2, y, room, 1, PAPER[0]);
        y += 3;
      }
      for (const words of goalLines(g, choice, room)) {
        say(g, words, x + PAD + 2, y);
        y += LINE;
      }
      if (!same) {
        line(
          g,
          [
            [whole(choice.leaf), { bold: true, colour: LEAFY }],
            [" + "],
            [whole(choice.xp), { bold: true, colour: DARK }],
            [" XP"],
          ],
          x + PAD + 2,
          y,
        );
        y += LINE;
      }
      y += 2;
    });
  });

  const y = top + tall + GAP;
  const swaps = p.swaps === null ? 0 : 96;
  const levels = WIDE - (swaps === 0 ? 0 : swaps + GAP);
  paper(g, LEFT, y, levels, 33, "Levels");
  line(
    g,
    [
      ["Level 2: "],
      [whole(p.levels.xp), { bold: true, colour: DARK }],
      [" XP, pays "],
      [whole(p.levels.leaf), { bold: true, colour: LEAFY }],
    ],
    LEFT + PAD + 2,
    y + PAD + 10,
  );
  line(
    g,
    [
      ["Each after: "],
      [`+${whole(p.levels.xpMore)}`, { bold: true, colour: DARK }],
      [" XP, "],
      [`+${whole(p.levels.leafMore)}`, { bold: true, colour: LEAFY }],
    ],
    LEFT + PAD + 2,
    y + PAD + 10 + LINE,
  );
  if (p.swaps !== null) {
    const x = LEFT + levels + GAP;
    paper(g, x, y, swaps, 33, "Quest swaps");
    line(g, [[String(p.swaps.free), { bold: true, colour: DARK }], [" free a day,"]], x + PAD + 2, y + PAD + 10);
    line(
      g,
      [["then "], [whole(p.swaps.leaf), { bold: true, colour: LEAFY }], [" a swap"]],
      x + PAD + 2,
      y + PAD + 10 + LINE,
    );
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

const KINDS: ReadonlySet<string> = new Set(["rates", "quests", "mark"]);
export const isRates = (p: { readonly kind: string }): p is RatesPicture => KINDS.has(p.kind);

/** A picture as Leaf asks for it, at its own size: the caller scales it up by whole pixels. */
export function drawRates(p: RatesPicture): HTMLCanvasElement {
  if (p.kind === "rates") return ratesBoard(p);
  if (p.kind === "quests") return questsBoard(p);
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
    const ladders = all(v.ladders, 2, (x) => {
      const tiers = all(x.tiers, 7, (t) => (isText(t.id) && isAmount(t.leaf) ? { id: t.id, leaf: t.leaf } : null));
      return tiers && isText(x.name) ? { name: x.name, tiers } : null;
    });
    const wars = v.wars;
    if (raids === null || ladders === null || !isRecord(wars) || !isAmount(wars.open) || !isAmount(wars.claim))
      return null;
    return { kind: "rates", raids, wars: { open: wars.open, claim: wars.claim }, ladders };
  }
  if (v.kind === "quests") {
    const slots = all(v.slots, 4, (x) => {
      const choices = all(x.choices, 4, choiceOf);
      return choices && isText(x.name) ? { name: x.name, choices } : null;
    });
    const { levels, swaps } = v;
    if (slots === null || !isRecord(levels)) return null;
    const { xp, xpMore, leaf, leafMore } = levels;
    if (!isAmount(xp) || !isAmount(xpMore) || !isAmount(leaf) || !isAmount(leafMore)) return null;
    if (swaps === null) return { kind: "quests", slots, levels: { xp, xpMore, leaf, leafMore }, swaps: null };
    if (!isRecord(swaps) || !isAmount(swaps.free) || !isAmount(swaps.leaf)) return null;
    return {
      kind: "quests",
      slots,
      levels: { xp, xpMore, leaf, leafMore },
      swaps: { free: swaps.free, leaf: swaps.leaf },
    };
  }
  return null;
}
