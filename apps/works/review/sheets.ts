/** The yard's art laid out with names, for looking at it large: `?sheet=machines`, `?sheet=items`. */

import { constellation, fly } from "@sequoia-leaf/core/kites.ts";
import {
  ALL_ITEMS,
  type Dir,
  FOLIOS,
  isItem,
  item,
  ITEM_INFO,
  JOINER,
  kind,
  KIND_INFO,
  type KindName,
  NONE,
  numeral,
  SORTER,
  SPLITTER,
} from "@sequoia-leaf/factory";
import { GREEN } from "@sequoia-leaf/kit/palette.ts";
import { makeCanvas, must } from "@sequoia-leaf/kit/util.ts";
import type { Town } from "@sequoia-leaf/world";

import { arms, beltTile, woodOf } from "../src/art/belts.ts";
import { factoryOf } from "../src/art/factory.ts";
import { flightArt, PRINT_SCALE } from "../src/art/flight.ts";
import { cart } from "../src/art/grade4.ts";
import { gathererHat } from "../src/art/hats.ts";
import { hoodOf } from "../src/art/hoods.ts";
import type { Art } from "../src/art/index.ts";
import { H, W } from "../src/art/kite-sky.ts";
import { kiteSign, townFlight } from "../src/art/kite.ts";
import { FLAG_AT, lookOf } from "../src/art/machines.ts";
import { meetingTile } from "../src/art/meeting.ts";
import type { Sprite } from "../src/art/pal.ts";
import { generatorOf, reactorOf, type ReactorState } from "../src/art/reactor.ts";
import { townKite } from "../src/country/kites.ts";
import { type Entry, showSheet } from "./sheet.ts";

const pics = (list: readonly (Sprite | undefined)[]): HTMLCanvasElement[] => list.flatMap((s) => (s ? [s.c] : []));

/** A belt piece with something drawn over it. */
function onBelt(tile: HTMLCanvasElement, top: HTMLCanvasElement | null): HTMLCanvasElement {
  const { c, g } = makeCanvas(16, 16);
  g.drawImage(tile, 0, 0);
  if (top) g.drawImage(top, 0, 0);
  return c;
}

const WAYS = [0, 1, 2, 3] as const;
/** The arms of a splitter and of a joiner pointing each way (east, south, west, north), as `beltTile` takes them. */
const SPLITS = [arms(2, 2, 1, 2), arms(2, 2, 2, 1), arms(1, 2, 2, 2), arms(2, 1, 2, 2)];
const JOINS = [arms(2, 1, 1, 1), arms(1, 2, 1, 1), arms(1, 1, 2, 1), arms(1, 1, 1, 2)];
/** A splitter pointing a way with its way ahead put first: its flag, with a tile's room around it for the flag to stand in. */
function flagged(art: Art, dir: (typeof WAYS)[number]): HTMLCanvasElement {
  const { c, g } = makeCanvas(24, 24);
  g.drawImage(onBelt(beltTile(SPLITS[dir] ?? 0, dir, 5, 0), art.m.splitter[dir] ?? null), 4, 6);
  const flag = art.m.pennant[dir];
  const [x, y] = FLAG_AT[dir];
  if (flag) g.drawImage(flag.c, 4 + x - flag.ax, 6 + y - flag.ay);
  return c;
}
/** A kind's name, as the sheet labels it. */
const named = (k: KindName): string => KIND_INFO[kind(k)]?.name ?? "";
/** Every thing of a step, labelled with its picture. */
const step = (art: Art, n: number): Entry[] =>
  ALL_ITEMS.filter((k) => ITEM_INFO[k]?.step === n).map((k) => ({
    name: ITEM_INFO[k]?.name ?? "",
    pics: [art.item(k)],
  }));

/** The grades a machine has, a gatherer's four, and a line's nine. */
const GRADES = [1, 2, 3] as const;
const GATHERER_GRADES = [1, 2, 3, 4] as const;
const LINE_GRADES = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
/** A straight belt's arms pointing each way, as `beltTile` takes them. */
const STRAIGHT = [arms(2, 0, 1, 0), arms(0, 2, 0, 1), arms(1, 0, 2, 0), arms(0, 1, 0, 2)];
/** A sorter's arms pointing each way: in from behind, out ahead and to its left. */
const SORTS = [arms(2, 0, 1, 2), arms(2, 2, 0, 1), arms(1, 2, 2, 0), arms(0, 1, 2, 2)];

