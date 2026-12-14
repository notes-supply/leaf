import { campRoom, parsePlayerId } from "@sequoia-leaf/core";
import { type Emote, isEmote } from "@sequoia-leaf/kit/emotes.ts";
import {
  Flag,
  type LiveEars,
  type LiveMember,
  type LiveStatus,
  type Motion,
  REJOIN_FOR,
  type RoomState,
  type Step,
} from "@sequoia-leaf/kit/realtime.ts";
import type { Dir } from "@sequoia-leaf/kit/skin.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { ROOM } from "./game.ts";
import type { Place } from "./screen.ts";

export type LiveAt = { readonly at: "room"; readonly room: string } | { readonly at: "away" } | { readonly at: "shut" };

export function liveAt(place: Place | null, owner: string): LiveAt {
  if (place === null) return { at: "shut" };
  const camp = parsePlayerId(owner);
  if (place === "town") return { at: "room", room: ROOM };
  return place === "camp" && camp !== undefined ? { at: "room", room: campRoom(camp) } : { at: "away" };
}

export const sameLive = (a: LiveAt, b: LiveAt): boolean =>
  a.at === "room" && b.at === "room" ? a.room === b.room : a.at === b.at;

export const Pose = { Foot: 0, Sitting: 1 } as const;

// In seconds.
export const FADE = 0.3;

// In seconds.
export const NAMED_FOR = 3;

export { REJOIN_FOR };

export interface Placed {
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  seat: { x: number; y: number; dir: Dir } | null;
}

export function stepOf(a: Placed, was: Pt | null, dt: number): Step {
  if (a.seat) return { x: a.seat.x, y: a.seat.y, vx: 0, vy: 0, facing: a.seat.dir, pose: Pose.Sitting, flags: 0 };
  const going = a.moving && was !== null && dt > 0;
  return {
    x: a.x,
    y: a.y,
    vx: going ? (a.x - was.x) / dt : 0,
    vy: going ? (a.y - was.y) / dt : 0,
    facing: a.dir,
    pose: Pose.Foot,
    flags: a.moving ? Flag.Moving : 0,
  };
}

export interface Figure {
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  walked: number;
  seated: boolean;
  alpha: number;
  jump: number | null;
  gone: boolean;
}

export const newFigure = (): Figure => ({
  x: 0,
  y: 0,
  dir: 0,
  moving: false,
  walked: 0,
  seated: false,
  alpha: 0,
  jump: null,
  gone: false,
});

const DIRS: readonly Dir[] = [0, 1, 2, 3];
export const dirOf = (facing: number, or: Dir): Dir => DIRS.find((d) => d === facing) ?? or;

export function follow(f: Figure, m: Motion | null, dt: number): "first" | "jump" | null {
  if (f.gone) {
    f.alpha = Math.max(0, f.alpha - dt / FADE);
    f.moving = false;
    return null;
  }
  if (!m) {
    f.moving = false;
    if (f.jump !== null) f.alpha = Math.min(1, f.alpha + dt / FADE);
    return null;
  }
  const put = f.jump === null ? "first" : m.jump === f.jump ? null : "jump";
  const seated = m.pose === Pose.Sitting;
  const moving = !seated && (m.flags & Flag.Moving) !== 0;
  if (moving && put === null) {
    const pace = Math.hypot(m.vx, m.vy);
    f.walked += pace > 0 ? pace * dt : Math.hypot(m.x - f.x, m.y - f.y);
  }
  f.x = m.x;
  f.y = m.y;
  f.dir = dirOf(m.facing, f.dir);
  f.moving = moving;
  f.seated = seated;
  f.jump = m.jump;
  if (put !== "first") f.alpha = Math.min(1, f.alpha + dt / FADE);
  return put;
}

export const othersIn = (roster: ReadonlyMap<number, unknown>, you: number | null): number =>
  Math.max(0, roster.size - (you !== null && roster.has(you) ? 1 : 0));

