import { floorAt } from "@sequoia-leaf/core/places.ts";
import type { Gate } from "@sequoia-leaf/country/city/range.ts";
import type { Walk } from "@sequoia-leaf/country/city/walk.ts";
import { patterns } from "@sequoia-leaf/factory/field.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { GOLD } from "@sequoia-leaf/kit/palette.ts";
import { tilesText } from "@sequoia-leaf/kit/say.ts";
import { widthOf } from "@sequoia-leaf/kit/text.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Point } from "@sequoia-leaf/world";

import { isBare } from "../bare.ts";
import { S } from "../state.ts";
import { fieldControls } from "./field.ts";
import { speech } from "./speech.ts";
import { city } from "./state.ts";
import { type Targets, Words } from "./words.ts";

interface Actions {
  byGate: (range?: number) => Gate | undefined;
  throughGate: () => void;
  tap: (x: number, y: number) => void;
  project: (at: Point) => Point;
  hint: (x: number, y: number) => { label: string; at: Point } | null;
}

export function controls(targets: Targets, w: Walk, actions: Actions) {
  const field = fieldControls(w),
    talk = speech(w);
  const busy = () => !!(city.dismiss || S.panel || S.inInterior);
  const hidden = () => busy() || w.connecting || w.map || isBare();
  const use = () => {
    if (w.body.crossing) return;
    if (actions.byGate()) actions.throughGate();
    else w.input({ kind: "use" });
  };
  let hint: ReturnType<Actions["hint"]> = null,
    district = "",
    until = 0,
    showing = "",
    appeared = 0;
  function key(k: string, repeat: boolean) {
    if (hidden()) return false;
    if (w.conversation) {
      if (repeat) return true;
      if (targets.press(k)) return true;
      else if (k === "escape" || k === " " || k === "enter" || k === "e") talk.close();
      else return false;
      return true;
    }
    if (repeat) return false;
    if (field.press(k) || targets.press(k)) return true;
    if (k === "enter" || k === "e") {
      use();
      return true;
    }
    return false;
  }
  function hover(pt: Point | null) {
    const hit = targets.hover(pt);
    hint = pt && !hit && !hidden() && !w.conversation ? actions.hint(pt.x, pt.y) : null;
    return !!(hit || hint);
  }
  function draw(g: Ctx, px: number) {
    targets.begin(g);
    if (!w.conversation?.reading) talk.release();
    if (hidden()) {
      showing = "";
      targets.clear();
      field.clear();
    } else {
      const f = new Words(g, px, targets, actions.project);
      if (w.conversation) {
        showing = "";
        field.clear();
        talk.draw(f, w.conversation);
      } else {
        const walking = w.body.going || w.body.crossing;
        const p = walking ? null : w.prompt;
        const gate = walking ? undefined : actions.byGate();
        const label = gate ? "Through my gate" : p?.label;
        const entrance = gate && w.streets.site(gate.site)?.gate;
        const anchor = entrance ? { x: entrance.x * 16, y: entrance.y * 16 } : (gate ?? p?.glyph);
        if ((label ?? "") !== showing) {
          showing = label ?? "";
          appeared = S.t;
        }
        if (anchor && label) {
          const at = f.project(anchor);
          if (f.inside(at)) {
            const motion = !lessMotion();
            const t = motion ? Math.min(1, Math.max(0, S.t - appeared) * 7) : 1;
            const bob = motion ? Math.round(Math.sin(S.t * 3) - (1 - t) ** 2 * 3) * px : 0;
            const key = S.finger ? "" : "E";
            const caption = gate ? "Gate" : (p?.caption ?? p?.trader?.who ?? p?.name ?? label);
            const y = f.sign(
              { label, key, caption, press: use },
              at,
              { x: w.body.drawX, y: w.body.drawY },
              bob,
              0.42 + 0.58 * t,
            );
            if (gate && p) {
              const near = f.project(p.glyph);
              const feet = f.project({ x: p.x, y: p.y + 21 });
              const below = w.body.y < p.y || near.y < f.top + f.step;
              const yy = below ? Math.max(feet.y, y + f.step) : Math.min(near.y, y - f.step);
              f.button(
                {
                  label: p.label,
                  key: S.finger ? "" : "R",
                  caption: p.caption ?? p.label,
                  press: () => w.input({ kind: "use" }),
                },
                near.x,
                yy,
                true,
              );
            }
          }
        }
        if (hint && hint.label !== label) {
          const at = f.project(hint.at);
          const wide = widthOf(g, hint.label, px, true);
          if (f.inside(at)) f.caption(hint.label, f.x(at.x, wide) + wide / 2, at.y - 14 * px, GOLD[2]);
        }
        const here = w.car?.driving
          ? patterns[w.car.model].name
          : w.room
            ? floorAt(w.room.use, w.floor).title
            : w.district;
        if (district !== here) {
          district = here;
          until = S.t + 2.6;
        }
        const destination = w.destination;
        const remaining = !w.room && (w.body.going || w.drive.goal) ? (w.tilesLeft() ?? 0) : 0;
        const underway = destination || remaining > 10;
        if (
          !gate &&
          w.field?.place === undefined &&
          !w.field?.challenge &&
          !w.field?.notice &&
          (S.t < until || underway || w.car?.driving)
        ) {
          const to = destination ? "To " + destination : "";
          const road = to && remaining > 2 ? to + " · " + tilesText(remaining) : to || tilesText(remaining);
          const text = underway
            ? widthOf(g, road, px, true) <= f.width
              ? road
              : destination
            : w.car?.driving && w.car.speed < 0
              ? here + " · Reverse"
              : here;
          g.globalAlpha = lessMotion() || underway || w.car?.driving ? 1 : Math.min(1, Math.max(0, (until - S.t) * 3));
          f.caption(text, f.centre, f.bottom - 14 * px);
          g.globalAlpha = 1;
        }
        field.draw(f);
      }
    }
    targets.publish();
  }
  return {
    draw,
    key,
    hover,
    tap: actions.tap,
    move: field.move,
    release: field.release,
    down: (e: PointerEvent) => !hidden() && targets.down(e),
    clear: () => {
      targets.clear();
      field.clear();
    },
    get busy() {
      return busy();
    },
  };
}
