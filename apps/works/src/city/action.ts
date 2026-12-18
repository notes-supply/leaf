import { arms, fighting, lining, type Outfit, quarry, type Weapon } from "@sequoia-leaf/core/field.ts";
import { type Dir, POSE } from "@sequoia-leaf/core/poses.ts";
import {
  type Creature,
  flight,
  type Guard,
  type Hit,
  type Projectile,
  reaches,
  rolling,
  swept,
  type Tell,
} from "@sequoia-leaf/country/city/combat.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { BARK, CORAL, CREAM, GOLD, INK, PAPER, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { write } from "@sequoia-leaf/kit/text.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { glint } from "../art/outfit.ts";
import { type Sprite, STEEL } from "../art/pal.ts";
import { specimen } from "./clearing.ts";
import { weapon } from "./equipment.ts";
import { animal, animalFrame } from "./fauna.ts";
import type { Surface, Window } from "./street.ts";

export type Put = (s: Sprite, x: number, y: number, a?: number, scale?: number) => void;
const tau = Math.PI * 2;
const clip = (u: number) => Math.min(1, Math.max(0, u));
const numbers = new Map<string, Sprite>();
const warnings = new Map<number, { start: number; s: Sprite }>();
const coats = new WeakMap<HTMLCanvasElement, Sprite>();
const dot = (p: Surface, v: Window, x: number, y: number, w: number, h: number, c: string, a = 1) => {
  p.rect(
    Math.round((x - v.left) * v.k),
    Math.round((y - v.top) * v.k),
    Math.max(1, Math.round(w * v.k)),
    Math.max(1, Math.round(h * v.k)),
    c,
    a,
  );
};
/** Draw only the flight Leaf reported. A short tail follows the tangent.
 * Stones arc over the ground, arrows carry feathers and powered shots
 * carry a wake in their own material. */
export function drawShot(round: Projectile, p: Surface, v: Window, now: number) {
  const shot = arms[round.weapon].shot;
  if (!shot) return;
  const { x, y: feet, angle, born, at, end, id } = round;
  const age = Math.max(0, now - born);
  const clipTime = clip((now - at) / 235);
  const faded = end ? 1 - clipTime : 1;
  if (faded <= 0) return;
  const { style, speed, burst } = shot;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const hue = glint(round.weapon);
  const lift =
    style === "stone" || style === "ember"
      ? Math.sin(clip((age * speed) / 1000 / arms[round.weapon].reach) * Math.PI) * 10
      : 0;
  const y = feet - 8 - lift;
  const still = lessMotion();
  const tiny = style === "pellet" || style === "round";
  const warm = style === "ember" || style === "nova" || style === "plasma";
  const dotAt = (along: number, side: number, w: number, h: number, colour: string, alpha = 1) =>
    dot(p, v, x + c * along - s * side - w / 2, y + s * along + c * side - h / 2, w, h, colour, alpha * faded);
  if (end) {
    if (still) {
      dotAt(0, 0, 4, 4, hue);
      return;
    }
    const r = (burst ?? (end === "hit" ? 9 : 6)) * Math.sqrt(clipTime);
    const n = burst ? 27 : tiny ? 3 : 7;
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n + id * 0.9;
      const d = r * (burst ? 1 : 0.7 + 0.3 * Math.sin(i * 42));
      dotAt(
        Math.cos(a) * d,
        Math.sin(a) * d + (burst ? 0 : clipTime * clipTime * 4),
        burst ? 3 : 2,
        2,
        i % 3 ? hue : CREAM,
      );
    }
    return;
  }
  dot(p, v, x - 2, feet, 4, 1, INK, 0.42);
  if (style === "arrow") {
    for (let i = 0; i < 11; i++) dotAt(-i, 0, 2, 2, i === 0 ? CREAM : i < 3 ? STEEL[2] : BARK[3]);
    for (const n of [-1, 1]) for (let i = 0; i < 3; i++) dotAt(-8 - i, i * n, 2, 1, CORAL);
  } else if (style === "stone") {
    dotAt(0, 0, 5, 5, INK);
    dotAt(0, 0, 4, 4, STEEL[2]);
    dotAt(0, -1, 2, 1, CREAM);
  } else if (style === "wave") {
    for (let i = -9; i <= 9; i++) {
      dotAt(-i * i * 0.09, i * 1.6, 3, 3, hue);
      dotAt(-i * i * 0.09 + 1, i * 1.6, 2, 2, CREAM);
    }
  } else {
    const tail = Math.min(
      (age * speed) / 1000,
      style === "rail" ? 38 : style === "rifle" ? 24 : warm ? 17 : tiny ? 5 : 12,
    );
    if (!still)
      for (let i = 1; i < tail; i += 1.35) {
        const size = warm ? Math.max(1, Math.round((1 - i / tail) * shot.radius)) : 2;
        const drift = style === "arc" ? Math.sin(i * 5 + id) * 2 : warm ? Math.sin(i * 0.54 + age / 45) * 1.3 : 0;
        dotAt(-i, drift, size, size, i < 5 ? CREAM : hue, 1 - i / tail);
      }
    const width = warm ? shot.radius : tiny ? 3 : 4;
    dotAt(0, 0, width + 2, width + 2, hue, 0.45);
    dotAt(0, 0, width, width, hue);
    dotAt(0, 0, Math.ceil(width * 0.6), Math.ceil(width * 0.6), CREAM);
    if (warm && !still)
      for (let i = 0; i < 3; i++) {
        const a = age / 74 + (i * tau) / 3 + id;
        dotAt(width * Math.cos(a), width * Math.sin(a), 2, 2, i ? hue : CREAM);
      }
  }
}

