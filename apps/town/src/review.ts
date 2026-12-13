import type { Emote } from "@sequoia-leaf/kit/emotes.ts";
import { balance } from "@sequoia-leaf/kit/purse.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { boardAt, folkAt, SET_OUT } from "@sequoia-leaf/town/clock.ts";
import { FOLK } from "@sequoia-leaf/town/folk.ts";
import type { PlaceId } from "@sequoia-leaf/town/map/rows.ts";

import { openAbout } from "./aboutui.ts";
import { byClock, feet, headOf, offClock } from "./actors.ts";
import type { CampScene } from "./campscene.ts";
import { openCollection } from "./collection.ts";
import type { Visit } from "./doors.ts";
import { seen } from "./draw.ts";
import { cheered } from "./events.ts";
import { clearFx } from "./fx.ts";
import { type Actor, G, type Going, hooks, type PanelId, SEED, show, toPage } from "./game.ts";
import type { GameId } from "./games.ts";
import type { Grove } from "./grovescene.ts";
import { guideNow } from "./guide.ts";
import { closePanel } from "./hud.ts";
import { again, town as kept } from "./leaf.ts";
import { emote, leafNow, liveHandles, livePlayers } from "./players.ts";
import { mayAct } from "./screen.ts";
import type { Stood } from "./stage.ts";
import { crabs, flown, hung, lastTouches, placeCrabs, table } from "./town.ts";
import type { Town } from "./townscene.ts";
import { dismissArrival, openPanel } from "./ui.ts";
import { members, spotsNow, stepVisitors } from "./visitors.ts";

declare global {
  interface Window {
    town?: Outside;
  }
}

export interface Outside {
  skip: (seconds: number) => void;
  enter: () => void;
  about: () => void;
  found: Town["handles"]["found"];
  open: (id: PanelId) => void;
  close: () => void;
  visit: (id: PlaceId) => void;
  tp: (x: number, y: number) => void;
  walk: (x: number, y: number) => void;
  tap: (x: number, y: number) => void;
  page: (x: number, y: number) => Pt;
  prompt: () => Pt | null;
  who: () => { name: string; x: number; y: number; doing: string }[];
  visitors: () => { name: string; x: number; y: number }[];
  drawn: Town["handles"]["drawn"];
  me: () => Pt;
  /** What the guide is doing, where it is and what it is saying. */
  guide: () => ReturnType<typeof guideNow>;
  lost: () => Pt;
  bench: () => number;
  inside: (id: GameId) => void;
  door: () => "town" | "closing in" | ReturnType<Visit["state"]>;
  mayAct: () => boolean;
  leave: () => void;
  hold: (on: boolean) => void;
  purse: () => { leaf: number; coins: number };
  kept: () => unknown;
  again: () => Promise<void>;
  where: () => { where: "town" | "camp" | "grove"; dark: number };
  camp: CampScene["handles"] & { go: (of?: string) => void };
  grove: Grove["handles"] & { go: () => void };
  collection: () => void;
  /** Opens Critters over the town. */
  critters: () => void;
  players: Town["handles"]["players"];
  told: Town["handles"]["told"];
  link: Town["handles"]["link"];
  emote: Town["handles"]["emote"];
  /** Records where each drawn frame put the world and the player, in canvas pixels. */
  track: (on: boolean) => void;
  /** The frames recorded since `track(true)`: `[t, camX, camY, youX, youY]` after each other. */
  tracked: () => { z: number; dpr: number; frames: number[] };
  /** Walks right for `walk` seconds and stands for `rest`, at `hz` frames a second, off the clock: the
   * player's x and how far the camera is from where it aims (world pixels), after each frame. */
  follow: (hz: number, walk: number, rest: number) => { x: number[]; lag: number[] };
  /** Holds the town still at the player's spot, the game clock `t` and Leaf's clock `now`, for a picture. */
  pose: (x: number, y: number, t: number, now: number) => void;
  /** A hash of every `tile`-pixel square of the canvas as it is now. */
  picture: (tile: number) => { w: number; h: number; hashes: number[] };
  /** Over the next `frames` frames, how many drew a picture that differs from the frame before, and where. */
  changes: (frames: number) => Promise<{
    frames: number;
    changed: number;
    pixels: { median: number; of: number };
    often: number[][];
  }>;
}

interface Lent {
  town: Town;
  camp: CampScene;
  grove: Grove;
  tick(dt: number, now?: number): void;
  draw(): void;
  step(dt: number): void;
  watch(fn: ((t: number) => void) | null): void;
  small(): HTMLCanvasElement | null;
  snap(): void;
  stood(): Stood;
  readonly hold: (on: boolean) => void;
  readonly tap: (x: number, y: number) => void;
  go(where: Going): void;
  critters(): void;
}

const TRACKED = 5;
const key = (type: string): boolean =>
  dispatchEvent(new KeyboardEvent(type, { code: "ArrowRight", key: "ArrowRight" }));
const track = { frames: new Float64Array(TRACKED * 8192), n: 0 };

