import { clamp } from "@sequoia-leaf/core";
import { publications } from "@sequoia-leaf/core/places.ts";
import type { Dialogue } from "@sequoia-leaf/country/city/interactions/kind.ts";
import type { Walk } from "@sequoia-leaf/country/city/walk.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { ask } from "@sequoia-leaf/kit/net.ts";
import { BARK, CORAL, CREAM, GOLD, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";

import { type PrintedLine, readThanks, sheets, type Thanks } from "../country/thanks.ts";
import { S } from "../state.ts";
import { city } from "./state.ts";
import type { Action, Words } from "./words.ts";

function paper(
  f: Words,
  pin: { x: number; y: number },
  width: number,
  rows: readonly PrintedLine[],
  number: string,
  turned: number,
) {
  const { g, px } = f;
  const h = 14 + rows.length * 12 + (number ? 13 : 0);
  const x = f.x(pin.x, width * px);
  const y = Math.max(f.top, pin.y - (h + 2) * px);
  const tip = Math.round(clamp((pin.x - x) / px, 7, width - 8));
  g.save();
  g.translate(x, Math.round(y));
  g.scale(px, px);
  const rect = (x: number, y: number, w: number, h: number, colour: string) => {
    g.fillStyle = colour;
    g.fillRect(x, y, w, h);
  };
  rect(1, 3, width, h, "#1a0f1e88");
  rect(0, 0, width, h, INK);
  rect(1, 1, width - 2, h - 2, BARK[2]);
  rect(1, 1, width - 2, 1, BARK[4]);
  rect(2, 2, width - 4, h - 4, BARK[0]);
  for (let i = 0; i < 6; i++) rect(tip - 5 + i, h - 1 + i, 11 - 2 * i, 1, i === 5 ? INK : BARK[0]);
  rect(3, 3, width - 6, h - 7, PAPER[0]);
  rect(4, 4, width - 8, h - 9, PAPER[2]);
  rect(4, 3, width - 8, 1, CREAM);
  for (const u of [6, width - 9]) {
    rect(u, 5, 3, 3, BARK[2]);
    rect(u, 5, 2, 2, GOLD[1]);
    rect(u, 5, 1, 1, CREAM);
  }
  if (number) {
    rect(10, h - 18, width - 20, 1, PAPER[0]);
    rect(9, h - 15, 7, 6, BARK[1]);
    rect(10, h - 16, 5, 7, CORAL);
    rect(11, h - 14, 3, 2, GOLD[2]);
    rect(12, h - 12, 1, 1, GOLD[1]);
  }
  const fold = 6 + (lessMotion() ? 0 : Math.round(7 * Math.max(0, 1 - 7 * (S.t - turned)) ** 2));
  for (let i = 0; i < fold; i++) {
    rect(width - 4 - fold, h - 5 - i, fold - i, 1, PAPER[0]);
    rect(width - 4 - i, h - 5 - i, i + 1, 1, BARK[0]);
    rect(width - 4 - fold, h - 5 - i, 1, 1, CREAM);
  }
  g.restore();

  for (const [i, row] of rows.entries()) {
    const title = row.kind === "title",
      signature = row.kind === "from",
      name = row.kind === "name";
    const text = row.words.replace(/[\r\n]+$/u, "");
    const ink = title || signature ? widthOf(g, text.trimEnd(), px, title) : 0;
    const dx = title ? (width * px - ink) / 2 : signature ? (width - 10) * px - ink : 10 * px;
    write(g, text, x + dx, y + (8 + 12 * i) * px, {
      px,
      bold: title || name,
      colour: name ? BARK[2] : INK,
      shadow: false,
    });
  }
  if (number)
    write(g, number, x + (width * px) / 2, y + (h - 16) * px, { px, colour: BARK[1], align: "center", shadow: false });
}

export function reading(w: Walk, line: Dialogue, close: Action) {
  const source = line.reading && publications.get(line.reading);
  if (!source) return;
  const request = new AbortController();
  let book: Thanks | null | undefined;
  const load = async () => {
    book = undefined;
    const response = await ask(source.resource, { signal: request.signal, cache: "no-cache" });
    if (w.conversation !== line || request.signal.aborted) return;
    book = response.status === 200 ? readThanks(response.body) : null;
  };
  void load();
  let index = 0,
    page = 0,
    turned = S.t;
  let previousLayout = "";
  let leaves: PrintedLine[][] = [];
  const turn = (by: 1 | -1) => {
    if (!book || !previousLayout || w.conversation !== line) return;
    page += by;
    if (page >= leaves.length || page < 0) {
      index += by;
      page = by === 1 ? 0 : Infinity;
      previousLayout = "";
    }
    turned = S.t;
    sfx.paper();
  };
  const next = { label: "Next", key: "N", press: () => turn(1) };
  const back = { label: "Previous", key: "P", press: () => turn(-1) };
  const visit = {
    label: "See their yard",
    key: "Y",
    press: () => {
      const site = book?.plaques[index]?.site;
      if (site == null || !previousLayout || w.conversation !== line) return;
      close.press();
      city.see(site);
    },
  };
  const retry = { label: "Read again", key: "R", press: () => void load() };
  function draw(f: Words) {
    const { g, px, step } = f;
    const pin = f.project(line.above);
    if (!f.inside(pin, px * 8)) return;
    const feet = f.project(w.body);
    const wide = Math.min(197, Math.floor(f.width / px) - 2);
    const height = clamp(Math.floor(((f.height * 0.36) / px - 29) / 12), 2, 11);
    const current = book?.plaques[index];
    let rows: PrintedLine[],
      folio = "";
    let canBack = false,
      canTurn = false;
    if (book && current) {
      const size = [wide, height, px, index].join("/");
      if (previousLayout !== size) {
        const position = previousLayout
          ? leaves
              .slice(0, page)
              .flat()
              .reduce((n, r) => n + r.words.length, 0)
          : 0;
        leaves = sheets(book, index, height, (words, bold) => widthOf(g, words, px, bold) <= (wide - 20) * px);
        if (previousLayout) {
          let upto = 0;
          page = leaves.findIndex((slice) => (upto += slice.reduce((n, r) => n + r.words.length, 0)) > position);
        }
        page = clamp(page, 0, leaves.length - 1);
        previousLayout = size;
      }
      rows = leaves[page] ?? [];
      folio =
        index +
        1 +
        " / " +
        book.plaques.length +
        (leaves.length > 1 ? "  ·  " + (page + 1) + " / " + leaves.length : "");
      canBack = !!(index || page);
      canTurn = page + 1 < leaves.length || index + 1 < book.plaques.length;
    } else {
      const text = book === undefined ? "Reading…" : book ? "Nothing posted yet." : "Couldn’t read the sign.";
      rows = [{ kind: "text", words: text }];
    }
    f.targets.spoken = rows.map(({ words, kind }, i) => (i && kind !== rows[i - 1]?.kind ? "\n" : "") + words).join("");
    paper(f, pin, wide, rows, folio, turned);
    const mid = f.x(pin.x, wide * px) + (wide * px) / 2;
    if (!current || (!canBack && !canTurn)) {
      const choices = book === null ? [retry, close] : current?.site != null ? [visit, close] : [close];
      const groups = f.rows(choices);
      const start = Math.min(feet.y + 5 * px, f.bottom - groups.length * step);
      for (const [i, row] of groups.entries()) f.row(row, mid, start + step * (i + 0.5));
      return;
    }
    const before = f.width >= 157 * px ? back : { ...back, caption: "Prev" };
    const bw = f.measure(before).w,
      nw = f.measure(next).w,
      cw = f.measure(close).w;
    const total = bw + cw + nw + 12 * px;
    const x = f.x(mid, total);
    const y = Math.min(feet.y + 5 * px, f.bottom - 2 * step) + step / 2;
    if (canBack) f.button(before, x + bw / 2, y);
    f.button(close, x + bw + 6 * px + cw / 2, y);
    if (canTurn) f.button(next, x + total - nw / 2, y);
    if (current.site !== null) f.button(visit, mid, y + step);
  }
  return { draw, stop: () => request.abort() };
}