/**
 * A piece as it stands on its tile, with a tile's worth of room over it: the picture with its foot
 * on the tile's foot (`rise` pixels above it), and the grade's mark in the tile's top-left corner.
 */
function standing(
  art: Art,
  s: Sprite | undefined,
  grade: number,
  rise = 0,
  under: HTMLCanvasElement | null = null,
): HTMLCanvasElement {
  const { c, g } = makeCanvas(20, 34);
  const left = 2;
  const top = 16;
  if (under) g.drawImage(under, left, top);
  if (s) g.drawImage(s.c, left + 8 - s.ax, top + 16 - rise - s.ay);
  const pip = art.m.pips[grade - 2];
  if (pip) g.drawImage(pip, left, top);
  return c;
}

/** A run of belt of a grade, three tiles long, with a thing riding the middle one. */
function run(art: Art, grade: number, dir: Dir, riding: number, tint = 0): HTMLCanvasElement {
  const down = dir === 1 || dir === 3;
  const { c, g } = makeCanvas(down ? 16 : 48, down ? 48 : 16);
  for (let k = 0; k < 3; k++)
    g.drawImage(beltTile(STRAIGHT[dir] ?? 0, dir, 5, woodOf(grade), tint), down ? 0 : k * 16, down ? k * 16 : 0);
  if (isItem(riding)) {
    const pic = art.item(riding);
    g.drawImage(pic, (c.width - pic.width) >> 1, ((c.height - pic.height) >> 1) - 1);
  }
  return c;
}

/** A line of belt east at a grade through a splitter, a joiner and a sorter of the same grade, with a plank on its way. */
function line(art: Art, grade: number): HTMLCanvasElement {
  const { c, g } = makeCanvas(7 * 16, 16);
  const belt = beltTile(STRAIGHT[0] ?? 0, 0, 5, woodOf(grade), 0);
  const tiles = [
    belt,
    meetingTile(SPLITS[0] ?? 0, 0, art.m.splitter[0], grade, SPLITTER),
    belt,
    meetingTile(JOINS[0] ?? 0, 0, art.m.joiner[0], grade, JOINER),
    belt,
    meetingTile(SORTS[0] ?? 0, 0, art.sorter(0, NONE), grade, SORTER),
    belt,
  ];
  tiles.forEach((tile, k) => g.drawImage(tile, k * 16, 0));
  const plank = art.item(item("plank"));
  g.drawImage(plank, 16 * 2 + 8 - (plank.width >> 1), 7 - (plank.height >> 1));
  return c;
}

/** The grades a kind has a picture at: a line's nine, a gatherer's four, a machine's three. */
const gradesOf = (name: string): readonly number[] =>
  name === "gatherer"
    ? GATHERER_GRADES
    : ["belt", "tunnel", "splitter", "joiner", "sorter"].includes(name)
      ? LINE_GRADES
      : GRADES;
/** A grade, as a label names it. */
const at = (grade: number): string => `grade ${numeral(grade)}`;

