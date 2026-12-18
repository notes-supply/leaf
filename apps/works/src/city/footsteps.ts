import type { Walk } from "@sequoia-leaf/country/city/walk.ts";
import { fighting } from "@sequoia-leaf/factory/field.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { EARTH, GREEN, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { rgb } from "@sequoia-leaf/kit/pix.ts";
import { noise, sfx, tone, within } from "@sequoia-leaf/kit/sound.ts";
import { bridged, groundOf } from "@sequoia-leaf/world";

import { Dust } from "../figure/dust.ts";
import type { Surface, Window } from "./street.ts";

type GroundAt = (x: number, y: number) => number | undefined;
export function footing(byte: number | undefined) {
  if (byte === undefined) return null;
  const { ground, detail } = groundOf(byte);
  if (ground === "road") return bridged(detail) ? "wood" : "earth";
  if (ground === "stone" || ground === "rock") return "stone";
  if (ground === "sand") return "sand";
  if (ground === "clay" || ground === "lying") return "earth";
  if (ground === "water" || ground === "shallows") return null;
  return "grass";
}

const floor = { grass: rgb(GREEN[2]), earth: rgb(EARTH[1]), sand: rgb(PAPER[0]), wood: null, stone: null };

/** Feet hit the floor on the walker's stride. A roll only kicks up the spot it
 * left, once, on the same clock as its pose. The yard's particles land on their own row. */
export class Footsteps {
  readonly dust: Dust;
  readonly #ground: GroundAt;
  #left = false;
  #last = -1;
  constructor(ground: GroundAt) {
    this.#ground = (x, y) => ground(Math.floor(x / 16), Math.floor(y / 16));
    this.dust = new Dust((x, y) => {
      const kind = footing(this.#ground(x, y));
      return kind && floor[kind];
    });
  }
  step(w: Walk) {
    if (w.map || w.connecting) return;
    const { x, y } = w.body;
    const kind = w.room ? "wood" : footing(this.#ground(x, y));
    this.#left = !this.#left;
    if (!kind || kind === "earth" || kind === "sand") {
      if (lessMotion()) sfx.step();
      else this.dust.footfall(w.body, false);
      return;
    }
    within("kit.steps", () => {
      if (kind === "wood") {
        tone(this.#left ? 147 : 133, 0.079, { vol: 0.022, type: "sine", slide: 0.68 });
        noise(0.048, 860, { vol: 0.024 });
      } else if (kind === "stone") {
        noise(0.043, this.#left ? 1580 : 1330, { vol: 0.031, q: 1.6 });
        noise(0.029, 680, { vol: 0.019, at: 0.026 });
      } else noise(0.094, this.#left ? 1800 : 1490, { vol: 0.021, q: 0.8, slide: 0.41 });
    });
  }
  tick(w: Walk, dt: number) {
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
