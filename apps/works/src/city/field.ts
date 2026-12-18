import { type FieldState, reaches, type Tell } from "@sequoia-leaf/country/city/combat.ts";
import { near } from "@sequoia-leaf/country/city/range.ts";
import { trailTo, type Walk } from "@sequoia-leaf/country/city/walk.ts";
import {
  arms,
  dressed,
  fighting,
  hasLesson,
  patterns,
  pieces,
  specimens,
  teacherName,
} from "@sequoia-leaf/factory/field.ts";
import { CORAL, CREAM, GOLD, GREEN, INK } from "@sequoia-leaf/kit/palette.ts";
import { wrap } from "@sequoia-leaf/kit/signs.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { write } from "@sequoia-leaf/kit/text.ts";
import type { Point } from "@sequoia-leaf/world";

import { S } from "../state.ts";
import { equipmentIcon } from "./equipment.ts";
import { city } from "./state.ts";
import type { Action, Words } from "./words.ts";

const live = (f: FieldState | null) => !!f && (f.place !== undefined || f.challenge?.kind === "spar");
const clock = (w: Walk) => (w.clock?.() ?? 0) * 1000;
const seconds = (ms: number) => Math.max(0, Math.ceil(ms / 1000));
/** Leave a beat to react before the beat that returns stamina. A charge
 * lands at the far end of its run. A ring can be safe right in the middle. */
export function dodgeCue(t: Tell | undefined, at: Point, now: number) {
  if (!t || now < t.start || now >= t.end || !reaches(t, at)) return "";
  const left = t.end - now;
  return left < fighting.roll ? "now" : left <= fighting.roll * 2 ? "ready" : "";
}

const cueFor = (t: Tell) =>
  ({ lane: "Charge", ring: t.inner ? "Inside the ring" : "Ring", pool: "Move", shot: "Sidestep" })[t.shape];

function vitals(f: Words, life: number, max: number, stamina: number, refund: boolean) {
  const { g, px } = f;
  const w = Math.min(Math.floor(f.width / px / 2) - 5, 84);
  const x = f.left,
    y = f.bottom - 30 * px;
  function bar(label: string, at: number, n: number, cap: number, colour: string) {
    g.fillStyle = INK;
    g.fillRect(x, at, w * px, 13 * px);
    g.fillStyle = colour;
    g.fillRect(x + px, at + px, Math.ceil((w - 2) * Math.max(0, Math.min(1, n / cap))) * px, 11 * px);
    write(g, label + " " + Math.ceil(n) + " / " + cap, x + 3 * px, at + 2 * px, { px, colour: CREAM, edge: INK });
  }
  bar("HP", y, life, max, "#ae4647");
  bar("STA", y + 14 * px, stamina, 100, refund ? GOLD[1] : GREEN[3]);
}
/** Combat lives under the same fingers as walking. The stick stays down through
 * a dodge. Only a held strike repeats and it never carries into another fight. */
