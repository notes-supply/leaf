import { keeperJob, sameSign, SHOPS, turn, type Work } from "@sequoia-leaf/core/keepers.ts";
import type { Walk } from "@sequoia-leaf/country/city/walk.ts";
import { GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { wrap } from "@sequoia-leaf/kit/signs.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { write } from "@sequoia-leaf/kit/text.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { paintJob } from "../art/counter.ts";
import { enamelSign } from "../art/signs.ts";
import { chooseSign, shelf } from "../country/signs.ts";
import type { Action, Words } from "./words.ts";

export function workbench(w: Walk, work: Work | undefined) {
  if (!work) return;
  const trade = SHOPS[work.shop],
    town = w.streets.towns[work.town];
  const job = keeperJob(work, work.moves);
  if (!trade || !town || !job) return;
  const { g, c } = makeCanvas(144, 48, true);
  const lines = job.onSheet || job.solved ? [] : wrap(g, job.status, c.width - 10);
  if (lines.length) {
    c.height += 11 * lines.length;
    g.imageSmoothingEnabled = false;
  }
  paintJob(g, town, job);
  for (const [i, text] of lines.entries()) {
    const y = 48 + i * 11;
    g.fillStyle = INK;
    g.fillRect(0, y, 144, 11);
    write(g, text, 72, y, { align: "center", colour: GOLD[2], shadow: false });
  }
  let answer: string | undefined;
  let busy = false;
  let finished = job.solved && shelf.signs?.earned.some((s) => sameSign(s, work));
  const sign = { town: work.town, shop: work.shop };
  const actions = (): Action[] | undefined => {
    if (!finished) return;
    if (sameSign(shelf.signs?.hung ?? null, sign)) return [];
    return [{ label: "Hang at depot", icon: enamelSign(sign), key: "1", press: () => void take(true) }];
  };
  const take = async (hang = false) => {
    if (busy || w.conversation?.work !== work || !job.solved) return;
    busy = true;
    const error = await chooseSign(
      hang ? { action: "hang", ...sign } : { action: "finish", ...sign, moves: work.moves },
    );
    busy = false;
    if (w.conversation?.work !== work) return;
    if (error) {
      answer = error;
      sfx.boing();
      return;
    }
    finished = true;
    answer = hang ? "It’s up over your depot." : trade.sign + " is on your rack.";
    if (hang) sfx.clank();
    else sfx.twinkle();
  };
  return {
    take: () => void take(),
    actions,
    text: () => answer,
    read: job.solved ? "" : job.status,
    icon: job.solved ? enamelSign(sign) : undefined,
    glow: (key: number) => (job.keys[key]?.down ? GOLD[2] : undefined),
    press(key: number) {
      if (!keeperJob(work, turn(job, work.moves, key))) sfx.boing();
      else job.sound(sfx, key);
    },
    draw(f: Words, x: number, y: number, rows: number) {
      const space = f.bottom - y - Math.min(rows, 2) * f.step;
      const px = Math.min(f.px, Math.floor(f.width / c.width), Math.floor((space - 3 * f.px) / c.height));
      if (px < 1) return y;
      const width = c.width * px,
        height = c.height * px;
      f.g.drawImage(c, f.x(x, width), Math.round(y), width, height);
      return y + height + 3 * f.px;
    },
  };
}