/** Every graded piece at each grade, each way round, working and not; the Study, the sorter and the cart stop; the folios. */
function grades(art: Art): Entry[] {
  const m = art.m;
  const plank = item("plank");
  const out: Entry[] = [];
  const head = (name: string): void => void out.push({ name, pics: [], head: true });
  head("Belts: each grade, each way, empty and carrying; painted; a corner");
  for (const grade of LINE_GRADES) {
    out.push({ name: `${at(grade)}, east and west`, pics: [run(art, grade, 0, NONE), run(art, grade, 2, plank)] });
    out.push({ name: "south and north", pics: [run(art, grade, 1, plank), run(art, grade, 3, NONE)] });
    out.push({ name: "painted blue", pics: [run(art, grade, 0, plank, 4)] });
    out.push({
      name: "a corner, a join",
      pics: [beltTile(arms(2, 1, 0, 0), 0, 5, woodOf(grade), 0), beltTile(arms(2, 1, 1, 0), 0, 5, woodOf(grade), 0)],
    });
  }
  head("Tunnels: each grade, its four mouths");
  for (const grade of LINE_GRADES)
    out.push({
      name: at(grade),
      // A line wears no grade's mark: its hood at grade 1's, which has none.
      pics: [0, 1, 2, 3].map((side) => standing(art, m.hood[hoodOf(grade)]?.[side], 1, -1)),
    });
  head("Gatherers: each grade in its hat, standing, bent, lifting and asleep; facing left");
  for (const grade of GATHERER_GRADES) {
    const gnome = (pose: number, left = false): HTMLCanvasElement => {
      const c = standing(art, (left ? m.gnomeLeft : m.gnome)[gathererHat(grade)]?.[pose], grade, 1);
      const g = c.getContext("2d");
      const rake = left ? m.rakeLeft : m.rake;
      if (grade >= 2) g?.drawImage(rake.c, 2 + (left ? 2 : 13) - rake.ax, 16 + 15 - rake.ay);
      const gear = grade >= 4 ? cart(left ? m.barrowLeft : m.barrow, left) : grade >= 3 ? m.barrow : m.basket;
      g?.drawImage(gear, left ? 2 + 15 - gear.width : 2, 16 + 16 - gear.height);
      return c;
    };
    out.push({ name: at(grade), pics: [gnome(0), gnome(2), gnome(3), gnome(4), gnome(0, true)] });
  }
  head("Mills: each grade, cold and at work, sawing, firing and pressing");
  for (const grade of GRADES)
    for (const [name, frames] of [
      ["sawing", m.saw],
      ["firing", m.kiln],
      ["pressing", m.press],
    ] as const)
      out.push({
        name: `${at(grade)}, ${name}`,
        pics: [0, 1, 2].map((frame) => standing(art, frames[lookOf(grade)]?.[frame], grade)),
      });
  head("Benches and workshops: each grade, idle and at work");
  for (const grade of GRADES) {
    out.push({
      name: `bench, ${at(grade)}`,
      pics: [0, 1, 2].map((frame) => standing(art, m.bench[lookOf(grade)]?.[frame], grade)),
    });
    out.push({
      name: `workshop, ${at(grade)}`,
      pics: [
        standing(art, m.workshop[lookOf(grade)]?.[0]?.[0], grade),
        standing(art, m.workshop[lookOf(grade)]?.[1]?.[0], grade),
        standing(art, m.workshop[lookOf(grade)]?.[1]?.[1], grade),
      ],
    });
  }
  head("The Study: each grade, unlit, with nothing to study, and a page turned");
  for (const grade of GRADES)
    out.push({
      name: at(grade),
      pics: [0, 1, 2, 3, 4].map((state) => standing(art, m.study[lookOf(grade)]?.[state], grade)),
    });
  head("Splitters, joiners and sorters: each grade, each way, and in a line of belt of their grade");
  for (const grade of LINE_GRADES) {
    out.push({
      name: `${at(grade)}, splitters`,
      pics: WAYS.map((dir) => meetingTile(SPLITS[dir] ?? 0, dir, m.splitter[dir], grade, SPLITTER)),
    });
    out.push({
      name: "joiners",
      pics: WAYS.map((dir) => meetingTile(JOINS[dir] ?? 0, dir, m.joiner[dir], grade, JOINER)),
    });
    out.push({
      name: "sorters",
      pics: WAYS.map((dir) => meetingTile(SORTS[dir] ?? 0, dir, art.sorter(dir, NONE), grade, SORTER)),
    });
    out.push({ name: "in a line", pics: [line(art, grade)] });
  }
  head("The sorter: not set, and set, each way; the cart stop: waiting, loaded, under, gone, back");
  const sorter = (dir: Dir, thing: number): HTMLCanvasElement =>
    meetingTile(SORTS[dir] ?? 0, dir, art.sorter(dir, thing), 1, SORTER);
  out.push({ name: "not set", pics: WAYS.map((dir) => sorter(dir, NONE)) });
  for (const name of ["plank", "ore", "lantern", "timber"] as const)
    out.push({ name: `set to ${ITEM_INFO[item(name)]?.many}`, pics: WAYS.map((dir) => sorter(dir, item(name))) });
  out.push({ name: "the cart stop", pics: m.stop.map((s) => standing(art, s, 1)) });
  head("The folios: by themselves, and on a belt of each grade");
  for (const folio of FOLIOS)
    out.push({
      name: ITEM_INFO[folio]?.name ?? "",
      pics: [art.item(folio), ...LINE_GRADES.map((grade) => run(art, grade, 0, folio))],
    });
  head("The grade's mark, and each kind's picture for a button at each grade");
  out.push({ name: "II, III, IV", pics: m.pips });
  for (const name of [
    "belt",
    "tunnel",
    "splitter",
    "joiner",
    "sorter",
    "gatherer",
    "mill",
    "bench",
    "workshop",
    "study",
  ] as const)
    out.push({ name: named(name), pics: gradesOf(name).map((grade) => art.icon(kind(name), grade)) });
  out.push({ name: "cart stop", pics: [art.icon(kind("stop"))] });
  return out;
}

