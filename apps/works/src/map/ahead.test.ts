/**
 * The far map on the card (`map/ahead.ts`): tiles drawn once and kept, so a still picture sends nothing
 * to the card, a drive sends only the land that comes into view, a change only the tiles it meets; the
 * first picture at a rung made ahead (`prepare`), so its first frame draws nothing at once; and the rung
 * under the near view in a move (`under`) laid from the tiles, drawing no land in the move's frames.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";

import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { testCountry } from "../../test/country.ts";
import { DRIVE } from "../figure/feel.ts";
import { Ahead, type Painting } from "./ahead.ts";
import { MapDrawing, type Scale, tilesOf } from "./draw.ts";
import { platePicture } from "./plates.ts";
import { LandTiles, Needed } from "./tiles.ts";

const card = new FakeCard();
const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(card);
});
afterAll(() => away.take());

/** A clock that stands still: every tile fits in a frame's share, so a count is the same on any machine (a test that needs a tile to take time steps its own, `slow`). */
const still = (): number => 0;

/** A map whose land is all made, drawn as nothing but counted: the sheets' own work alone. */
function painting(): Painting & { drawn: number } {
  const p = {
    drawn: 0,
    px: 1,
    plates: () => [],
    made: () => true,
    got: () => 0,
    draw: () => void p.drawn++,
  };
  return p;
}
const W = 2560;
const H = 1440;
const view = (x: number, y = 194_000): Scale => ({ s: 6, c: { x, y }, w: W, h: H });

function painter(): Painter {
  const g = Painter.open(makeCanvas(W, H).c, scope());
  if (g === null) throw new Error("no painter");
  return g;
}

