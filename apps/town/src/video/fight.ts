/**
 * A match's clip for Discord (`apps/api/src/discord/critters.ts`): the page's own stage and fight (`critters/stage.ts`,
 * `critters/fightplay.ts`) run off the page on a clock of the clip's own, one frame each time the encoder asks for
 * one, its sounds written into the clip's sound track as the Grove's are, then the result held. Leaf says what was
 * fought and whose each side is (`FightAsk`); this decides nothing.
 */
import type { Stood } from "@sequoia-leaf/critters/shapes.ts";
import { CREAM, INK } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { Scope } from "@sequoia-leaf/kit/scope.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Voice } from "@sequoia-leaf/kit/voice.ts";
import type { FightResult } from "@sequoia-leaf/raid/fight/types.ts";

import { watchMatch } from "../critters/fightplay.ts";
import { matchScene } from "../critters/formation.ts";
import type { Fought } from "../critters/replay.ts";
import { fightSounds } from "../critters/sound.ts";
import { count, inTurn, makeStage, type Screen } from "../critters/stage.ts";
import type { Sprites } from "../sprites.ts";
import { pixelsOf } from "./canvas.ts";
import { OUTCOME } from "./critters.ts";
import { H, W } from "./plan.ts";
import { makeSynth, RATE } from "./synth.ts";

/** A match as Leaf asks for its clip: what was fought, and whose each side is, the asking player's first. */
export interface FightAsk {
  readonly match: Fought;
  readonly names: readonly [string, string];
}

/**
 * At every clip's size (`W` by `H`, which the encoder doubles) the stage takes the zoom of 4 that still shows the
 * fight's least (150 by 84 of the art), so the clip shows 160 by 90 of it, each pixel 8 of the clip's. Its words are
 * as large as a desktop page draws them. As on the page, the land runs on past the part the fight stands in, by
 * `ASIDE` at each side, so the words over the outermost critters are not cut off.
 */
const WORD = 2;
const ASIDE = 20;
/** The names and the result: drawn about 17 px tall where Discord shows the clip 360 px wide, as on a phone. */
const BIG = 3;
const SMALL = 2;
const EDGE = 8;
/** How long the result is held once the fight is over, in seconds. */
const HOLD = 1.5;
/**
 * When the clip starts, in seconds of the stage's clock: once the stage has faded in from dark (0.16 s). Its first
 * picture, which Discord shows before the clip is played, is both parties at their places with their bars and whose
 * each side is. It stands so for `STILL` and then the fight's own pause (0.35 s) before the first critter steps out,
 * so that it is no blur when played.
 */
const LIT = 0.2;
const STILL = 0.15;
/** The longest a fight runs in a clip, in seconds: the page ends a match after 22 s of its clock (`MATCH_MOST`). */
const MOST = 22;
/** The quiet before the sound (one AAC packet, the encoder's priming, which `join` drops) and after it. */
const LEAD = 1024;

const FLIPPED: Readonly<Record<FightResult, FightResult>> = { win: "loss", loss: "win", draw: "draw" };
/** What a frame sets going runs on to where it waits for the clock before the next, as it does between a page's. */
const settled = (): Promise<void> => new Promise<void>((done) => setImmediate(done));

export interface Film {
  /** The next frame's pixels, RGBA, `W` by `H`; null once the result has been held. */
  next(): Promise<Uint8Array | null>;
  /** The clip's sound, once its last frame is drawn: quiet for `LEAD` samples, then as long as its pictures. */
  sound(): Float32Array;
}

/** How wide a plate is around words `px` large: the words and twice their size at each side. */
const plated = (g: Ctx, text: string, px: number, bold: boolean): number => widthOf(g, text, px, bold) + 4 * px;

/** A name at the largest size whose plate fits `most` pixels across, cut short with "…" if even the smaller does not. */
function fitted(g: Ctx, name: string, most: number): { readonly text: string; readonly px: number } {
  for (const px of [BIG, SMALL]) if (plated(g, name, px, true) <= most) return { text: name, px };
  let text = name;
  while (text.length > 1 && plated(g, `${text}…`, SMALL, true) > most) text = text.slice(0, -1);
  return { text: `${text}…`, px: SMALL };
}

interface Plate {
  readonly px: number;
  readonly bold: boolean;
  readonly colour: string;
  readonly words: string;
}

/** Words on a plate of `colour` from `x` (its left edge, or its right one), `top` down. */
function plate(g: Ctx, text: string, x: number, top: number, right: boolean, o: Plate): void {
  const w = plated(g, text, o.px, o.bold);
  R(g, right ? x - w : x, top, w, o.px * 12, o.colour);
  write(g, text, right ? x - 2 * o.px : x + 2 * o.px, top + o.px, {
    px: o.px,
    align: right ? "right" : "left",
    bold: o.bold,
    colour: o.words,
    edge: false,
    shadow: false,
  });
}

/** The dark band across the top that the names are on: no star of the sky sits beside one and reads as part of it. */
const BAND = EDGE + BIG * 12;

/**
 * Each side's name on the band over its own ground, and once the fight is over, how it came out for that side beside
 * it, on the band too. Each keeps to its own half, with room kept for how it came out from the start.
 */
