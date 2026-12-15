/** Follow the first commission from either book without leaving the yard. */
import * as F from "@sequoia-leaf/factory";
import { near, tileNear } from "@sequoia-leaf/factory/test/near.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";

import { button, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef, machineRef, nodeRef, tierRef } from "../src/ui/refs.ts";
import { card, link, type Near, opening, pinned, reveal } from "./line.ts";

export function sideOrders(): F.Yard {
  const y = F.create({ tier: 3, seed: 1 });
  const first = y.board[0];
  if (!first) throw Error("No side order on the board");
  F.stepTo(y, first.starts);
  for (const k of F.ALL_ITEMS) F.deliver(y, k, Math.floor((first.want[k] ?? 0) / 2));
  y.seen = F.here(y);
  return y;
}

export async function inspectSideOrders(j: Journey) {
  await opening(j, "Orders", () => j.press("Orders", 'document.querySelector("button[data-book=orders]")'));
  const row = "#panel [data-order]";
  await j.until("a side order", `document.querySelector('${row}')`);
  for (const id of ["frame", "engine"] as const) {
    const ref = itemRef(F.item(id));
    const name = `document.querySelector('${row} [data-ref="${ref}"] .gl-name')`;
    await reveal(j, name, "book");
    await j.press(id, name);
    await j.until(id, pinned(ref));
    await j.press("Close", button("Close", card + " button"));
  }
  await j.press("Close Orders", button("Close", "#panel > .k-head button"));
}

/** Leave the last good a belt short of the depot. Joining the line earns the real notice. */
export function oneBeltShort(y: F.Yard) {
  const want = y.hand === -1 ? null : F.GOALS[y.hand]?.want;
  if (!want) throw Error("No commission in hand");
  const needs = F.ALL_ITEMS.filter((k) => want[k]);
  const last = needs[0];
  if (last === undefined) throw Error("Nothing to deliver");
  for (const k of needs) F.deliver(y, k, (want[k] ?? 0) - Number(k === last));
  must(y, { do: "build", kind: "belt", ...near(-3, 0), dir: 0 });
  y.item[tileNear(-3, 0)] = last;
  y.history = [];
  y.seen = F.here(y);
}

async function fromBook(j: Journey, row: string, ref: string) {
  const target = `document.querySelector('${row} [data-ref="${ref}"]')`;
  await reveal(j, target, "book");
  await j.press(ref, target);
  await j.until(ref, pinned(ref));
  await j.press("Close", button("Close", card + " button"));
}

export async function inspectCommission(j: Journey) {
  const goal = nodeRef(F.goal("banners"));
  const depot = machineRef(F.DEPOT);
  const step = tierRef(2);
  const book = (id: string) => j.press(id, `document.querySelector("button[data-book=${id}]")`);
  const row = `#panel .goal:has([data-goal="banners"])`;
  const close = () => j.press("Close", button("Close", card + " button"));
  const follow = async (label: string, ref: string, area: string) => {
    const target = link(ref, area);
    await reveal(j, target);
    await j.press(label, target);
    await j.until(label, pinned(ref));
    await j.press("Back", button("Back", card + " button"));
    await j.until("back at the commission", pinned(goal));
  };
  await book("tier");
  await j.press("Banner poles", `document.querySelector('${row} .gh-what')`);
  await j.until("the tier it opens", `${pinned(goal)} && ${link(step, ".k-info-glance")}`);
  await j.picture("commission-in-hand");
  await follow("Next tier", step, ".k-info-glance");
  await follow("Depot", depot, ".k-info-blocks");
  await follow("Engine", itemRef(F.item("engine")), ".k-info-blocks");
  await follow("This tier", tierRef(1), ".k-info-tag");
  await close();
  await j.input("key", "Escape");

  await book("orders");
  await fromBook(j, row + " .k-read", depot);
  await fromBook(j, row + " .k-read", step);
  await j.press("Close Orders", button("Close", "#panel > .k-head button"));
}

export async function finishCommission(j: Journey, reach: Near) {
  const gap = await reach(-2, 0);
  await j.press("Belt", button("Belt", "#tools button"));
  await j.tap("Join the last belt to the depot", gap);
  const build = button("Build", "#hand button");
  await j.until("a belt or its preview", `${build} || ${button("Undo: Belt")}`);
  if (await j.read(`!!${build}`)) await j.press("Build", build);
  await j.until("a belt beside the depot", button("Undo: Belt"));
  await j.input("key", "Escape");
  const notice = 'document.querySelector("#books [data-book=notices][data-n]")';
  await j.until("the notice for the first commission", notice);
  await j.press("Notices", notice);
  const row = `#panel .goal:has([data-goal="banners"])`;
  const next = nodeRef(F.goal("hall"));
  await j.until("the next commission", `document.querySelector('${row} .k-say [data-ref="${next}"]')`);
  await fromBook(j, row, tierRef(2));
  await j.picture("commission-done");
  await fromBook(j, row + " .k-say", next);
  await j.input("key", "Escape");
}