export type LinkShown = "none" | "reconnecting" | "replaced" | "signedout";

// In milliseconds.
export const QUIET_FOR = 2000;

export function linkShown(state: RoomState | null): LinkShown {
  if (state?.at === "gone" && state.why !== "closed") return state.why;
  return state?.at === "down" && !state.restarting && state.ms >= QUIET_FOR ? "reconnecting" : "none";
}

export interface Fellow<T> {
  id: number;
  who: LiveMember;
  fig: Figure;
  own: T;
  awaited: number;
}

// The number of somebody awaited back in the room, which is nobody's: Leaf never numbers anybody 0.
export const NO_ID = 0;

export interface Heard<T> {
  emote(f: Fellow<T>, kind: Emote): void;
  touch(name: string): void;
  status(s: LiveStatus): void;
}

export class Company<T> {
  private readonly fellows = new Map<string, Fellow<T>>();
  private readonly make: (m: LiveMember) => T;
  private readonly heard: Heard<T>;
  private you: number | null = null;

  constructor(make: (m: LiveMember) => T, heard: Heard<T>) {
    this.make = make;
    this.heard = heard;
  }

  readonly ears: LiveEars = {
    welcome: (you, _room, roster, restarted) => {
      this.you = you;
      const here = new Set<string>();
      for (const m of roster) {
        if (m.id === you) continue;
        here.add(m.player);
        this.arrive(m);
      }
      for (const [player, f] of this.fellows) {
        if (here.has(player) || f.fig.gone) continue;
        if (restarted) {
          f.id = NO_ID;
          f.awaited = REJOIN_FOR;
        } else f.fig.gone = true;
      }
    },
    joined: (m) => {
      if (m.id !== this.you) this.arrive(m);
    },
    left: (id) => {
      const f = this.byId(id);
      if (f) f.fig.gone = true;
    },
    act: (id, kind, arg) => {
      const f = this.byId(id);
      if (kind === "emote" && isEmote(arg) && f && f.fig.alpha > 0) this.heard.emote(f, arg);
      else if (kind === "touch" && f) this.heard.touch(arg);
    },
    status: (s) => {
      this.heard.status(s);
    },
  };

  all(): Fellow<T>[] {
    return [...this.fellows.values()];
  }

  byId(id: number): Fellow<T> | undefined {
    return id === NO_ID ? undefined : this.all().find((f) => f.id === id && !f.fig.gone);
  }

  awaited(): Fellow<T>[] {
    return this.all().filter((f) => f.awaited > 0 && !f.fig.gone);
  }

  private arrive(m: LiveMember): void {
    const f = this.fellows.get(m.player);
    if (!f) {
      this.fellows.set(m.player, { id: m.id, who: m, fig: newFigure(), own: this.make(m), awaited: 0 });
      return;
    }
    if (f.fig.gone) f.fig = newFigure();
    f.id = m.id;
    f.who = m;
    f.awaited = 0;
  }

  step(sample: (id: number) => Motion | null, dt: number): { came: Fellow<T>[]; went: Fellow<T>[] } {
    const came: Fellow<T>[] = [];
    const went: Fellow<T>[] = [];
    for (const [player, f] of this.fellows) {
      if (f.awaited > 0) {
        f.awaited = Math.max(0, f.awaited - dt);
        if (f.awaited === 0) f.fig.gone = true;
      }
      if (follow(f.fig, f.fig.gone || f.id === NO_ID ? null : sample(f.id), dt) === "first") came.push(f);
      if (f.fig.gone && f.fig.alpha <= 0) {
        this.fellows.delete(player);
        went.push(f);
      }
    }
    return { came, went };
  }

  goAll(): void {
    for (const f of this.fellows.values()) f.fig.gone = true;
  }

  clear(): Fellow<T>[] {
    const all = this.all();
    this.fellows.clear();
    this.you = null;
    return all;
  }
}