/** The boxes the last frame laid on the screen: each within it, none meeting another anywhere, together the whole of it. */
function coversScreen(): boolean {
  const boxes = card.batches.flatMap((b) => b.boxes);
  const inside = boxes.every((b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H);
  const over = (a: (typeof boxes)[number], b: (typeof boxes)[number]): boolean =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const apart = boxes.every((a, i) => boxes.every((b, j) => i === j || !over(a, b)));
  return inside && apart && boxes.reduce((n, b) => n + b.w * b.h, 0) === W * H;
}

/** A frame at the rung: what it sent to the card. */
function frame(g: Painter, ahead: Ahead, sc: Scale, p: Painting, t: number, version = 1): number {
  g.begin(null);
  ahead.frame(g, sc, p, version, t);
  g.end();
  return g.sent.uploaded;
}

test("a still far picture sends nothing to the card, nor when only its names change", () => {
  const g = painter();
  const p = painting();
  const ahead = new Ahead(still);
  for (let t = 0; t < 2000; t += 16) frame(g, ahead, view(192_000), p, t);
  let sent = 0;
  // The names done, claims asked again: the plates placed again, nothing drawn on the card.
  for (let t = 2000, v = 1; t < 6000; t += 16)
    sent += frame(g, ahead, view(192_000), p, t, (v += t % 400 === 0 ? 1 : 0));
  expect(sent).toBe(0);
  // And still draws: the last frame laid the picture over the whole screen.
  card.clear();
  frame(g, ahead, view(192_000), p, 6000);
  expect(coversScreen()).toBe(true);
});

test("a drive at a road's pace sends only the land that comes into the margin, never the whole picture again", () => {
  const g = painter();
  const p = painting();
  const ahead = new Ahead(still);
  for (let t = 0; t < 2000; t += 16) frame(g, ahead, view(192_000), p, t);
  // Ten seconds east at a road's pace at the driving rung (`DRIVE.road`, 6 of 16 to the screen), a frame at a time.
  const step = Math.round((DRIVE.road * 6) / 16 / 60);
  let sent = 0;
  let most = 0;
  for (let k = 0, t = 2000; k < 600; k++, t += 16) {
    const up = frame(g, ahead, view(192_000 + step * k), p, t);
    sent += up;
    most = Math.max(most, up);
  }
  // What came into the margin: the drive's length, a tile either side, the margin's height and a tile either side.
  const swept = (step * 600 + 2 * 256) * (H + 2 * 384 + 2 * 256);
  expect(sent).toBeLessThanOrEqual(swept);
  // A column of the margin's tiles in a frame at most (the margin moved on ahead as the drive began): never the whole picture in one.
  expect(most).toBeLessThanOrEqual((Math.ceil((H + 2 * 384) / 256) + 1) * 256 * 256);
});

test("a change of the map in a box sends only the tiles the box meets", () => {
  const g = painter();
  const p = painting();
  const ahead = new Ahead(still);
  for (let t = 0; t < 2000; t += 16) frame(g, ahead, view(192_000), p, t);
  // A town's lanes came in a box of 20 tiles a side in the view's middle (120 pixels at 6 a tile): one tile, or a few where it meets their edges.
  const [mx, my] = [(192_000 + W / 2) / 6, (194_000 + H / 2) / 6];
  ahead.changed({ x0: mx, y0: my, x1: mx + 20, y1: my + 20 });
  let sent = 0;
  for (let t = 2000; t < 3000; t += 16) sent += frame(g, ahead, view(192_000), p, t);
  expect(sent).toBeGreaterThan(0);
  expect(sent).toBeLessThanOrEqual(4 * 256 * 256);
});

test("land made elsewhere draws no tile again: a tile drawn before its land is drawn again when more of its own came", () => {
  const g = painter();
  const land = { got: 0 };
  const p = { ...painting(), made: () => false, got: () => land.got };
  const ahead = new Ahead(still);
  for (let t = 0; t < 2000; t += 16) frame(g, ahead, view(192_000), p, t);
  // Land made every frame for two seconds, none of it these tiles': nothing sent.
  let sent = 0;
  for (let t = 2000; t < 4000; t += 16) {
    ahead.landCame();
    sent += frame(g, ahead, view(192_000), p, t);
  }
  expect(sent).toBe(0);
  // Then some of theirs: they are drawn again.
  land.got++;
  ahead.landCame();
  for (let t = 4000; t < 5000; t += 16) sent += frame(g, ahead, view(192_000), p, t);
  expect(sent).toBeGreaterThan(0);
});

test("the first picture at a rung made ahead is shown when the view comes, and nothing is drawn at once", () => {
  const g = painter();
  const p = painting();
  const ahead = new Ahead(still);
  // The near view's frames, the trap called: a little each.
  for (let t = 0; t < 3000; t += 16) {
    g.begin(null);
    ahead.prepare(g, view(192_000), p, 1, t, 2);
    g.end();
  }
  const drawn = p.drawn;
  card.clear();
  expect(frame(g, ahead, view(192_000), p, 3000, 2)).toBe(0);
  expect([ahead.counts.whole, p.drawn - drawn]).toEqual([0, 0]);
  // And the frame shows it: the tiles made ahead laid over the whole screen.
  expect(coversScreen()).toBe(true);
});

/** The screen at a rung of `s` pixels a tile, its middle on a tile of the country (`mx`, `my`). */
const screenAt = (s: number, mx = 32_400, my = 32_300): Scale => ({
  s,
  c: { x: Math.round(mx * s - W / 2), y: Math.round(my * s - H / 2) },
  w: W,
  h: H,
});

/** Whether the boxes the last frame laid on the screen cover it (every 32 pixels looked at). */
function screenCovered(): boolean {
  const boxes = card.batches.flatMap((b) => b.boxes);
  for (let y = 0; y < H; y += 32)
    for (let x = 0; x < W; x += 32)
      if (!boxes.some((b) => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h)) return false;
  return true;
}

for (const [from, to, way] of [
  [2, 1, "out"],
  [1, 2, "in"],
] as const)
  test(`a step ${way} to a rung not made ahead draws nothing whole: the view's tiles come in over the next frames, nearest the middle first and within the far map's share, the rung stepped from laid under them at this rung's size until they are all drawn`, () => {
    const g = painter();
    const clock = { t: 0 };
    // Each tile 2 ms of the frame's 3 ms share (60 frames a second): the first of a frame begun whatever, a second only where it fits.
    const drawn: string[] = [];
    const p = {
      ...slow(clock, 2),
      draw: (_g: unknown, t: Scale) => void ((clock.t += 2), drawn.push(`${t.s}|${t.c.x}|${t.c.y}`)),
    };
    const ahead = new Ahead(() => clock.t);
    for (let k = 0; k < 300 && !ahead.shows(screenAt(from)); k++) frame(g, ahead, screenAt(from), p, k * 16);
    expect(ahead.shows(screenAt(from))).toBe(true);
    const sc = screenAt(to);
    drawn.length = 0;
    const was = { ...ahead.counts };
    const most = { ms: 0, frames: 0 };
    for (let k = 0; k < 400 && !ahead.shows(sc); k++) {
      card.clear();
      const began = clock.t;
      frame(g, ahead, sc, p, 10_000 + k * 16);
      most.ms = Math.max(most.ms, clock.t - began);
      most.frames++;
      // Stepped in, the rung left covers the screen at twice its size until the rung's own do, wherever they are drawn.
      if (way === "in") expect([k, screenCovered()]).toEqual([k, true]);
    }
    // Every tile of the view in the end, over many frames, none of them all at once.
    expect(ahead.shows(sc)).toBe(true);
    expect(ahead.counts.whole - was.whole).toBe(0);
    expect(most.frames).toBeGreaterThan(10);
    // No frame drew more than the share and the one tile begun at its end.
    expect(most.ms).toBeLessThanOrEqual(3 + 2);
    // The rung stepped from was laid under the frames that lacked tiles: about a frame's tiles of it each.
    expect(ahead.counts.missing - was.missing).toBe(most.frames - 1);
    expect(ahead.counts.stood - was.stood).toBeGreaterThan(most.frames - 1);
    // The view's own nearest the middle first.
    const mid = { x: sc.c.x + W / 2, y: sc.c.y + H / 2 };
    const far = drawn
      .filter((k) => k.startsWith(`${to}|`))
      .map((k) => k.split("|").map(Number))
      .filter(([, x = 0, y = 0]) => x + 256 > sc.c.x && x < sc.c.x + W && y + 256 > sc.c.y && y < sc.c.y + H)
      .map(([, x = 0, y = 0]) => Math.hypot(x + 128 - mid.x, y + 128 - mid.y));
    expect(far.length).toBeGreaterThan(40);
    expect(far.every((d, n) => n === 0 || d >= (far[n - 1] ?? 0))).toBe(true);
    // Once all are drawn, nothing of the rung left is laid.
    const stood = ahead.counts.stood;
    frame(g, ahead, sc, p, 20_000);
    expect(ahead.counts.stood).toBe(stood);
  });

test("the rung under the near view in a move is laid from the tiles made ahead: its frames draw no land", () => {
  const g = painter();
  const p = painting();
  const ahead = new Ahead(still);
  for (let t = 0; t < 3000; t += 16) {
    g.begin(null);
    ahead.prepare(g, view(192_000), p, 1, t, 2);
    g.end();
  }
  const drawn = p.drawn;
  const under = makeCanvas(1, 1);
  card.clear();
  // A move (`GLIDE_MS`, 150 ms), the point it goes about driven east at a road's pace: the under picture laid where it is, no land drawn.
  for (let k = 0, t = 3000; k < 10; k++, t += 16) {
    const sc = view(192_000 + Math.round((DRIVE.road * 6) / 16 / 60) * k);
    const at = ahead.under(g, under, sc, p, t);
    expect(at.x).toBeLessThanOrEqual(sc.c.x);
    expect(at.x + under.c.width).toBeGreaterThanOrEqual(sc.c.x + W);
    // And still lays it: the tiles' copies laid on the canvas so far cover the screen where it lies on it (every 32 pixels looked at).
    const laid = card.drawn2d
      .filter((d) => d.on === under.c && d.call === "drawImage")
      .map((d) => ({ x: Number(d.args[5]), y: Number(d.args[6]) }));
    const covered = (x: number, y: number): boolean =>
      laid.some((r) => x >= r.x && y >= r.y && x < r.x + 256 && y < r.y + 256);
    for (let y = sc.c.y - at.y; y < sc.c.y - at.y + H; y += 32)
      for (let x = sc.c.x - at.x; x < sc.c.x - at.x + W; x += 32) expect([x, y, covered(x, y)]).toEqual([x, y, true]);
  }
  expect(p.drawn - drawn).toBe(0);
});

/** The page's own work since `from`: frames that drew a tile at once, tiles drawn, tiles laid under the near view, the plates placed. */
function workSince(ahead: Ahead, p: { drawn: number }, from: Work): Work {
  return {
    whole: ahead.counts.whole - from.whole,
    drawn: p.drawn - from.drawn,
    laid: ahead.counts.laid - from.laid,
    placed: ahead.counts.placed - from.placed,
  };
}
interface Work {
  whole: number;
  drawn: number;
  laid: number;
  placed: number;
}
const workNow = (ahead: Ahead, p: { drawn: number }): Work => ({ ...ahead.counts, drawn: p.drawn });

/** The near view's frames from the trap's call for three seconds: the rung made ahead (centred on the view), and with `lays` the canvas under the move out laid ahead for the screen at the rung about you (`about`); the most tiles a frame laid. */
function trapCalled(
  g: Painter,
  ahead: Ahead,
  p: Painting,
  under: ReturnType<typeof makeCanvas>,
  about: Scale,
  lays: boolean,
): number {
  let most = 0;
  for (let t = 0; t < 3000; t += 16) {
    const laid = ahead.counts.laid;
    g.begin(null);
    ahead.prepare(g, view(192_000), p, 1, t, 2);
    g.end();
    if (lays) ahead.layAhead(under, about, 6, 2);
    most = Math.max(most, ahead.counts.laid - laid);
  }
  return most;
}

test("from the trap's call the canvas under the move out is laid ahead, six tiles a frame at most: the move's first frame, and the first at the rung, draw and lay nothing", () => {
  const g = painter();
  const p = painting();
  const ahead = new Ahead(still);
  const under = makeCanvas(1, 1);
  // You are drawn 100 pixels of the rung's east of the screen's middle: the move goes about you.
  const about = view(192_100);
  // Nothing of it drawn yet: the move out waits for it (`under.ts`, `rungWaits`).
  expect(ahead.drawn(about)).toBe(false);
  expect(trapCalled(g, ahead, p, under, about, true)).toBe(6);
  expect(ahead.drawn(about)).toBe(true);
  const was = workNow(ahead, p);
  ahead.under(g, under, about, p, 3000);
  expect(workSince(ahead, p, was)).toEqual({ whole: 0, drawn: 0, laid: 0, placed: 0 });
  // The rest of the move, then its first frame at the rung, the view where the move left it.
  for (let t = 3016; t < 3150; t += 16) ahead.under(g, under, about, p, t);
  frame(g, ahead, about, p, 3150);
  expect(workSince(ahead, p, was)).toEqual({ whole: 0, drawn: 0, laid: 0, placed: 0 });
});

test("with nothing laid ahead, the move's first frame lays the whole canvas under it at once, as before", () => {
  const g = painter();
  const p = painting();
  const ahead = new Ahead(still);
  const under = makeCanvas(1, 1);
  const about = view(192_100);
  trapCalled(g, ahead, p, under, about, false);
  const was = workNow(ahead, p);
  ahead.under(g, under, about, p, 3000);
  // The screen and 256 pixels round it: 13 tiles by 9.
  expect(workSince(ahead, p, was)).toEqual({ whole: 0, drawn: 0, laid: 13 * 9, placed: 0 });
});

test("a tile the view shows drawn before its own land is drawn again once it is all made, though as many blocks are made as when it was drawn", () => {
  const g = painter();
  // Drawn over the next rung out's land, five blocks; then its own came and the next rung out's were let go: five still.
  const land = { made: false, got: 5 };
  const drawn = new Set<string>();
  const p: Painting = {
    px: 1,
    plates: () => [],
    made: () => land.made,
    got: () => land.got,
    draw: (_g, t) => void drawn.add(`${t.c.x},${t.c.y}`),
  };
  const ahead = new Ahead(still);
  for (let t = 0; t < 2000; t += 16) frame(g, ahead, view(192_000), p, t);
  drawn.clear();
  land.made = true;
  ahead.landCame();
  for (let t = 2000; t < 4000; t += 16) frame(g, ahead, view(192_000), p, t);
  const sc = view(192_000);
  for (let tx = Math.floor(sc.c.x / 256); tx * 256 < sc.c.x + W; tx++)
    for (let ty = Math.floor(sc.c.y / 256); ty * 256 < sc.c.y + H; ty++)
      expect([tx, ty, drawn.has(`${tx * 256},${ty * 256}`)]).toEqual([tx, ty, true]);
});

test("the card takes back what it held: the tiles the view shows are drawn again over the next frames, a share at a time, never all at once; then a still picture sends nothing", () => {
  const g = painter();
  // The test's own clock, each tile 1 ms of it: the same count on any machine (a frame's share is 3 ms at 60 frames a second).
  const clock = { t: 0 };
  const p = slow(clock, 1);
  const ahead = new Ahead(() => clock.t);
  for (let t = 0; t < 2000; t += 16) frame(g, ahead, view(192_000), p, t);
  expect(ahead.shows(view(192_000))).toBe(true);
  card.lose();
  card.restore();
  const tile = 256 * 256;
  const sent: number[] = [];
  for (let t = 2000; sent.length < 200 && (sent.length === 0 || !ahead.shows(view(192_000))); t += 16)
    sent.push(frame(g, ahead, view(192_000), p, t));
  // All of the view's tiles drawn again, over many frames: the share and the one tile begun at its end at most, four a frame.
  expect(ahead.shows(view(192_000))).toBe(true);
  expect(sent.length).toBeGreaterThan(10);
  expect(Math.max(...sent)).toBeLessThanOrEqual(4 * tile);
  expect(sent.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(Math.floor(W / 256) * Math.floor(H / 256) * tile);
  // And then, the margin drawn again too, a still picture sends nothing.
  for (let t = 6000; t < 9000; t += 16) frame(g, ahead, view(192_000), p, t);
  expect(frame(g, ahead, view(192_000), p, 9000)).toBe(0);
});

/** A map whose every tile takes `ms` of a clock the test steps, its land all made. */
function slow(clock: { t: number }, ms: number): Painting & { drawn: number } {
  const p = {
    drawn: 0,
    px: 1,
    plates: () => [],
    made: () => true,
    got: () => 0,
    draw: () => void ((clock.t += ms), p.drawn++),
  };
  return p;
}

test("a tile made ahead is begun only where it fits in what is left of the frame's share", () => {
  const g = painter();
  const clock = { t: 0 };
  const p = slow(clock, 1);
  const ahead = new Ahead(() => clock.t);
  // A share of 2.5 ms a frame, a tile 1 ms: two a frame, never a third begun past the share.
  for (let k = 0; k < 40; k++) {
    const [began, drawn] = [clock.t, p.drawn];
    ahead.prepare(g, view(192_000), p, 1, k * 16, clock.t + 2.5);
    expect(p.drawn - drawn).toBeLessThanOrEqual(2);
    expect(clock.t - began).toBeLessThanOrEqual(2.5);
  }
  expect(p.drawn).toBeGreaterThan(40);
});

test("a tile slower than any frame's share is still made ahead, one in a later frame, not left for the first frame at the rung", () => {
  const g = painter();
  const clock = { t: 0 };
  const p = slow(clock, 5);
  const ahead = new Ahead(() => clock.t);
  for (let k = 0; k < 2000; k++) ahead.prepare(g, view(192_000), p, 1, k * 16, clock.t + 1.5);
  g.begin(null);
  ahead.frame(g, view(192_000), p, 1, 40_000);
  g.end();
  expect(ahead.counts.whole).toBe(0);
});

test("a steady drive places the plates once a margin's travel, not every frame", () => {
  const g = painter();
  const clock = { t: 0 };
  const placed = { n: 0 };
  const p = {
    ...painting(),
    plates: () => {
      placed.n++;
      return [];
    },
  };
  const ahead = new Ahead(() => clock.t);
  // A hundred frames at five pixels a frame: 500 pixels of travel.
  for (let k = 0; k < 100; k++, clock.t += 16)
    frame(g, ahead, view(192_000 + Math.round((DRIVE.road * 6) / 16 / 60) * k), p, clock.t);
  expect(placed.n).toBeLessThanOrEqual(Math.ceil(500 / 384) + 1);
});

test("a change one cell inside a tile's edge draws again the tile across it where the land's blocks it shows were made again", () => {
  const g = painter();
  const land = { chunk: () => new Uint8Array(0), more: () => new Uint8Array(0), at: () => 1 };
  const tiles = new LandTiles(land, []);
  // What a tile shows: the land's blocks it is drawn from (their pictures, by which a block made again is another).
  const shows = new Map<string, readonly unknown[]>();
  const blocksOf = (t: Scale): readonly unknown[] => tiles.blocks(t.s, tilesOf(t)).map((b) => b.canvas);
  const p: Painting = {
    px: 1,
    plates: () => [],
    made: (t) => !tiles.making(t.s, tilesOf(t)),
    got: (t) => tiles.got(t.s, tilesOf(t)),
    draw: (_g, t) => void shows.set(`${t.c.x},${t.c.y}`, blocksOf(t)),
  };
  const ahead = new Ahead(still);
  const sc = view(192_000);
  const region = ahead.wants(sc);
  const step = (t: number): void => {
    if (tiles.work(new Needed(tilesOf(region), [{ s: sc.s, box: tilesOf(region) }]), 50, () => performance.now()))
      ahead.landCame();
    frame(g, ahead, sc, p, t);
  };
  for (let t = 0; t < 4000 && (tiles.making(sc.s, tilesOf(region)) || !ahead.shows(sc)); t += 16) step(t);
  // A site's land changed one cell inside the left edge of a tile in the view's middle.
  const edge = (Math.floor((sc.c.x + sc.w / 2) / 256) * 256) / sc.s;
  const y = (sc.c.y + sc.h / 2) / sc.s;
  const box = { x0: Math.ceil(edge) + 1, y0: y, x1: Math.ceil(edge) + 2, y1: y + 1 };
  ahead.changed(tiles.changed(box) ?? box);
  for (let t = 4000; t < 12_000; t += 16) step(t);
  // Every tile the view shows, as a whole redraw has it: drawn from the blocks there now.
  for (let tx = Math.floor(sc.c.x / 256); tx * 256 < sc.c.x + sc.w; tx++)
    for (let ty = Math.floor(sc.c.y / 256); ty * 256 < sc.c.y + sc.h; ty++) {
      const t = { s: sc.s, c: { x: tx * 256, y: ty * 256 }, w: 256, h: 256 };
      const [drawn, now] = [shows.get(`${t.c.x},${t.c.y}`) ?? [], blocksOf(t)];
      const same = drawn.length === now.length && drawn.every((b, k) => b === now[k]);
      expect([tx - Math.floor((edge * sc.s) / 256), ty, same]).toEqual([
        tx - Math.floor((edge * sc.s) / 256),
        ty,
        true,
      ]);
    }
}, 60_000);

test("a town's name stands in one place on the map however the view pans: the interface over it hides it, never moves it; a press where a name is drawn finds that name", () => {
  const g = painter();
  const { layout } = testCountry();
  const squares = layout.towns.map((t) => ({
    id: t.id,
    x: t.x,
    y: t.y,
    w: t.square[0],
    h: t.square[1],
    name: `Town ${t.id}`,
    capital: t.id === 0,
    kind: t.kind,
  }));
  const map = new MapDrawing({
    land: { chunk: () => new Uint8Array(0), more: () => new Uint8Array(0), at: () => 1 },
    outline: () => {
      throw new Error("no site");
    },
    sitesIn: () => [],
    lines: () => [],
    squares: () => squares,
    props: () => [],
    townMap: null,
    regionMap: null,
  });
  const px = 2;
  map.lineWidth = px;
  const p: Painting = {
    ...painting(),
    px,
    plates: (sc) =>
      map.plates(
        sc,
        128,
        () => undefined,
        () => null,
        null,
      ),
  };
  // Each name's picture, to tell which was drawn where.
  const named = new Map(squares.map((q) => [platePicture(q.name, true, px), q.name]));
  const drawn: { text: string; x: number; y: number; w: number }[] = [];
  const pen = {
    rect: () => {},
    pic: (c: HTMLCanvasElement, x: number, y: number) =>
      void drawn.push({ text: named.get(c) ?? "?", x, y, w: c.width }),
  };
  // The rung bar down the left of a screen 2560 by 1440 (`ui/covers.ts`), panned under at the Country rung, 40 pixels a frame.
  const bar = [{ x0: 12, y0: 300, x1: 258, y1: 1200 }];
  const ahead = new Ahead(still);
  const stands = new Map<string, Set<string>>();
  const missed: string[] = [];
  for (let k = 0; k < 60; k++) {
    const sc = { s: 1 / 32, c: { x: 1024 - 1280 + 40 * k - 600, y: 1024 - 720 }, w: W, h: H };
    g.begin(null);
    ahead.frame(g, sc, p, 1, k * 16);
    g.end();
    drawn.length = 0;
    ahead.plates(pen, sc, px, bar);
    for (const d of drawn) {
      // Its foot on the country's grid at the rung.
      const foot = `${d.x + d.w / 2 + sc.c.x},${d.y + sc.c.y}`;
      stands.set(d.text, (stands.get(d.text) ?? new Set()).add(foot));
      const at = ahead.plateAt(sc, px, d.x + d.w / 2, d.y + 6 * px);
      if (at?.text !== d.text) missed.push(`${d.text} at ${foot}: found ${at?.text ?? "none"}`);
    }
  }
  const moved = [...stands].filter(([, at]) => at.size > 1).map(([text, at]) => `${text}: ${[...at].join(" ")}`);
  expect(stands.size).toBeGreaterThan(15);
  expect(moved).toEqual([]);
  expect(missed).toEqual([]);
});

test("a name the screen's edge would cut is left off while the view is still, slides off while it pans, and is left off again once it stops", () => {
  const g = painter();
  const clock = { t: 0 };
  const px = 2;
  // One town far out, its mark's middle 5 pixels in from the screen's right edge at the view's first place.
  const tx = (192_000 + W - 5) / 6;
  const ty = (194_000 + H / 2) / 6;
  const plate = (sc: Scale) => {
    const [x, y] = [tx * sc.s - sc.c.x, ty * sc.s - sc.c.y];
    return {
      x,
      y,
      text: "Thornridge Crossing",
      gold: true,
      rank: 0.5,
      of: { town: 3 },
      mark: { x0: x - 11, y0: y - 9, x1: x + 11, y1: y + 9 },
    };
  };
  const p: Painting = { ...painting(), px, plates: (sc) => [plate(sc)] };
  const drawn: number[] = [];
  const pen = { rect: () => {}, pic: (_c: HTMLCanvasElement, x: number) => void drawn.push(x) };
  const ahead = new Ahead(() => clock.t);
  const at = (x: number, t: number): number => {
    clock.t = t;
    const sc = view(x);
    g.begin(null);
    ahead.frame(g, sc, p, 1, t);
    g.end();
    drawn.length = 0;
    ahead.plates(pen, sc, px);
    return drawn.length;
  };
  // Still: left off, being cut by the edge.
  expect(at(192_000, 0)).toBe(0);
  expect(at(192_000, 500)).toBe(0);
  // Panned west a little a frame: the name slides in, cut, and is drawn.
  const panned = [0, 1, 2, 3, 4, 5].map((k) => at(192_000 - 8 * (k + 1), 600 + 16 * k));
  expect(panned.every((n) => n === 1)).toBe(true);
  // Stopped where it is still cut: drawn for a moment, then left off once the view is still.
  expect(at(192_000 - 48, 720)).toBe(1);
  expect(at(192_000 - 48, 1000)).toBe(0);
  // A step to another scale is no pan: still at once.
  expect(at(192_000 - 48, 1016)).toBe(0);
});