/**
 * The Factory's picture alone (`art/factory.ts`), on the yard's grass: at 48, 16 and 8 pixels a tile, each
 * giving one, two and three things at work, then waiting and without power; its four steps at work; and a
 * row of twenty at 16 and at 8 pixels a tile, as a member's yard would have them, some at work and some not.
 */
function factorySheet(art: Art): void {
  const things = [item("gear"), item("plank"), item("lantern")];
  const looks = [
    factoryOf(art.item, things.slice(0, 1), "work", 1),
    factoryOf(art.item, things.slice(0, 2), "work", 2),
    factoryOf(art.item, things, "work", 3),
    factoryOf(art.item, things.slice(0, 1), "wait", 0),
    factoryOf(art.item, things.slice(0, 1), "off", 0),
  ];
  const steps = [0, 1, 2, 3].map((n) => factoryOf(art.item, things.slice(0, 1), "work", n));
  const row = Array.from({ length: 20 }, (_, n) =>
    factoryOf(art.item, things.slice(0, 1 + (n % 3)), n % 7 === 3 ? "wait" : n % 11 === 6 ? "off" : "work", n),
  );
  const PAD = 16;
  const { c, g } = makeCanvas(1100, 760);
  g.imageSmoothingEnabled = false;
  g.fillStyle = GREEN[1];
  g.fillRect(0, 0, c.width, c.height);
  const lay = (list: readonly Sprite[], x: number, y: number, zoom: number, gap: number): void =>
    list.forEach((s, n) => g.drawImage(s.c, x + n * (48 * zoom + gap), y, s.c.width * zoom, s.c.height * zoom));
  // 48 pixels a tile: one, two and three things at work, then waiting and without power.
  lay(looks, PAD, PAD, 3, 24);
  // 16 pixels a tile: the same five, and the four steps at work.
  lay(looks, PAD, 230, 1, 12);
  lay(steps, PAD + 5 * 60 + 40, 230, 1, 12);
  // 8 pixels a tile: the same five.
  lay(looks, PAD, 320, 0.5, 8);
  // A row of twenty, at 16 and at 8 pixels a tile, wall to wall as tiles are.
  lay(row, PAD, 400, 1, 0);
  lay(row, PAD, 500, 0.5, 0);
  // Two rows of ten at 48 pixels a tile would not fit: a row of six, for the teeth running on.
  lay(row.slice(0, 6), PAD, 560, 3, 0);
  c.style.cssText = `position:absolute;left:0;top:0;width:${c.width}px;height:${c.height}px;image-rendering:pixelated;z-index:99`;
  document.body.style.overflow = "auto";
  document.documentElement.style.overflow = "auto";
  document.body.replaceChildren(c);
  document.body.dataset.sheet = `${c.width}x${c.height}`;
}

/**
 * The reactor and its generator alone (`?sheet=reactor`): at 48 pixels a tile the reactor cold, burning alone, burning
 * beside others, burning with heat piling up, running hot and blocked, then the generator across and away, still and
 * turning; the same at 16 pixels a tile, with the dial filling port by port, and the two rods; and the block members
 * build, four reactors ringed by eight generators, at 16 and at 48 pixels a tile: at work, mixed, and cold. (At 8
 * pixels a tile the yard is its plan: `reactor-shots.ts` takes that from the page.)
 */
