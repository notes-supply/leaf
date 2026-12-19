import { clamp } from "@sequoia-leaf/core";
import { services } from "@sequoia-leaf/country/city/interactions/index.ts";
import type { Dialogue } from "@sequoia-leaf/country/city/interactions/kind.ts";
import type { Walk } from "@sequoia-leaf/country/city/walk.ts";
import { patterns } from "@sequoia-leaf/factory/field.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { GOLD } from "@sequoia-leaf/kit/palette.ts";
import { bubble, bubbleSize, wrap } from "@sequoia-leaf/kit/signs.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { widthOf } from "@sequoia-leaf/kit/text.ts";

import { S } from "../state.ts";
import { sample } from "./buggy.ts";
import { specimen } from "./clearing.ts";
import { reading } from "./reading.ts";
import { city } from "./state.ts";
import type { Action, Words } from "./words.ts";
import { workbench } from "./workbench.ts";

/** Their line lives on their side of the counter. My replies sit just below
 * my own feet. Neither covers the person who spoke. */
export function speech(w: Walk) {
  let line: Dialogue | null = null;
  let reader: ReturnType<typeof reading>;
  const release = () => {
    if (!reader) return;
    reader.stop();
    reader = undefined;
    line = null;
  };
  let answers: Action[] = [];
  let work: ReturnType<typeof workbench>;
  let page = 0,
    start = 0,
    destination: number | null = null;
  const close: Action = { label: "Close", press: () => w.input({ kind: "close" }) };
  function listen(next: Dialogue) {
    const update = !!next.work && !!line?.work;
    release();
    line = next;
    reader = reading(w, next, close);
    work = workbench(w, next.work);
    page = 0;
    if (!update) start = S.t;
    destination = w.streets.destination;
    answers = [];
    for (const [index, c] of next.choices.entries()) {
      const link = c.link;
      const show =
        link &&
        services.get(link.id)?.(link, {
          streets: w.streets,
          pack: city.pack,
          work: next.work,
          take: () => work?.take(),
        });
      if (link && !show) continue;
      const glow = work?.glow(index);
      answers.push({
        label: c.label,
        key: String(answers.length + 1),
        ...(work?.icon ? { icon: work.icon } : {}),
        ...(glow ? { glow } : {}),
        ...(c.preview
          ? { icon: sample(c.preview.paint, c.preview.model) }
          : c.specimen
            ? { icon: specimen(c.specimen).c }
            : {}),
        press: () => {
          if (w.conversation !== next) return;
          if (work && !show) work.press(index);
          else sfx.tap();
          if (show) show();
          else w.input({ kind: "reply", index });
        },
      });
    }
    close.label = next.object || !answers.length ? "Close" : "See you";
  }
  function draw(f: Words, next: Dialogue) {
    if (next !== line || destination !== w.streets.destination) listen(next);
    if (reader) return reader.draw(f);
    const { g, px, step } = f;
    const at = f.project(next.above);
    if (!f.inside(at, px * 9)) return;
    const feet = f.project(w.body);
    const lift = lessMotion() ? 0 : Math.round(3 * Math.max(0, 1 - (S.t - start) * 7) ** 2) * px;
    const max = f.width - 14 * px;
    const text = work?.text() ?? next.text;
    const lines = wrap(g, text, Math.min(max, 184 * px), px);
    const size = bubbleSize(g, lines, px);
    const x = f.x(at.x, size.w),
      y = at.y - size.h - 3 * px + lift;
    const nameWidth = widthOf(g, next.who, px, true);
    const nameCentre = f.x(at.x, nameWidth) + nameWidth / 2;
    f.targets.spoken = next.who + " — " + text + (work?.read ? " " + work.read : "");
    bubble(g, lines, x, y, px, at.x);
    f.caption(next.who, nameCentre, y - 12 * px, GOLD[2]);

    const across = Math.min(f.width, 326 * px);
    const actions = work?.actions() ?? answers;
    const rows = f.rows([...actions, close], across);
    let first = Math.max(at.y + Math.round(31 * S.view.z), feet.y) + 7 * px;
    if (!w.room && w.car && !w.car.driving) {
      const car = f.project(w.car);
      const [rx, ry] = patterns[w.car.model].vehicle.body.shadow;
      const under = car.y + Math.round(ry * S.view.z) + 7 * px;
      if (
        Math.abs(car.x - feet.x) < across / 2 + rx * S.view.z &&
        car.y - Math.round(rx * S.view.z) < first + rows.length * step &&
        under + Math.min(2, rows.length) * step <= f.bottom
      )
        first = Math.max(first, under);
    }
    const mid = clamp(Math.round((feet.x + at.x) / 2), f.left, f.right);
    if (work) first = work.draw(f, mid, first, rows.length);
    const room = Math.max(2, Math.floor((f.bottom - first + 4 * px) / step));
    let draw = rows;
    if (rows.length > room) {
      const n = room - 1;
      const groups = f.rows(actions, across);
      const pages = Math.ceil(groups.length / n);
      page %= pages;
      const more: Action = {
        label: "More " + (page + 1) + "/" + pages,
        key: "N",
        press: () => {
          page = (page + 1) % pages;
          sfx.tap();
        },
      };
      draw = [...groups.slice(page * n, page * n + n), ...f.rows([more, close])];
    }
    const top = Math.max(at.y + Math.round(28 * S.view.z), Math.min(first, f.bottom - draw.length * step));
    for (const [i, row] of draw.entries()) f.row(row, mid, top + step * (i + 0.5));
  }
  return { draw, release, close: close.press };
}