export const beastShadow = () => {
  const { c, g } = makeCanvas(40, 14);
  ell(g, 20, 7, 19, 6, "#2115215e");
  ell(g, 20, 7, 15, 4, "#21152166");
  return { c, ax: 20, ay: 7 };
};

/** The footprint on the ground is stamped from the very predicate Leaf uses
 * for damage. Only the pulse and the moving leading edge are animated. */
function warning(m: Creature, t: Tell): Sprite {
  const kept = warnings.get(m.id);
  if (kept?.start === t.start) return kept.s;
  const r = t.radius + 2,
    travel = swept(t);
  const x0 = travel ? Math.round(t.from.x - t.x) : 0,
    y0 = travel ? Math.round(t.from.y - t.y) : 0;
  const ax = r - Math.min(0, x0),
    ay = r - Math.min(0, y0);
  const { c, g } = makeCanvas(r * 2 + Math.abs(x0) + 1, r * 2 + Math.abs(y0) + 1);
  const pixels = g.createImageData(c.width, c.height);
  const border = [255, 153, 95, 255],
    hatch = [233, 124, 101, 101],
    wash = [194, 55, 88, 89];
  const point = { x: 0, y: 0 };
  const inside = { ...t, radius: t.radius - 2, inner: t.inner ? t.inner + 2 : 0 };
  for (let y = 0; y < c.height; y++) {
    point.y = y - ay + t.y;
    for (let x = 0; x < c.width; x++) {
      point.x = x - ax + t.x;
      if (!reaches(t, point)) continue;
      const ink = !reaches(inside, point) ? border : (x + y) % 8 < 2 ? hatch : (x + y) % 2 === 0 ? wash : null;
      if (ink) pixels.data.set(ink, (y * c.width + x) * 4);
    }
  }
  g.putImageData(pixels, 0, 0);
  const s = { c, ax, ay };
  warnings.set(m.id, { start: t.start, s });
  return s;
}
export function paintTell(m: Creature, p: Surface, v: Window, put: Put, now: number) {
  const t = m.tell;
  if (!t) return;
  const u = clip((now - t.start) / (t.impact - t.start)),
    after = clip((now - t.end) / 200);
  const alpha = (0.68 + 0.29 * u + 0.1 * Math.sin(u * 19)) * (1 - after);
  put(warning(m, t), t.x, t.y, alpha);
  if (now > t.end + 200) return;
  if (swept(t)) {
    const angle = Math.atan2(t.y - t.from.y, t.x - t.from.x);
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    const d = Math.hypot(t.x - t.from.x, t.y - t.from.y);
    for (let i = 0; i < 3; i++) {
      const s = d * ((u * 2 + i / 3) % 1);
      const x = t.from.x + dx * s,
        y = t.from.y + dy * s;
      for (let j = -4; j <= 4; j++)
        dot(p, v, x - dy * j - dx * Math.abs(j), y + dx * j - dy * Math.abs(j), 2, 2, u > 0.8 ? CREAM : CORAL, alpha);
    }
  } else {
    const r = t.inner + (t.radius - t.inner) * u;
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * tau + u * 1.1;
      dot(p, v, t.x + Math.cos(a) * r, t.y + Math.sin(a) * r, 2, 2, u > 0.8 ? CREAM : GOLD[1], alpha);
    }
  }
  if (now >= t.impact && now < t.end) {
    if (t.shape === "shot") {
      for (let i = 8; i >= 0; i--) {
        const at = flight(t, now - i * 13);
        const r = i > 2 ? 2 : 4;
        dot(p, v, at.x - r, at.y - r - 8, 2 * r, 2 * r, i < 2 ? GOLD[1] : CORAL, 1 - i / 9);
        if (i === 0) dot(p, v, at.x - 2, at.y - 10, 4, 4, CREAM, 1);
      }
      return;
    }
    // The hooves throw dirt behind them. The burst belongs where they land.
    const dx = t.x - t.from.x,
      dy = t.y - t.from.y;
    const run = (now - t.impact) / (t.end - t.impact);
    for (let i = 0; i < 12; i++) {
      const step = i / 12,
        age = run - step;
      if (age < 0 || age > 0.6) continue;
      const kick = (i % 2 ? 1 : -1) * (0.03 + age * 0.19);
      dot(
        p,
        v,
        t.from.x + dx * step - dy * kick,
        t.from.y + dy * step + dx * kick - Math.sin(age * 5) * 5,
        2,
        2,
        i % 3 ? PAPER[0] : GOLD[2],
        0.9 - age * 1.5,
      );
    }
  }
  if (now >= t.end) {
    for (let i = 0; i < 18; i++) {
      const a = (tau * i) / 18;
      const r = t.radius * (0.62 + after * 0.55);
      dot(
        p,
        v,
        t.x + Math.cos(a) * r,
        t.y + Math.sin(a) * r - 7 * Math.sin(Math.PI * after),
        2,
        2,
        i % 2 ? GOLD[2] : CREAM,
        1 - after,
      );
    }
  }
}