function drawNames(g: Ctx, names: FightAsk["names"], result: FightResult | null): void {
  g.setTransform(1, 0, 0, 1, 0, 0);
  R(g, 0, 0, W, BAND, INK);
  const tag = Math.max(...Object.values(OUTCOME).map((o) => plated(g, o.said, BIG, false))) + EDGE;
  names.forEach((name, side) => {
    const right = side === 1;
    const x = right ? W - EDGE : EDGE;
    const { text, px } = fitted(g, name, W / 2 - 2 * EDGE - tag);
    plate(g, text, x, BAND - px * 12, right, { px, bold: true, colour: INK, words: CREAM });
    if (result === null) return;
    const outcome = OUTCOME[side === 0 ? result : FLIPPED[result]];
    const beside = plated(g, text, px, true) + EDGE;
    plate(g, outcome.said, right ? x - beside : x + beside, BAND - BIG * 12, right, {
      px: BIG,
      bold: false,
      colour: outcome.colour,
      words: INK,
    });
  });
}

/** A match's clip at `fps`, drawn a frame at a time as it is asked for. */
export async function filmFight(sprites: Sprites, ask: FightAsk, fps: number): Promise<Film> {
  const life = new Scope();
  const { c: canvas } = makeCanvas(W, H);
  const clock = { frame: (_dt: number): void => {} };
  const screen: Screen = {
    measure: () => ({ w: W, h: H, dpr: 1 }),
    word: () => WORD,
    clock(frame) {
      clock.frame = frame;
      return { wake() {}, stop() {} };
    },
    pause: () => Promise.resolve(),
    presses: false,
  };
  const stage = makeStage(
    life,
    canvas,
    sprites,
    { free: () => ({ x: ASIDE, y: 0, w: W - 2 * ASIDE, h: H }), pressed() {} },
    screen,
  );
  const { rig } = stage;
  // Each sound starts at the moment of the stage's clock it is made at, which is the moment of the clip it shows in.
  const synth = makeSynth(MOST + HOLD + 2);
  const lit = { at: 0 };
  const voice: Voice = {
    tone(freq, dur, o) {
      synth.at(rig.now() - lit.at);
      synth.tone(freq, dur, o);
    },
    noise(dur, freq, o) {
      synth.at(rig.now() - lit.at);
      synth.noise(dur, freq, o);
    },
  };
  const sounds = fightSounds(voice, () => true);
  const { result } = ask.match;

  await stage.resize();
  const played = watchMatch(rig, ask.match, { sounds, walksOn: false });
  await stage.show(matchScene(ask.match, played.stand));
  rig.draws((g) => drawNames(g, ask.names, null));
  await inTurn(count(1 + Math.ceil(LIT * fps)), async (_, i) => {
    clock.frame(i === 0 ? 0 : 1 / fps);
    await settled();
  });
  lit.at = rig.now();
  // The fight begins with the clip, once the stage is lit.
  const over = { at: Number.POSITIVE_INFINITY };
  void (async () => {
    await rig.after(STILL);
    await played.run();
    over.at = rig.now();
    rig.draws((g) => drawNames(g, ask.names, result));
    sounds.matched(result);
  })();

  const made = { frames: 0 };
  return {
    async next() {
      await settled();
      if (rig.now() >= over.at + HOLD) {
        stage.close();
        life.close();
        return null;
      }
      if (rig.now() >= MOST) played.skip();
      clock.frame(made.frames++ === 0 ? 0 : 1 / fps);
      return pixelsOf(canvas);
    },
    sound() {
      const n = Math.round((made.frames / fps) * RATE);
      const out = new Float32Array(LEAD + n + 2 * LEAD);
      out.set(synth.samples.subarray(0, Math.min(n, synth.samples.length)), LEAD);
      return out;
    },
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isText = (v: unknown): v is string => typeof v === "string" && v.length <= 80;
const isWhole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const RESULTS = ["win", "loss", "draw"] as const;

function stoodOf(v: unknown): Stood | null {
  if (!isRecord(v) || !isText(v.species) || !isText(v.form) || !isWhole(v.level) || typeof v.moonlit !== "boolean")
    return null;
  return { species: v.species, form: v.form, level: v.level, moonlit: v.moonlit };
}
const partyOf = (v: unknown): Stood[] | null => {
  if (!Array.isArray(v) || v.length < 1 || v.length > 12) return null;
  const party = v.map(stoodOf).filter((c): c is Stood => c !== null);
  return party.length === v.length ? party : null;
};

/** A match's clip as Leaf asks for it (`apps/api/src/discord/videos.ts`), or null. */
export function readFight(v: unknown): FightAsk | null {
  const m = isRecord(v) ? v.match : null;
  if (!isRecord(v) || !isRecord(m) || !Array.isArray(v.names)) return null;
  const { at, seed, level } = m;
  const result = RESULTS.find((r) => r === m.result);
  const ours = partyOf(m.ours);
  const theirs = partyOf(m.theirs);
  const [mine, others] = v.names;
  if (!isWhole(at) || !isWhole(seed) || !isWhole(level) || result === undefined || !ours || !theirs) return null;
  if (v.names.length !== 2 || !isText(mine) || !isText(others)) return null;
  return { match: { at, seed, level, result, ours, theirs }, names: [mine, others] };
}