function reactorSheet(art: Art): void {
  const looks = [
    reactorOf("cold", 0, 0),
    reactorOf("burning", 3, 0, 0),
    reactorOf("burning", 1, 1, 1),
    reactorOf("burning", 8, 1, 2),
    reactorOf("hot", 10, 0),
    reactorOf("blocked", 5, 0),
  ];
  const sets = [
    generatorOf("across", 0, 0),
    generatorOf("across", 2, 1),
    generatorOf("across", 3, 2),
    generatorOf("away", 0, 0),
    generatorOf("away", 3, 1),
  ];
  const dial = Array.from({ length: 11 }, (_, n) => reactorOf("burning", n, n));
  const { c, g } = makeCanvas(1900, 1160);
  g.imageSmoothingEnabled = false;
  g.fillStyle = GREEN[1];
  g.fillRect(0, 0, c.width, c.height);
  // A sprite by its foot's middle, `zoom` screen pixels to each of its own.
  const stand = (s: Sprite, x: number, foot: number, zoom: number): void =>
    g.drawImage(s.c, Math.round(x - s.ax * zoom), Math.round(foot - s.ay * zoom), s.c.width * zoom, s.c.height * zoom);
  const row = (list: readonly Sprite[], x: number, foot: number, zoom: number, pitch: number): void =>
    list.forEach((s, n) => stand(s, x + n * pitch * zoom, foot, zoom));
  // 48 pixels a tile.
  row(looks, 90, 210, 3, 54);
  row(sets, 1100, 210, 3, 54);
  // 16 pixels a tile: the same, and the dial from empty to full.
  row(looks, 40, 300, 1, 54);
  row(sets, 400, 300, 1, 54);
  row(dial, 720, 300, 1, 54);
  // The two rods, large and as they ride a belt.
  for (const [n, name] of (["rod", "spent"] as const).entries()) {
    const pic = art.item(item(name));
    if (!pic) continue;
    g.drawImage(pic, 1400 + n * 110, 240, pic.width * 6, pic.height * 6);
    g.drawImage(pic, 1400 + n * 110 + 60, 268, pic.width * 2, pic.height * 2);
    g.drawImage(pic, 1400 + n * 110 + 60, 248, pic.width, pic.height);
  }
  /**
   * The block: four reactors, each as `states` says, ringed by eight generators with `lamps` lit, its corner tile at
   * (x, y), drawn back to front as the yard draws.
   */
  const block = (
    x: number,
    y: number,
    zoom: number,
    states: readonly (readonly [ReactorState, number])[],
    lamps: number,
    t: number,
  ): void => {
    const T = 16 * zoom;
    const pieces: { s: Sprite; cx: number; foot: number }[] = [];
    for (const [n, [state, heat]] of states.entries())
      pieces.push({
        s: reactorOf(state, heat, t + n, 1),
        cx: 2 + (n % 2) * 3 + 1.5,
        foot: 2 + Math.floor(n / 2) * 3 + 3,
      });
    for (const [n, tx] of [2, 5].entries()) {
      pieces.push({ s: generatorOf("across", lamps, t + n), cx: tx + 1.5, foot: 2 });
      pieces.push({ s: generatorOf("across", lamps, t + n + 1), cx: tx + 1.5, foot: 10 });
      pieces.push({ s: generatorOf("away", lamps, t + n + 2), cx: 1, foot: tx + 3 });
      pieces.push({ s: generatorOf("away", lamps, t + n), cx: 9, foot: tx + 3 });
    }
    for (const p of pieces.toSorted((a, b) => a.foot - b.foot)) stand(p.s, x + p.cx * T, y + p.foot * T, zoom);
  };
  // A block with its whole ring: every unit of heat is taken, so its dials are nearly empty and its eyes burn hot.
  const burning = [
    ["burning", 1],
    ["burning", 0],
    ["burning", 1],
    ["burning", 2],
  ] as const;
  const mixed = [
    ["burning", 9],
    ["hot", 10],
    ["blocked", 4],
    ["cold", 0],
  ] as const;
  const cold = [
    ["cold", 0],
    ["cold", 0],
    ["cold", 0],
    ["cold", 0],
  ] as const;
  // 16 pixels a tile: at work, mixed, cold; and two blocks side by side, as a member with room builds them.
  block(30, 340, 1, burning, 3, 0);
  block(210, 340, 1, mixed, 2, 1);
  block(390, 340, 1, cold, 0, 0);
  block(620, 340, 1, burning, 3, 1);
  block(780, 340, 1, burning, 3, 2);
  // 48 pixels a tile: at work, mixed, cold.
  block(10, 560, 3, burning, 3, 0);
  block(520, 560, 3, mixed, 2, 1);
  block(1030, 560, 3, cold, 0, 0);
  c.style.cssText = `position:absolute;left:0;top:0;width:${c.width}px;height:${c.height}px;image-rendering:pixelated;z-index:99`;
  document.body.style.overflow = "auto";
  document.documentElement.style.overflow = "auto";
  document.body.replaceChildren(c);
  document.body.dataset.sheet = `${c.width}x${c.height}`;
}