function floating(key: string, colour: string) {
  const had = numbers.get(key);
  if (had) return had;
  const { c, g } = makeCanvas(34, 14);
  const x = 17 - Math.floor(key.length * 3);
  for (const [dx, dy] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ] as const)
    write(g, key, x + dx, 2 + dy, { colour: INK });
  write(g, key, x, 2, { colour });
  const n = { c, ax: 17, ay: 12 };
  numbers.set(key, n);
  return n;
}
export function flash(s: Sprite): Sprite {
  const had = coats.get(s.c);
  if (had) return had;
  const { c, g } = makeCanvas(s.c.width, s.c.height);
  g.drawImage(s.c, 0, 0);
  g.globalCompositeOperation = "source-in";
  R(g, 0, 0, c.width, c.height, CREAM);
  const fresh = { ...s, c };
  coats.set(s.c, fresh);
  return fresh;
}
function impact(
  p: Surface,
  v: Window,
  put: Put,
  now: number,
  x: number,
  y: number,
  h: number,
  hit: Hit | undefined,
  own = false,
) {
  if (!hit) return;
  const age = now - hit.at;
  if (age < 0 || age > 650) return;
  const u = clip(age / 330);
  if (u < 1)
    for (let i = 0; i < 10; i++) {
      const a = (hit.at % 13) + (tau * i) / 10;
      const d = (1 - (1 - u) ** 3) * (14 + 4 * (i % 4));
      const s = i % 2 ? 2 : 1;
      dot(
        p,
        v,
        x + Math.cos(a) * d,
        y - h / 2 + Math.sin(a) * d * 0.67 + 10 * u * u,
        s,
        s,
        i % 3 === 0 ? CREAM : own ? CORAL : GOLD[1],
        1 - u,
      );
    }
  if (v.k >= 0.65)
    put(
      floating((own ? "-" : "") + hit.loss, own ? "#ff927b" : GOLD[2]),
      x + 6 * Math.sin(u * 2),
      y - h - 8 - 12 * clip(age / 400),
      clip((650 - age) / 240),
    );
}
function health(p: Surface, v: Window, x: number, y: number, n: number, of: number, red: boolean) {
  if (v.k < 0.7) return;
  dot(p, v, x - 15, y, 30, 4, INK);
  dot(p, v, x - 14, y + 1, 28, 2, "#583343");
  if (n > 0) dot(p, v, x - 14, y + 1, Math.max(1, Math.round((28 * n) / of)), 2, red ? CORAL : GOLD[1]);
}
export function catchSample(
  m: Creature,
  put: Put,
  p: Surface,
  v: Window,
  now: number,
  x: number,
  y: number,
  rank: boolean,
) {
  if (!m.back) return;
  const age = now - m.back + fighting.return;
  if (age < 0 || age > 1700) return;
  const u = clip((age - 210) / 930);
  if (u < 1) {
    const t = u * u * (3 - 2 * u);
    const px = m.x + (x - m.x) * t,
      py = m.y - 12 + (y - m.y) * t - 39 * Math.sin(Math.PI * u);
    const alpha = clip(age / 190) * clip((1 - u) * 7);
    put(specimen(m.beast), px, py, alpha);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * tau + u * 4;
      dot(p, v, px + Math.cos(a) * 12, py + Math.sin(a) * 8, 1, 2, i % 2 ? GOLD[1] : CREAM, alpha);
    }
  }
  if (rank && age > 920) {
    const t = (age - 920) / 780;
    for (let i = 0; i < 16; i++) {
      const a = (tau * i) / 16,
        r = 8 + Math.sin(t * 2.2) * 18;
      const h = y - 14 + Math.sin(a) * r - 11 * t;
      const k = x + Math.cos(a) * r;
      dot(p, v, k - 1, h, 3, 1, GOLD[2], 1 - t);
      dot(p, v, k, h - 1, 1, 3, CREAM, 1 - t);
    }
  }
}
export function drawCreature(m: Creature, p: Surface, v: Window, put: Put, now: number, shade: Sprite) {
  const rule = quarry[m.beast];
  const h = rule.height;
  if (!m.life && m.back) {
    const age = now - (m.back - fighting.return);
    const u = clip(age / 520);
    if (u < 1)
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * tau,
          d = 4 + u * (16 + 3 * (i % 6));
        const x = m.x + Math.cos(a) * d,
          y = m.y - h * 0.35 + Math.sin(a) * d * 0.44 - 17 * Math.sin(u * Math.PI);
        dot(p, v, x, y, 2, i % 3 === 0 ? 3 : 2, i % 3 === 0 ? WATER[3] : i % 2 ? GOLD[2] : PAPER[0], 1 - u);
      }
    impact(p, v, put, now, m.x, m.y, h, m.hit);
    return;
  }
  const t = m.tell,
    charging = !!t && now < t.impact;
  const age = m.hit ? now - m.hit.at : 1000;
  const recoil = age < 210 ? Math.sin(clip(age / 210) * Math.PI) * 3 : 0;
  const shake = charging && t && t.impact - now < 305 ? Math.round(Math.sin(now / 19)) : 0;
  const x = m.x + shake - Math.cos(m.angle) * recoil;
  const y = m.y - recoil;
  const rushing = t?.shape === "lane" && now >= t.impact && now < t.end;
  const frame = rushing
    ? Math.floor(((now - t.impact) * 8) / (t.end - t.impact))
    : animalFrame(m.beast, now, m.moving, charging);
  const s = animal(m.beast, frame, Math.cos(m.angle) < 0, m.moving || rushing, charging);
  put(shade, m.x, m.y, 1, rule.shadow);
  put(s, x, y);
  if (age < 120) put(flash(s), x, y, clip(1 - age / 120) * 0.82);
  if (m.dazed && now < m.dazed)
    for (let i = 0; i < 3; i++) {
      const a = (i * tau) / 3 + now * 0.009;
      dot(p, v, m.x + Math.cos(a) * 11, m.y - h + Math.sin(a) * 3, 2, 2, GOLD[1]);
    }
  if (charging || m.life < rule.life) health(p, v, m.x, m.y - h - 6, m.life, rule.life, true);
  impact(p, v, put, now, x, y, h, m.hit);
}

