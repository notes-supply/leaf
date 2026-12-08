import type { Emote } from "@sequoia-leaf/kit/emotes.ts";
import { balance } from "@sequoia-leaf/kit/purse.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { boardAt, SET_OUT } from "@sequoia-leaf/town/clock.ts";
import type { PlaceId } from "@sequoia-leaf/town/map/rows.ts";

import { openAbout } from "./aboutui.ts";
import { byClock, feet, headOf } from "./actors.ts";
import type { CampScene } from "./campscene.ts";
import type { Visit } from "./doors.ts";
import { cheered } from "./events.ts";
import { type Actor, G, type Going, hooks, type PanelId, SEED, show, toPage } from "./game.ts";
import type { GameId } from "./games.ts";
import type { Grove } from "./grovescene.ts";
import { closePanel } from "./hud.ts";
import { again, town as kept } from "./leaf.ts";
import { emote, leafNow, liveHandles, livePlayers } from "./players.ts";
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
  lost: () => Pt;
  bench: () => number;
  inside: (id: GameId) => void;
  door: () => "town" | "closing in" | ReturnType<Visit["state"]>;
  leave: () => void;
  hold: (on: boolean) => void;
  purse: () => { leaf: number; coins: number };
  kept: () => unknown;
  again: () => Promise<void>;
  where: () => { where: "town" | "camp" | "grove"; dark: number };
  camp: CampScene["handles"] & { go: (of?: string) => void };
  grove: Grove["handles"] & { go: () => void };
  players: Town["handles"]["players"];
  told: Town["handles"]["told"];
  link: Town["handles"]["link"];
  emote: Town["handles"]["emote"];
}

export interface Lent {
  town: Town;
  camp: CampScene;
  grove: Grove;
  tick(dt: number): void;
  draw(): void;
  snap(): void;
  stood(): Stood;
  readonly hold: (on: boolean) => void;
  readonly tap: (x: number, y: number) => void;
  go(where: Going): void;
}

export function lookFromOutside(o: Lent): void {
  window.town = {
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
    me: (): Pt => (G.player ? { x: Math.round(G.player.x), y: Math.round(G.player.y) } : { x: 0, y: 0 }),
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

export interface TownLent {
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
        byClock(a);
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