/** Compare a harbour and a hillside on the same number, and two runs of
 * the harbour a very long way apart. The postcard itself has no member data. */
function kites(): Entry[] {
  const towns = [
    ["Guild Town", "capital"],
    ["Saltby", "harbour"],
    ["Stonebridge", "crossing"],
    ["Windhill", "hills"],
    ["Birchley", "wood-edge"],
    ["Cornton", "open"],
    ["Wheatley", "open"],
    ["Saltby", "harbour"],
  ] as const;
  return towns.map(([name, type], i) => {
    const id = i === 7 ? 1 : i;
    const town: Town = { id, name, kind: type, square: { x: 0, y: 0, w: 20, h: 14 }, node: 0 };
    const marks = i === 7 ? 9 * 1000001 ** 2 : 2187;
    const kite = must(
      townKite(
        town,
        marks,
        {
          town: id,
          order: null,
          next: null,
          paid: null,
          filled: 0,
          orderGoods: i % 3 === 2 ? marks * 10 : 0,
          built: { all: { glass: i % 3 === 1 ? marks * 10 : 0 }, yours: {} },
        },
        i % 3 ? 0 : marks,
      ),
    );
    const path = constellation(id, kite.n);
    const art = flightArt(town, kite, path);
    const trace = makeCanvas(W, H);
    const print = makeCanvas(W, H);
    art.draw(trace.g, must(fly(path, [])), path.start, 1);
    art.print(print.g);
    const flag = townFlight(kite, 1);
    const sign = kiteSign(name, kite);
    const board = makeCanvas(Math.max(flag.width, sign.width), flag.height + sign.height + 4);
    board.g.drawImage(flag, Math.floor((board.c.width - flag.width) / 2), 0);
    board.g.drawImage(sign, 0, flag.height + 4);
    return { name: `${name} / ${kite.tail}`, pics: [board.c, trace.c, print.c] };
  });
}