/** The actual kit body moves through the arc. Shoulder, tool and trail each
 * have their own timing, with a short follow-through after contact. */
export function poseAt(dir: Dir, pose: number, gear: Outfit, guard: Guard | undefined, now: number) {
  const t = guard?.motion;
  let dx = 0,
    dy = 0,
    lift = 0,
    angle = dir === 1 ? -2.65 : -0.49,
    reach = 6;
  if (t?.kind === "roll") {
    const roll = rolling(t, now);
    const u = roll.u;
    dx = roll.dx;
    dy = roll.dy;
    lift = Math.sin(u * Math.PI) * 7;
    if (u < 1) pose = u < 0.8 ? POSE.air : POSE.breath;
  } else if (t) {
    const w = arms[gear.weapon];
    const wind = clip((now - t.at) / w.wind);
    const follow = clip((now - t.at - w.wind + 52) / 190);
    const hit = now - t.at - w.wind;
    const swing = clip((hit + 78) / 156);
    if (w.shot && !w.arc) {
      const kick =
        hit < 0
          ? 0
          : Math.sin(Math.PI * clip(hit / 142)) * (gear.weapon === "rail" || gear.weapon === "blunderbuss" ? 5 : 2.5);
      const back = lessMotion() ? 0 : kick;
      const facingLeft = Math.cos(t.angle) < 0;
      return {
        dx: -Math.cos(t.angle) * back,
        dy: -Math.sin(t.angle) * back,
        lift: 0,
        angle: t.angle + (facingLeft ? 1 : -1) * (-0.49 * (1 - wind) + 0.063 * back),
        reach: 5 + wind * 2 - back * 0.4,
        pose: hit < 100 ? POSE.breath : pose,
      };
    }
    const thrust = gear.weapon === "pike";
    const lunge = -2 * wind + (thrust ? 9 : 5) * Math.sin(follow * Math.PI);
    dx = Math.cos(t.angle) * lunge;
    dy = Math.sin(t.angle) * lunge;
    angle = thrust ? t.angle : t.angle + (t.chain === 2 ? -1 : 1) * ((swing * 2 - 1) * w.arc - 0.44 * (1 - wind));
    reach = 4 + Math.sin(follow * Math.PI) * (thrust ? 11 : 6);
    if (hit < 160) pose = hit < -60 ? POSE.breath : t.chain === 2 ? POSE.runB : POSE.runA;
  }
  return { dx, dy, lift, pose, angle, reach };
}
export function hand(
  put: Put,
  p: Surface,
  v: Window,
  now: number,
  x: number,
  y: number,
  gear: Outfit,
  guard: Guard | undefined,
  pose: ReturnType<typeof poseAt>,
  armed: boolean,
  own: boolean,
) {
  const t = guard?.motion;
  const px = x + pose.dx,
    py = y + pose.dy - pose.lift;
  if (armed && t?.kind !== "roll") {
    if (gear.weapon !== "hands" || t)
      put(
        weapon(gear.weapon, pose.angle),
        px + Math.cos(pose.angle) * pose.reach,
        py - 7 + Math.sin(pose.angle) * pose.reach,
      );
    if (t) {
      const arm = arms[gear.weapon];
      if (arm.arc) swipe(p, v, gear.weapon, x, y, t.angle, now - t.at, t.chain === 2);
      else {
        const ms = now - t.at - arm.wind;
        const axis = pose.angle;
        const size = pose.reach + (gear.weapon === "bow" ? 5 : gear.weapon === "pistol" ? 8 : 11);
        const x0 = px + Math.cos(axis) * size,
          y0 = py - 7 + Math.sin(axis) * size;
        const ink = glint(gear.weapon);
        if (ms < 0 && arm.wind > 220) {
          const c = clip(1 + ms / arm.wind);
          dot(p, v, x0 - 1, y0 - 1, 2, 2, ink, c);
          if (!lessMotion())
            for (let i = 0; i < 4; i++) {
              const a = (i * tau) / 4 + c * 2;
              dot(p, v, x0 + Math.cos(a) * (1 - c) * 7, y0 + Math.sin(a) * (1 - c) * 7, 1, 1, i % 2 ? ink : CREAM, c);
            }
        }
        if (ms >= 0 && ms < 85 && !lessMotion() && gear.weapon !== "sling" && gear.weapon !== "bow") {
          const k = 1 - ms / 85;
          dot(p, v, x0 - 2, y0 - 2, 5, 5, ink, k);
          dot(p, v, x0 - 1, y0 - 1, 3, 3, CREAM, k);
        }
      }
    }
    if (t?.chain === 3 && gear.weapon === "hook") swipe(p, v, "hook", x, y + 3, t.angle, now - t.at - 55, true);
  }
  if (t?.kind === "roll") {
    const u = clip((now - t.at) / fighting.roll);
    for (let i = 0; i < 8; i++) {
      const a = t.angle + i * 3.84;
      dot(
        p,
        v,
        x - t.dx * (1 - i / 9) + Math.cos(a) * u * 9,
        y - t.dy * (1 - i / 9) + Math.sin(a) * u * 5 - 3 * u,
        2,
        1,
        PAPER[0],
        (1 - u) * 0.84,
      );
    }
  }
  if (guard?.evaded !== undefined) {
    const u = clip((now - guard.evaded) / 570);
    const shine = clip((1 - u) * 2);
    for (let i = 0; i < 9; i++) {
      const a = (i * tau) / 9 + u * 1.6;
      const d = 8 + Math.sin(u * Math.PI) * 9;
      dot(p, v, px + Math.cos(a) * d, py - 2 - 26 * u + Math.sin(a) * d * 0.42, 2, 2, i % 3 ? "#96dfc5" : CREAM, shine);
    }
    if (own && v.k >= 0.65) put(floating("Dodge", "#96dfc5"), px, py - 27 - u * 16, shine);
  }
  if (guard?.pvp && !own) health(p, v, px, py - 31, guard.life, lining[gear.coat].life, true);
  impact(p, v, put, now, x, y, 23, guard?.hit, true);
}

