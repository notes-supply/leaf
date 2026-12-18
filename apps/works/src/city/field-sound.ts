import { arms, type Beast, fighting, type Weapon } from "@sequoia-leaf/core/field.ts";
import { apart, type Guard, type Notice } from "@sequoia-leaf/country/city/combat.ts";
import type { Walk } from "@sequoia-leaf/country/city/walk.ts";
import { noise, note, tone, within } from "@sequoia-leaf/kit/sound.ts";

type Cue =
  | Weapon
  | "roll"
  | "evade"
  | "third"
  | "hurt"
  | "hit"
  | "fall"
  | "offer"
  | "ready"
  | "go"
  | Notice["kind"]
  | `warn-${Beast}`
  | `rush-${Beast}`;

/** Strike at the end of the wind-up. The rising pitch belongs to the weapon,
 * the knock belongs to a hit. Misses and interrupted swings never make a knock. */
export function sound(cue: Cue, volume: number) {
  const tap = (pitch: number, dur: number, level: number, at = 0, slide = 1) =>
    tone(pitch, dur, { vol: level * volume, at, slide });
  const brush = (pitch: number, dur: number, level: number, slide: number, at = 0) =>
    noise(dur, pitch, { vol: level * volume, at, slide });
  const chime = (n: number, dur: number, level: number, at = 0) => {
    tone(note(n), dur, { type: "sine", vol: level * volume, at });
    tone(note(n) * 2.02, dur * 0.52, { type: "sine", vol: level * 0.23 * volume, at });
  };
  switch (cue) {
    case "roll":
      return within("kit.steps", () => {
        brush(1400, 0.19, 0.16, 0.34);
        brush(560, 0.084, 0.085, 0.62, 0.16);
        tap(135, 0.08, 0.04, 0.16, 0.51);
      });
    case "evade":
      return within("kit.sparkles", () => {
        brush(1850, 0.18, 0.07, 2.2);
        chime(10, 0.19, 0.063);
        chime(17, 0.34, 0.05, 0.085);
      });
    case "third":
      return within("kit.knocks", () => {
        brush(3640, 0.125, 0.11, 0.26);
        brush(1210, 0.145, 0.13, 2.5, 0.052);
        tap(1480, 0.16, 0.047, 0.06, 0.38);
      });
    case "hands":
      return within("kit.steps", () => brush(660, 0.115, 0.11, 0.44));
    case "sling":
    case "bow":
      return within("kit.steps", () => {
        brush(1850, 0.12, 0.1, 0.38);
        tap(cue === "bow" ? 417 : 235, 0.115, 0.061, 0.009, 0.46);
        if (cue === "bow") tap(763, 0.08, 0.028, 0.021, 0.34);
      });
    case "pistol":
    case "blunderbuss":
    case "rifle":
      return within("kit.knocks", () => {
        const heavy = cue === "blunderbuss";
        brush(heavy ? 1340 : 3610, heavy ? 0.205 : 0.13, 0.165, 0.14);
        tap(heavy ? 145 : 230, 0.136, 0.105, 0, 0.24);
        if (cue === "rifle") brush(2300, 0.168, 0.044, 0.46, 0.115);
        tap(972, 0.054, 0.03, 0.146, 0.72);
      });
    case "arc":
    case "sabre":
    case "rail":
      return within("kit.sparkles", () => {
        const rail = cue === "rail";
        tap(rail ? 1660 : 1110, rail ? 0.275 : 0.158, 0.071, 0, 0.14);
        brush(rail ? 4130 : 2350, 0.174, 0.098, 0.25);
        tap(650, 0.13, 0.033, 0.021, 1.69);
      });
    case "pitchgun":
    case "plasma":
      return within("kit.knocks", () => {
        tap(107, 0.245, 0.096, 0, 0.44);
        tap(320, 0.31, 0.05, 0, 0.26);
        brush(710, 0.24, 0.14, cue === "plasma" ? 2.45 : 0.38);
      });
    case "prism":
    case "nova":
      return within("kit.sparkles", () => {
        chime(cue === "nova" ? 5 : 10, 0.17, 0.045);
        tap(1480, 0.108, 0.042, 0, 0.42);
        brush(1790, 0.13, 0.074, 0.54);
      });
    case "mallet":
      return within("kit.knocks", () => {
        brush(480, 0.18, 0.18, 2.4);
        tap(132, 0.13, 0.048, 0, 0.7);
      });
    case "hook":
      return within("kit.knocks", () => {
        brush(3450, 0.11, 0.14, 0.27);
        tap(970, 0.096, 0.029, 0, 0.47);
      });
    case "pike":
      return within("kit.knocks", () => {
        brush(820, 0.16, 0.12, 3.8);
        tap(541, 0.19, 0.042, 0.037, 1.56);
      });
    case "hammer":
      return within("kit.knocks", () => {
        brush(430, 0.28, 0.21, 0.33);
        tap(119, 0.28, 0.11, 0, 0.46);
        chime(-18, 0.35, 0.052, 0.1);
      });
    case "hit":
      return within("kit.knocks", () => {
        tap(291, 0.089, 0.092, 0, 0.28);
        brush(1840, 0.083, 0.15, 0.57);
        tap(947, 0.061, 0.035, 0.02, 0.46);
      });
    case "hurt":
      return within("kit.knocks", () => {
        tap(183, 0.19, 0.13, 0, 0.39);
        brush(370, 0.21, 0.18, 0.34);
        tap(110, 0.16, 0.064, 0.045, 0.5);
      });
    case "fall":
      return within("kit.leaves", () => {
        brush(1100, 0.38, 0.16, 0.16);
        brush(2500, 0.16, 0.06, 0.36, 0.19);
      });
    case "warn-burr":
      return within("kit.leaves", () => {
        for (let i = 0; i < 3; i++) {
          brush(1900 + i * 560, 0.11, 0.105, 0.5, i * 0.11);
          tap(160 + i * 28, 0.125, 0.043, i * 0.11, 0.8);
        }
      });
    case "warn-hart":
      return within("kit.knocks", () => {
        tap(257, 0.24, 0.086, 0, 1.5);
        tap(382, 0.22, 0.059, 0.16, 0.81);
        for (const at of [0.14, 0.27]) {
          brush(750, 0.1, 0.09, 0.38, at);
          tap(137, 0.1, 0.063, at, 0.53);
        }
      });
    case "warn-moth":
      return within("kit.notes", () => {
        for (const [i, n] of [2, 5, 9, 14].entries()) {
          chime(n, 0.26, 0.043, 0.142 * i);
          brush(2300, 0.17, 0.052, 1.7, 0.142 * i);
        }
      });
    case "warn-bell":
      return within("kit.notes", () => {
        chime(-14, 0.85, 0.132);
        chime(-7, 0.59, 0.056, 0.09);
      });
    case "rush-burr":
    case "rush-hart":
      return within("kit.steps", () => {
        brush(1130, 0.31, 0.16, 0.18);
        tap(cue === "rush-burr" ? 156 : 102, 0.25, 0.085, 0, 0.42);
      });
    case "rush-moth":
      return within("kit.sparkles", () => {
        brush(3100, 0.31, 0.108, 0.16);
        tap(1350, 0.23, 0.036, 0, 0.19);
      });
    case "rush-bell":
      return within("kit.notes", () => {
        chime(-19, 0.89, 0.147);
        chime(-7, 0.74, 0.075);
        brush(500, 0.39, 0.09, 0.35);
      });
    case "lesson":
      return within("kit.knocks", () => {
        for (const at of [0, 0.16]) {
          tap(219, 0.094, 0.1, at, 0.36);
          brush(2800, 0.095, 0.086, 0.51, at);
          chime(7, 0.22, 0.067, at + 0.013);
        }
        chime(14, 0.46, 0.075, 0.32);
      });
    case "find":
    case "rank":
    case "win":
      return within("kit.cheers", () => {
        const notes = cue === "find" ? [3, 10] : cue === "win" ? [0, 7, 10] : [0, 3, 7, 12, 15];
        for (const [i, n] of notes.entries()) chime(n, 0.46, 0.076, 0.085 * i + 0.08);
      });
    case "offer":
    case "ready":
    case "go":
    case "rest":
    case "lose":
      return within("kit.notes", () => {
        if (cue === "rest") {
          chime(-12, 0.83, 0.082);
          chime(-5, 0.82, 0.057, 0.2);
        } else if (cue === "lose") {
          chime(-7, 0.37, 0.075);
          chime(-12, 0.68, 0.069, 0.17);
        } else if (cue === "offer") {
          chime(7, 0.21, 0.052);
          chime(3, 0.24, 0.059, 0.13);
        } else chime(cue === "go" ? 10 : 3, 0.38, 0.06);
      });
    case "note":
      return within("kit.leaves", () => brush(1600, 0.2, 0.08, 0.41));
  }
}