export function fieldControls(w: Walk) {
  let mx = 0,
    my = 0;
  let down = false,
    held = false,
    repeat = 0;
  let lastFight: string | undefined,
    backAt = 0;
  const after: Action[] = [];
  function back(f: FieldState, now: number, frame: Words) {
    if (f.place === undefined || f.self.pvp) return false;
    const m = f.creatures.find((p) => p.id === f.place);
    if (!m?.back) return false;
    if (m.back !== backAt) {
      backAt = m.back;
      const piece = pieces
        .filter((p) => patterns[p].sample === m.beast && !hasLesson(w.book.notes, p) && !w.book.made.includes(p))
        .toSorted(
          (a, b) => Math.abs(patterns[a].tier - S.home.open.tier) - Math.abs(patterns[b].tier - S.home.open.tier),
        )[0];
      const maker = piece && patterns[piece].bench;
      after.length = 0;
      if (piece && maker) {
        after.push({
          label: "Visit " + teacherName(maker),
          key: "V",
          icon: equipmentIcon(piece),
          press: () => city.route({ kind: "track", index: trailTo[maker] }),
        });
      }
      after.push({ label: "Back to the sign", press: () => w.input({ kind: "track", index: m.id }) });
    }
    if (now > m.back - fighting.return + 680 && !w.body.going) {
      const rows = frame.rows(after);
      const foot = frame.project(w.body);
      const y = Math.min(foot.y + frame.step, frame.bottom - (rows.length - 0.5) * frame.step);
      for (const [i, row] of rows.entries()) frame.row(row, foot.x, y + i * frame.step);
    }
    return true;
  }
  const clear = () => {
    held = false;
    down = false;
    repeat = 0;
  };
  const move = (x: number, y: number) => {
    const d = Math.hypot(x, y) || 1;
    mx = x / d;
    my = y / d;
  };
  function attempt(step: boolean) {
    const f = w.field;
    if (!f || !live(f) || w.map || w.conversation || w.connecting || S.panel) return;
    const now = clock(w);
    const equipped = dressed(w.book.outfit);
    const budget = step ? equipped.stats.cost : arms[equipped.attack].cost;
    if (f.stamina < budget || now < (step ? f.step : f.strike)) return;
    if (f.challenge?.kind === "spar" && now < f.challenge.at) return;
    if (step) w.input({ kind: "dodge", x: mx, y: my });
    else {
      w.input({ kind: "strike", x: 0, y: 0 });
      repeat = now + 165;
    }
  }
  function press(key: string) {
    if (!live(w.field) || w.map || w.conversation) return false;
    if (key === "f") {
      held = true;
      attempt(false);
      return true;
    }
    if (key === "shift" || key === " " || key === "q") {
      attempt(true);
      return true;
    }
    return false;
  }
  function draw(frame: Words) {
    const f = w.field;
    if (!f || w.room || w.car?.driving) {
      clear();
      return;
    }
    const now = clock(w),
      q = f.challenge;
    const { px, step } = frame;
    const finished = back(f, now, frame);
    const on = live(f) && !finished;
    const { stats, attack } = dressed(w.book.outfit);
    const id = on ? (q?.kind === "spar" ? "s" + q.at : "h" + f.place) : undefined;
    if (lastFight !== id) {
      clear();
      lastFight = id;
    }
    if (on || f.self.life < stats.life)
      vitals(frame, f.self.life, stats.life, f.stamina, f.self.evaded !== undefined && now - f.self.evaded < 420);
    const place = f.place === undefined ? near(w.streets.places, w.body, 105) : w.streets.places[f.place];
    const m = place ? f.creatures.find((animal) => animal.id === place.id) : undefined;
    if (place?.danger) {
      const at = f.self.pvp;
      frame.caption(
        !at ? "Red flags · Open PvP" : now < at ? "Open PvP in " + seconds(at - now) : "Open PvP",
        frame.centre,
        frame.top + 6 * px,
        CORAL,
      );
    }
    if (m && m.life) {
      const rule = specimens[m.beast];
      const at = frame.project({ x: m.x, y: m.y - rule.height - 9 });
      const cue = m.tell && now < m.tell.impact ? cueFor(m.tell) : undefined;
      if (frame.inside(at)) {
        frame.targets.spoken = cue ? rule.name + " · " + cue : rule.name;
        frame.caption(cue ?? rule.name, at.x, at.y - 11 * px, cue ? GOLD[1] : CREAM);
      }
    }
    if (q) {
      const other = w.others.find((v) => v.gear?.guard.tag === q.tag);
      const prompt = (label: string, index: number): Action => ({
        label,
        press: () => {
          w.input({ kind: "challenge", index });
          sfx.tap();
        },
      });
      if (q.kind === "spar") {
        frame.caption(
          now < q.at ? "Duel in " + seconds(q.at - now) : "Duel · " + seconds(q.at + fighting.spar - now) + "s",
          frame.centre,
          frame.top + 3 * px,
          GOLD[1],
        );
        frame.button(prompt("End duel", 0), frame.centre, frame.top + 15 * px + step / 2);
      } else if (other) {
        const at = frame.project({ x: other.x, y: other.y - 31 });
        const prompts =
          q.kind === "ask"
            ? [prompt("Offer a duel", q.tag)]
            : q.kind === "answer"
              ? [prompt("Accept duel", q.tag), prompt("Decline", 0)]
              : [prompt("Withdraw offer", 0)];
        if (frame.inside(at))
          for (const [i, row] of frame.rows(prompts).entries()) frame.row(row, at.x, at.y - step * (i + 0.5));
      }
    }
    if (on) {
      const arm = arms[attack],
        ready = q?.kind === "spar" ? q.at : 0;
      const wait = (at: number, duration: number, cost: number) =>
        f.stamina < cost ? 1 : Math.max(0, (Math.max(at, ready) - now) / duration);
      const strike: Action = {
        key: "F",
        label: arm.arc ? "Strike" : arm.shot?.flight.lift ? "Throw" : "Fire",
        icon: equipmentIcon(attack),
        press: () => attempt(false),
        hold: (yes) => {
          down = yes;
          if (yes) attempt(false);
        },
        cooling: wait(f.strike, arm.wind + arm.recover, arm.cost),
      };
      const cooldown = wait(f.step, stats.cooldown, stats.cost);
      const cue = !cooldown && dodgeCue(m?.tell, w.body, now);
      const dodge: Action = {
        key: "Q",
        label: "Dodge",
        cooling: cooldown,
        press: () => attempt(true),
        ...(cue ? { glow: cue === "now" ? CREAM : GOLD[0] } : {}),
      };
      const a = frame.measure(strike).w,
        b = frame.measure(dodge).w;
      const right = frame.right - 4 * px,
        bottom = frame.bottom - step / 2;
      if (a + b + 10 * px > frame.width / 2) {
        frame.button(dodge, right - b / 2, bottom - step - 2 * px);
      } else frame.button(dodge, right - a - 6 * px - b / 2, bottom);
      frame.button(strike, right - a / 2, bottom);
      if ((held || down) && now >= repeat && !w.body.going) attempt(false);
    }
    if (f.notice) {
      const { text, at } = f.notice;
      const age = Math.max(0, now - at);
      const here = frame.project({ x: w.body.x, y: w.body.y - 34 });
      const lines = wrap(frame.g, text, Math.min(frame.width, 180 * px), px, true);
      frame.targets.spoken = text;
      const start = Math.max(frame.top, here.y - (lines.length * 11 + Math.min(10, age / 100)) * px);
      for (const [i, line] of lines.entries())
        frame.caption(
          line,
          Math.max(frame.centre - 10 * px, Math.min(here.x, frame.centre + 10 * px)),
          start + i * 11 * px,
          GOLD[2],
        );
    }
  }
  return {
    press,
    move,
    release: (k: string) => {
      if (k === "f") held = false;
    },
    clear,
    draw,
  };
}