function swipe(
  p: Surface,
  v: Window,
  kind: Weapon,
  x: number,
  y: number,
  angle: number,
  age: number,
  reverse: boolean,
) {
  const w = arms[kind];
  const t = age - w.wind;
  if (t < -85 || t > 205) return;
  const a = clip((t + 85) / 170),
    fade = clip((205 - t) / 150);
  const shade = glint(kind);
  if (kind === "pike") {
    const n = w.reach * (0.25 + a * 0.75);
    for (let i = 0; i < 18; i++) {
      const d = n - i * 2;
      if (d < 9) break;
      dot(p, v, x + Math.cos(angle) * d, y - 7 + Math.sin(angle) * d, 3, 2, i < 3 ? CREAM : shade, (1 - i / 18) * fade);
    }
    return;
  }
  for (let i = 0; i < 46; i++) {
    const u = a - i / 76;
    if (u < 0) break;
    const axis = angle + (u * 2 - 1) * w.arc * (reverse ? -1 : 1);
    const d = w.reach * (0.78 + 0.16 * Math.sin(u * Math.PI));
    const alpha = (1 - i / 46) * fade;
    const px = x + Math.cos(axis) * d,
      py = y - 7 + Math.sin(axis) * d;
    dot(p, v, px, py, 2, 2, i < 10 ? CREAM : shade, alpha);
    if (i < 30) dot(p, v, px - Math.cos(axis) * 3, py - Math.sin(axis) * 3, 2, 2, shade, alpha * 0.53);
  }
}