/** Street snapshots repeat for several frames. Play a cue once when the
 * traveller's clock reaches it, including when a packet was a little late. */
export function foley(w: Walk, play = sound) {
  const played = new Map<string, number>();
  let clean = 0;
  let now = 0;
  const once = (key: string, at: number, cue: Cue, gain = 1) => {
    if (gain <= 0 || at > now || now - at > 350 || played.get(key) === at) return;
    played.set(key, at);
    play(cue, gain);
  };
  const person = (g: Guard, arm: Weapon, own: boolean, level: number) => {
    const m = g.motion;
    if (m?.kind === "swing") {
      const shot = arms[arm].shot;
      if (!shot || (shot.every && m.chain !== shot.every))
        once(
          "hand" + g.tag,
          m.at + Math.max(0, arms[arm].wind - 112),
          arm === "hook" && m.chain === 3 ? "third" : arm,
          level,
        );
    } else if (m) once("roll" + g.tag, m.at, "roll", level);
    if (g.hit) once("impact" + g.tag, g.hit.at, own ? "hurt" : "hit", level);
    if (g.evaded !== undefined) once("evade" + g.tag, g.evaded, "evade", level);
  };
  return () => {
    const f = w.field;
    if (w.connecting || !f || !w.clock || w.map) return;
    now = w.clock() * 1000;
    if (now > clean) {
      clean = now + 3000;
      for (const [key, at] of played) if (at < now - 1000) played.delete(key);
    }
    const n = f.notice;
    if (n) once("notice", n.at, n.kind);
    if (w.room) return;
    const q = f.challenge;
    if (q?.kind === "answer") once("ask", q.at, "offer");
    const start = f.self.pvp;
    if (start) {
      once("ready", start - (q?.kind === "spar" ? fighting.ready : fighting.grace), "ready");
      once("go", start, "go");
    }
    person(f.self, w.book.outfit.weapon, true, 1);
    // One report for each release. Pellets and paired stars share one
    // muzzle, while a repeater sends three actual releases.
    for (const s of f.shots ?? []) {
      const gain = 1 - apart(s, w.body) / 265;
      once("shot" + s.weapon + s.born, s.born, s.weapon, gain);
    }
    for (const v of w.others) {
      const g = v.gear;
      if (g && (g.guard.hit || g.guard.motion || g.guard.evaded))
        person(g.guard, g.outfit.weapon, false, 0.58 * (1 - apart(v, w.body) / 238));
    }
    for (const m of f.creatures) {
      const gain = Math.min(1, (320 - apart(m, w.body)) / 180);
      if (gain <= 0) continue;
      if (m.hit) once("hit" + m.id, m.hit.at, m.life ? "hit" : "fall", gain);
      if (m.tell) {
        once("tell" + m.id, m.tell.start, `warn-${m.beast}`, gain);
        once("rush" + m.id, m.tell.impact, `rush-${m.beast}`, gain);
      }
    }
  };
}