function hashTiles(d: Uint8ClampedArray, w: number, h: number, tile: number): number[] {
  const out: number[] = [];
  for (let ty = 0; ty < h; ty += tile)
    for (let tx = 0; tx < w; tx += tile) {
      let k = 0x811c9dc5;
      for (let y = ty; y < Math.min(h, ty + tile); y++)
        for (let x = tx * 4; x < Math.min(w, tx + tile) * 4; x++)
          k = Math.imul(k ^ (d[y * w * 4 + x] ?? 0), 0x01000193);
      out.push(k >>> 0);
    }
  return out;
}

const TILE = 16;

/** How many pixels differ between two pictures, each counted into its 16-pixel square in `tiles`. */
function changedPixels(a: Uint8ClampedArray, b: Uint8ClampedArray, w: number, tiles: Uint16Array): number {
  const across = Math.ceil(w / TILE);
  const touched = new Uint8Array(tiles.length);
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2]) continue;
    n++;
    touched[Math.floor(i / 4 / w / TILE) * across + Math.floor(((i / 4) % w) / TILE)] = 1;
  }
  for (let k = 0; k < tiles.length; k++) tiles[k] = (tiles[k] ?? 0) + (touched[k] ?? 0);
  return n;
}

function lookCloser(o: Lent): Pick<Outside, "track" | "tracked" | "follow" | "pose" | "picture" | "changes"> {
  return {
    track(on) {
      if (on) track.n = 0;
      o.watch(
        on
          ? (t) => {
              if (track.n + TRACKED > track.frames.length) return;
              track.frames.set([t, seen.camX, seen.camY, seen.youX, seen.youY], track.n);
              track.n += TRACKED;
            }
          : null,
      );
    },
    tracked: () => ({ z: G.view.z, dpr: G.view.dpr, frames: [...track.frames.subarray(0, track.n)] }),
    follow(hz, walk, rest) {
      const p = G.player;
      const out = { x: [] as number[], lag: [] as number[] };
      if (!p) return out;
      key("keydown");
      const frames = Math.round((walk + rest) * hz);
      for (let i = 0; i < frames; i++) {
        if (i === Math.round(walk * hz)) key("keyup");
        o.step(1 / hz);
        out.x.push(p.x);
        out.lag.push(p.x - G.view.w / 2 - G.cam.x);
      }
      key("keyup");
      return out;
    },
    pose(x, y, t, now) {
      o.hold(true);
      o.town.handles.tp(x, y);
      let quiet = now;
      while (FOLK.some((f) => folkAt(SEED, f, quiet).say !== null)) quiet += 250;
      // Ten seconds for what the page's opening and the move stirred to settle: visitors walking to their spots,
      // lamps brushed past, greetings, names.
      for (let i = 0; i < 300; i++) o.tick(1 / 30, quiet);
      for (const a of [G.player, G.cinfy, ...G.folk, ...G.visitors]) if (a) a.say = "";
      clearFx();
      G.t = t;
      o.tick(0, quiet);
      o.snap();
      o.draw();
    },
    picture(tile) {
      const c = document.querySelector<HTMLCanvasElement>("#view");
      const g = c?.getContext("2d");
      if (!c || !g) return { w: 0, h: 0, hashes: [] };
      return {
        w: c.width,
        h: c.height,
        hashes: hashTiles(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, tile),
      };
    },
    changes(frames) {
      return new Promise((done) => {
        let was: Uint8ClampedArray | null = null;
        let tiles = new Uint16Array(0);
        const counts: number[] = [];
        o.watch(() => {
          const c = o.small();
          const g = c?.getContext("2d");
          if (!c || !g) return;
          const now = g.getImageData(0, 0, c.width, c.height).data;
          if (tiles.length === 0) tiles = new Uint16Array(Math.ceil(c.width / TILE) * Math.ceil(c.height / TILE));
          if (was && was.length === now.length) counts.push(changedPixels(was, now, c.width, tiles));
          was = now;
          if (counts.length < frames) return;
          o.watch(null);
          const across = Math.ceil(c.width / TILE);
          const sorted = counts.toSorted((m, n) => m - n);
          done({
            frames: counts.length,
            changed: counts.filter((n) => n > 0).length,
            pixels: { median: sorted[Math.floor(sorted.length / 2)] ?? 0, of: c.width * c.height },
            often: [...tiles].flatMap((n, k) =>
              n * 2 > counts.length
                ? [[(k % across) * TILE + Math.round(G.cam.x), Math.floor(k / across) * TILE + Math.round(G.cam.y), n]]
                : [],
            ),
          });
        });
      });
    },
  };
}

