/** A counter stays put through board polls. Only the presses are local. A sign appears when Leaf awards it. */
import { type KeeperJob, keeperJob, MIXES, sameSign, SHOPS, type ShopSign } from "@sequoia-leaf/core/keepers.ts";
import { el, pic, shown } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { makeCanvas, must } from "@sequoia-leaf/kit/util.ts";
import type { Town } from "@sequoia-leaf/world";

import { paintJob } from "../art/counter.ts";
import { enamelSign } from "../art/signs.ts";
import { chooseSign, shelf } from "./signs.ts";

const thanks: Record<KeeperJob["kind"], string> = {
  press: "That one’s for the window.",
  flour: "Good. This pie goes on a higher shelf.",
  clocks: "Quick, before they disagree.",
  dye: "I said dye the cloth.",
  trees: "Mind the roof in about 80 years.",
  lamps: "There’s the last cart now.",
  song: "You’re in. Bring your own tin.",
  cone: "Hold it very, very straight.",
};

function task(job: KeeperJob): [string, string] {
  switch (job.kind) {
    case "press":
      return ["Match the stamp on the left.", job.rolls.map((r) => (r ? "Turn" : "Set")).join("  ·  ")];
    case "flour":
      return [
        `Weigh ${job.want} oz of flour.`,
        `${job.total} oz${job.total > job.want ? "  ·  A paw on the scales" : ""}`,
      ];
    case "clocks":
      return [`Set both clocks to ${job.want} o’clock.`, `Left ${job.left}  ·  Right ${job.right}`];
    case "dye":
      return [
        "Mix 2 colours for each duck.",
        `${MIXES[job.want[job.done] ?? 0]}  ·  ${job.first === null ? "Pick 2" : job.keys[job.first] + " + ?"}`,
      ];
    case "trees":
      return ["Plant the shortest tree first.", `${job.planted} / ${job.heights.length} planted`];
    case "lamps":
      return ["Light all 5 lamps.", "Each switch flips its neighbours too."];
    case "song":
      return [
        "Play the tune from left to right.",
        job.want.map((m, i) => (i < job.done ? "·" : job.keys[m])).join("  "),
      ];
    case "cone":
      return [
        "Copy the cone from the bottom up.",
        job.want.map((m, i) => (i < job.done ? "·" : job.keys[m])).join("  "),
      ];
  }
}

function sound(job: KeeperJob, key: number) {
  switch (job.kind) {
    case "press":
      sfx.paper();
      break;
    case "flour":
    case "clocks":
    case "lamps":
      sfx.clank();
      break;
    case "song":
      sfx.pluck([0, 2, 3, 4][key] ?? 0);
      break;
    case "dye":
    case "trees":
    case "cone":
      sfx.pop();
  }
}

/** Turning a drum three times, or a switch twice, leaves no net turn to send.
 * Keep even the longest experiments small. The other puzzles have at most six moves. */
function turn(job: KeeperJob, moves: number[], key: number): number[] {
  const cycle =
    job.kind === "clocks"
      ? key === 1
        ? 4
        : 12
      : job.kind === "press"
        ? 3
        : job.kind === "lamps" || job.kind === "flour"
          ? 2
          : 0;
  if (cycle && moves.filter((m) => m === key).length === cycle - 1) return moves.filter((m) => m !== key);
  return [...moves, key];
}

export type Counter = ReturnType<typeof makeCounter>;
export function makeCounter(sign: ShopSign, town: Town) {
  const trade = must(SHOPS[sign.shop], "shop");
  const { c, g } = makeCanvas(144, 48, true);
  const title = el("div", "k-read");
  const score = el("div", "k-read k-gold", { role: "status" });
  const tools = el("div", "c-tools");
  const body = el("div", "c-work", {}, title, shown(c), score, tools);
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
      const hint =
        job.kind === "trees"
          ? `Plant ${job.planted + 1} ft next.`
          : job.kind === "dye"
            ? `Try ${job.keys.find((_, i) => keeperJob(sign, [...moves, i]))}.`
            : job.kind === "song" || job.kind === "cone"
              ? `Next up is ${job.keys[job.want[job.done] ?? 0]}.`
              : "";
      score.textContent = hint;
      return;
    }
    sound(job, key);
    moves = steps;
    job = next;
    error = null;
    refresh();
    if (job.solved && !earned()) void save(true);
  }

  const keys = job.keys.map((name, i) =>
    el("button", "k-btn sm wood", { type: "button", onclick: () => play(i) }, name),
  );
  tools.append(...keys);
  function refresh() {
    const [what, say] = task(job);
    title.textContent = what;
    score.textContent = error ?? (job.solved ? `“${thanks[job.kind]}”` : say);
    paintJob(g, town, job);
    for (const [i, key] of keys.entries()) {
      const planted = job.kind === "trees" && (job.heights[i] ?? 0) <= job.planted;
      const down =
        job.kind === "flour"
          ? job.on[i]
          : job.kind === "lamps"
            ? job.lit[i]
            : job.kind === "dye"
              ? job.first === i
              : undefined;
      key.disabled = job.solved || planted;
      if (down !== undefined) {
        key.setAttribute("aria-pressed", String(down));
        key.classList.toggle("wood", !down);
        key.classList.toggle("gold", down);
      }
    }
    sync();
  }
  refresh();
  return { sign, body, reward, hang, sync };
}