export function sheets(art: Art, which: string): void {
  for (const id of ["top", "track", "feed", "hand", "dock", "panel", "card", "letter", "study"])
    document.getElementById(id)?.remove();
  if (which === "kites") return showSheet(kites(), 2, 1800);
  if (which === "postcards")
    return showSheet(
      kites().map(({ name, pics: views }) => ({ name, pics: views.slice(-1) })),
      PRINT_SCALE,
      1980,
    );
  if (which === "factory") {
    factorySheet(art);
    return;
  }
  if (which === "reactor") {
    reactorSheet(art);
    return;
  }
  const m = art.m;
  // `grades`, and `grades-1` for the same at one pixel to a pixel, as the farthest zoom shows it.
  if (which.startsWith("grades")) {
    showSheet(grades(art), which === "grades" ? 4 : Number(which.slice(7)) || 1, 1900);
    return;
  }
  if (which === "items") {
    const entries: Entry[] = [
      { name: "From the ground", pics: [], head: true },
      ...step(art, 0),
      { name: "Worked once, at a mill", pics: [], head: true },
      ...step(art, 1),
      { name: "Put together", pics: [], head: true },
      ...step(art, 2),
      { name: "The guild's goods", pics: [], head: true },
      ...step(art, 3),
      { name: "The two that take the whole yard", pics: [], head: true },
      ...step(art, 4),
    ];
    showSheet(entries, 8, 1180);
    return;
  }
  const belts = [0, 1, 2].map((tier) => beltTile(arms(2, 0, 1, 0), 0, 5, tier));
  const entries: Entry[] = [
    { name: "Gathering and making", pics: [], head: true },
    { name: `${named("gatherer")}: stands, leans, bends, lifts, sleeps`, pics: pics(m.gnome[0] ?? []) },
    {
      name: "the hats of the second and third grades",
      pics: pics([m.gnome[gathererHat(2)]?.[0], m.gnome[gathererHat(3)]?.[0]]),
    },
    { name: "basket, rake, wheelbarrow", pics: [m.basket, m.rake.c, m.barrow] },
    { name: `${named("mill")}, sawing`, pics: pics(m.saw[0] ?? []) },
    { name: `${named("mill")}, firing`, pics: pics(m.kiln[0] ?? []) },
    { name: `${named("mill")}, pressing`, pics: pics(m.press[0] ?? []) },
    { name: named("bench"), pics: pics(m.bench[0] ?? []) },
    {
      name: `${named("workshop")}: dark, and at work`,
      pics: pics([...(m.workshop[0]?.[0] ?? []).slice(0, 1), ...(m.workshop[0]?.[1] ?? [])]),
    },
    { name: "Carrying", pics: [], head: true },
    { name: `${named("belt")}: plain, waxed, roller`, pics: belts },
    {
      name: "a corner, a join",
      pics: [
        beltTile(arms(2, 1, 0, 0), 0, 5, 0),
        beltTile(arms(2, 1, 1, 0), 0, 5, 0),
        beltTile(arms(0, 2, 0, 1), 1, 5, 0),
      ],
    },
    {
      name: `${named("splitter")}: east, south, west, north`,
      pics: SPLITS.map((a, dir) => onBelt(beltTile(a, WAYS[dir] ?? 0, 5, 0), m.splitter[dir] ?? null)),
    },
    {
      name: "its left way shut: bare, and in each paint",
      pics: [0, 1, 2, 3, 4, 5, 6].map((tint) =>
        onBelt(beltTile(arms(2, 2, 1, 3), 0, 5, 0, tint), m.heads[0]?.[0] ?? null),
      ),
    },
    { name: "the way ahead put first, its flag on it", pics: WAYS.map((dir) => flagged(art, dir)) },
    {
      name: `${named("joiner")}: east, south, west, north`,
      pics: JOINS.map((a, dir) => onBelt(beltTile(a, WAYS[dir] ?? 0, 5, 0), m.joiner[dir] ?? null)),
    },
    { name: `${named("tunnel")}: its four mouths`, pics: pics(m.hood[0] ?? []) },
    { name: `${named("crate")}: shut, open, and bigger`, pics: pics([...(m.crate[0] ?? []), ...(m.crate[1] ?? [])]) },
    { name: "Power", pics: [], head: true },
    { name: `${named("pylon")}: out, low, lit`, pics: pics(m.pylon[0] ?? []) },
    { name: "taller", pics: pics((m.pylon[1] ?? []).slice(2)) },
    { name: named("wheel"), pics: pics(m.wheel) },
    { name: `${named("boiler")}: cold, and burning`, pics: pics(m.boiler) },
    { name: "The yard", pics: [], head: true },
    { name: `${named("depot")}, and as a card shows it`, pics: [m.depot.c, art.icon(kind("depot"))] },
    { name: "its flywheel, the shift's flag", pics: [...m.fly.slice(0, 2), ...pics(m.flag)] },
    { name: "the gate", pics: [m.gate.c] },
    { name: "fence", pics: [m.fenceAcross.c, m.fenceDown.c] },
    { name: "a plot's price", pics: [art.sign(500).c, art.sign(2600).c] },
    { name: "undergrowth", pics: pics(art.growth) },
    { name: "a redwood", pics: pics(art.trunks.slice(0, 1).map((t) => t.s)) },
    { name: "trouble, no power, asleep, a crate out", pics: [art.bang.c, art.bolt.c, art.zed.c, art.parcel.c] },
    { name: "pointers", pics: [...m.pointer] },
  ];
  showSheet(entries, 4, 1180);
}