export function lookFromOutside(o: Lent): void {
  window.town = {
    ...lookCloser(o),
    ...o.town.handles,
    skip(seconds) {
      for (let i = 0; i < seconds * 30 && o.stood().at !== "inside"; i++) o.tick(1 / 30);
      o.snap();
    },
    page(x, y) {
      return toPage(x, y);
    },
    prompt: () => (show.sign ? toPage(show.sign.x + show.sign.w / 2, show.sign.y + show.sign.h / 2) : null),
    bench() {
      const t0 = performance.now();
      for (let i = 0; i < 100; i++) {
        o.tick(1 / 60);
        o.draw();
      }
      return (performance.now() - t0) / 100;
    },
    door() {
      const s = o.stood();
      return s.at === "inside" ? s.visit.state() : s.at === "closing" ? "closing in" : "town";
    },
    mayAct: () => G.home && mayAct(o.stood()),
    leave() {
      const s = o.stood();
      if (s.at === "closing" || s.at === "inside") s.visit.leave();
    },
    hold: o.hold,
    purse: () => ({ ...balance() }),
    again,
    where: () => ({ where: G.where, dark: Math.round(G.dark * 100) / 100 }),
    tap: o.tap,
    camp: {
      ...o.camp.handles,
      go(of) {
        o.go(of === undefined ? { to: "camp" } : { to: "camp", of });
      },
    },
    grove: {
      ...o.grove.handles,
      go() {
        o.go({ to: "grove" });
      },
    },
    collection: openCollection,
    critters: () => o.critters(),
    me: (): Pt => (G.player ? { x: Math.round(G.player.x), y: Math.round(G.player.y) } : { x: 0, y: 0 }),
    guide: guideNow,
  };
}

export interface TownHandles {
  enter(): void;
  about(): void;
  found(): { name: string; glide: boolean; left: number } | null;
  open(id: PanelId): void;
  close(): void;
  visit(id: PlaceId): void;
  inside(id: GameId): void;
  tp(x: number, y: number): void;
  walk(x: number, y: number): void;
  who(): { name: string; x: number; y: number; doing: string }[];
  crabs(): { n: number; x: number; y: number; gone: boolean }[];
  visitors(): ReturnType<typeof members>;
  spots(): ReturnType<typeof spotsNow>;
  board(): { on: readonly number[]; played: boolean };
  moments(): { lanterns: number; banner: string | null; cheered: { what: string; at: number }[] };
  drawn(): { id: string; name: string; x: number; y: number; tall: number; seated: boolean; alpha: number }[];
  me(): Pt;
  lost(): Pt;
  kept(): unknown;
  players: (typeof liveHandles)["players"];
  told: (typeof liveHandles)["told"];
  touches(): { name: string; own: boolean }[];
  link: (typeof liveHandles)["link"];
  emote(kind: Emote): void;
}

interface TownLent {
  readonly player: Actor;
  readonly cinfy: Actor;
  readonly visit: (id: PlaceId) => void;
  halt(): void;
  putAt(x: number, y: number): void;
  walk(x: number, y: number): void;
  snap(): void;
  everyone(): Actor[];
}

export function townHandles(t: TownLent): TownHandles {
  return {
    enter() {
      dismissArrival();
    },
    about() {
      openAbout();
    },
    found() {
      const f = show.found;
      return f ? { name: f.a.who.name, glide: f.glide === true, left: Math.round((f.until - G.t) * 10) / 10 } : null;
    },
    open: openPanel,
    close: closePanel,
    visit: t.visit,
    inside(id) {
      hooks.go({ to: "game", game: id });
    },
    tp(x, y) {
      t.halt();
      t.putAt(x, y);
      t.snap();
    },
    walk(x, y) {
      t.walk(x, y);
    },
    who() {
      G.now = leafNow();
      return [t.cinfy, ...G.folk].map((a) => {
        if (!offClock.has(a)) byClock(a);
        return { name: a.who.name, x: Math.round(a.x), y: Math.round(a.y), doing: a.doing };
      });
    },
    crabs() {
      G.now = leafNow();
      placeCrabs();
      return crabs.map((c) => ({ n: c.n, x: Math.round(c.x), y: Math.round(c.y), gone: c.bolt > 0 }));
    },
    visitors() {
      G.now = leafNow();
      stepVisitors(0, [t.player, ...livePlayers(), ...G.folk]);
      return members();
    },
    spots: spotsNow,
    board() {
      G.now = leafNow();
      return { on: table.played ? boardAt(SEED, G.now).on : SET_OUT, played: table.played };
    },
    moments() {
      G.now = leafNow();
      return { lanterns: hung(), banner: flown()?.land ?? null, cheered: [...cheered] };
    },
    drawn: () =>
      t
        .everyone()
        .flatMap((a) =>
          a.away || a.alpha <= 0.02
            ? []
            : [{ id: a.id, name: a.who.name, ...feet(a), tall: headOf(a), seated: a.seat !== null, alpha: a.alpha }],
        ),
    me() {
      return { x: Math.round(t.player.x), y: Math.round(t.player.y) };
    },
    lost() {
      const c = crabs.find((k) => k.lost);
      return c ? { x: Math.round(c.x), y: Math.round(c.y) } : { x: 0, y: 0 };
    },
    kept: () => kept(),
    players: liveHandles.players,
    told: liveHandles.told,
    touches: () => [...lastTouches],
    link: liveHandles.link,
    emote,
  };
}
