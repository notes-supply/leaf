import { floorAt } from "@sequoia-leaf/core/places.ts";
import type { Walk } from "@sequoia-leaf/country/city/walk.ts";
import { fighting, patterns, type VehicleId } from "@sequoia-leaf/factory/field.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { EARTH, GREEN, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { rgb } from "@sequoia-leaf/kit/pix.ts";
import { noise, sfx, tone, within } from "@sequoia-leaf/kit/sound.ts";
import { bridged, groundOf } from "@sequoia-leaf/world";

import { Dust } from "../figure/dust.ts";
import { onFlight } from "./stairs.ts";
import type { Surface, Window } from "./street.ts";

type GroundAt = (x: number, y: number) => number | undefined;
export function footing(byte: number | undefined) {
  if (byte === undefined) return null;
  const { ground, detail } = groundOf(byte);
  if (ground === "road") return bridged(detail) ? "wood" : "earth";
  if (ground === "stone" || ground === "rock") return "stone";
  if (ground === "sand") return "sand";
  if (ground === "marsh") return "reeds";
  if (ground === "clay" || ground === "lying") return "earth";
  if (ground === "water" || ground === "shallows") return null;
  return "grass";
}

const floor = {
  reeds: rgb(GREEN[3]),
  grass: rgb(GREEN[2]),
  earth: rgb(EARTH[1]),
  sand: rgb(PAPER[0]),
  wood: null,
  stone: null,
};

/** Feet hit the floor on the walker's stride. A roll only kicks up the spot it
 * left, once, on the same clock as its pose. The yard's particles land on their own row. */
export class Footsteps {
  readonly dust: Dust;
  readonly #ground: GroundAt;
  #left = false;
  #last = -1;
  #driving: VehicleId | null = null;
  #beat = 0;
  #bumps = 0;
  #landing = 1;
  #throttle = 0;
  constructor(ground: GroundAt) {
    this.#ground = (x, y) => ground(Math.floor(x / 16), Math.floor(y / 16));
    this.dust = new Dust((x, y) => {
      const kind = footing(this.#ground(x, y));
      return kind && floor[kind];
    });
  }
  step(w: Walk) {
    if (w.map || w.connecting || w.car?.driving) return;
    const { x, y } = w.body;
    const kind = w.room
      ? floorAt(w.room.use, w.floor).finish
        ? "stone"
        : "wood"
      : (footing(this.#ground(x, y)) ?? (w.streets.trails?.bed.covers(x / 16, y / 16) ? "wood" : null));
    this.#left = !this.#left;
    if (!kind || kind === "earth" || kind === "sand") {
      if (lessMotion()) sfx.step();
      else this.dust.footfall(w.body, false);
      return;
    }
    if (kind === "reeds" && !lessMotion()) this.dust.scatter(w.body, true);
    within("kit.steps", () => {
      if (kind === "reeds") {
        noise(0.115, this.#left ? 1180 : 940, { vol: 0.034, q: 1.4, slide: 0.36 });
        tone(264, 0.07, { vol: 0.012, at: 0.038, slide: 1.6 });
      } else if (kind === "wood") {
        tone(this.#left ? 147 : 133, 0.079, { vol: 0.022, type: "sine", slide: 0.68 });
        noise(0.048, 860, { vol: 0.024 });
      } else if (kind === "stone") {
        noise(0.043, this.#left ? 1580 : 1330, { vol: 0.031, q: 1.6 });
        noise(0.029, 680, { vol: 0.019, at: 0.026 });
      } else noise(0.094, this.#left ? 1800 : 1490, { vol: 0.021, q: 0.8, slide: 0.41 });
    });
  }
  #wheels(w: Walk, dt: number) {
    const c = w.car;
    if (w.connecting || w.map || w.room) {
      this.#driving = null;
      return;
    }
    if (!c?.driving) {
      if (this.#driving)
        within("kit.knocks", () => {
          noise(0.095, 880, { q: 1.9, vol: 0.043, slide: 0.48 });
          tone(155, 0.12, { type: "triangle", slide: 0.52, vol: 0.04, at: 0.064 });
        });
      this.#driving = null;
      return;
    }
    const { motion, engine: e } = patterns[c.model].vehicle;
    const throttle = Math.min(1, Math.abs(c.speed) / motion.road);
    if (c.model !== this.#driving) {
      this.#driving = c.model;
      this.#beat = 0.16;
      this.#bumps = w.drive.bumps;
      this.#throttle = throttle;
      within("kit.knocks", () => {
        noise(0.05, 1920, { q: 2.6, vol: 0.039 });
        tone(e.idle * 0.8, 0.21, { type: e.wave, slide: 1.8, vol: e.gain * 0.9, at: 0.03 });
      });
    }
    if (this.#bumps !== w.drive.bumps) {
      this.#bumps = w.drive.bumps;
      within("kit.knocks", () => {
        noise(0.11, 420, { vol: 0.047, slide: 0.46 });
        tone(110, 0.17, { slide: 0.43, vol: 0.062 });
      });
    }
    this.#beat -= dt;
    if (this.#beat > 0) return;
    const rev = e.idle + (e.rev - e.idle) * throttle;
    const before = e.idle + (e.rev - e.idle) * this.#throttle;
    this.#beat = 0.165 - 0.09 * throttle;
    this.#throttle = throttle;
    // Short, overlapping notes follow acceleration and die away on their
    // own, even when the game loses focus or someone parks between frames.
    within("kit.steps", () => {
      tone(before, this.#beat * 2.35, {
        type: e.wave,
        vol: e.gain * (0.24 + throttle * 0.56),
        slide: rev / before,
        attack: 0.024,
      });
      if (throttle > 0.15) noise(this.#beat * 1.6, 640 + throttle * 700, { q: 0.7, vol: 0.009 * throttle });
    });
  }
  tick(w: Walk, dt: number) {
    this.#wheels(w, dt);
    if (w.room && !w.map && !w.connecting && w.landing < this.#landing) {
      const low = Math.min(w.floor, w.fromFloor);
      onFlight(w.floor > w.fromFloor, floorAt(w.room.use, low).looseStep);
    }
    this.#landing = w.landing;
    this.dust.step(dt);
    const m = w.field?.self.motion;
    if (m?.kind !== "roll" || m.at === this.#last) return;
    this.#last = m.at;
    if (w.map || w.room || w.connecting || lessMotion() || (w.clock?.() ?? 0) * 1000 - m.at >= fighting.roll) return;
    this.dust.scatter({ x: w.body.x - m.dx, y: w.body.y - m.dy }, true);
  }
  draw(p: Surface, v: Window) {
    for (const b of this.dust.bits) {
      const size = Dust.sizeOf(b);
      const inset = (b.size - size) / 2;
      p.rect(
        Math.round((b.x + inset - v.left) * v.k),
        Math.round((b.y + inset - v.top) * v.k),
        Math.max(1, Math.round(size * v.k)),
        Math.max(1, Math.round(size * v.k)),
        b.colour,
      );
    }
  }
}
