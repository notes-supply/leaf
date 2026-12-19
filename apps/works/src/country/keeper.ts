/** A counter stays put through board polls. Only the presses are local. A sign appears when Leaf awards it. */
import { keeperJob, sameSign, SHOPS, type ShopSign, turn } from "@sequoia-leaf/core/keepers.ts";
import { el, pic, shown } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { makeCanvas, must } from "@sequoia-leaf/kit/util.ts";
import type { Town } from "@sequoia-leaf/world";

import { paintJob } from "../art/counter.ts";
import { enamelSign } from "../art/signs.ts";
import { chooseSign, shelf } from "./signs.ts";

export type Counter = ReturnType<typeof makeCounter>;
export function makeCounter(sign: ShopSign, town: Town) {
  const trade = must(SHOPS[sign.shop], "shop");
  const { c, g } = makeCanvas(144, 48, true);
  const title = el("div", "k-read");
  const score = el("div", "k-read k-gold", { role: "status" });
  const tools = el("div", "c-tools");
  const body = el("div", "c-work", {}, title, shown(c), score);
  let moves: number[] = [];
  let job = must(keeperJob(sign, moves), "job");
  let saving = false;
  let error: string | null = null;
  const earned = () => shelf.signs?.earned.some((s) => sameSign(s, sign)) ?? false;
  const label = el("span", "k-dim");
  const reward = el(
    "div",
    "k-row c-reward",
    {},
    pic(enamelSign(sign)),
    el("div", "k-s", {}, label, el("strong", "", {}, trade.sign)),
  );
  const hang = el("button", "k-btn gold", { type: "button", onclick: () => void save(!earned()) });

  function sync() {
    const owned = earned();
    const up = sameSign(shelf.signs?.hung ?? null, sign);
    label.textContent = owned ? "Depot signs" : "Earn";
    hang.disabled = saving || up || (!owned && (!job.solved || !error));
    hang.textContent = up ? "On depot" : !owned && error ? "Try again" : "Hang at depot";
  }

  async function save(finish: boolean) {
    if (saving) return;
    saving = true;
    sync();
    error = await chooseSign(finish ? { action: "finish", ...sign, moves } : { action: "hang", ...sign });
    saving = false;
    if (!error && body.isConnected) {
      if (finish) sfx.twinkle();
      else sfx.clank();
    }
    refresh();
  }

  function play(key: number) {
    if (job.solved || saving) return;
    const steps = turn(job, moves, key);
    const next = keeperJob(sign, steps);
    if (!next) {
      sfx.boing();
      score.textContent = job.hint ?? "";
      return;
    }
    job.sound(sfx, key);
    moves = steps;
    job = next;
    error = null;
    refresh();
    if (job.solved && !earned()) void save(true);
  }

  const keys = job.keys.map(({ label: name }, i) =>
    el("button", "k-btn sm wood", { type: "button", onclick: () => play(i) }, name),
  );
  tools.append(...keys);
  function refresh() {
    title.textContent = job.task;
    score.textContent = error ?? (job.solved ? `“${trade.thanks}”` : job.status);
    paintJob(g, town, job);
    for (const [i, key] of keys.entries()) {
      const { locked, down } = job.keys[i] ?? {};
      key.disabled = job.solved || !!locked;
      if (down !== undefined) {
        key.setAttribute("aria-pressed", String(down));
        key.classList.toggle("wood", !down);
        key.classList.toggle("gold", down);
      }
    }
    sync();
  }
  refresh();
  return { sign, body, tools, reward, hang, sync };
}
