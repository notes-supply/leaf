import { deck, type Description, register } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { GOLD } from "@sequoia-leaf/kit/palette.ts";
import {
  HOLDS,
  isRackItem,
  type Pickable,
  picksOf,
  type RackItem,
  rackName,
  type RaidNote,
  type RunView,
  TOOLS,
} from "@sequoia-leaf/raid";

import { itemIcon, itemPic } from "../art/icons.ts";
import { burst, fly } from "../fx.ts";
import type { Marks, Seen } from "../gesture.ts";
import { type Drop, dropOf, wanters } from "../making.ts";
import { pawns } from "../pawns.ts";
import { snd } from "../sounds.ts";
import { boardSpot } from "../stage.ts";
import { catalogFor, doOrAsk, S } from "../state.ts";
import { boonDesc, itemDesc } from "./cards.ts";
import { dropOfId, itemOfRef } from "./refs.ts";

export const rackSlot = (kind: RackItem): HTMLElement | null =>
  document.querySelector<HTMLElement>(`#rack [data-item="${kind}"]`);

function tipOf(drop: Drop, done: () => void): Description {
  if (drop.does === "nothing")
    return {
      name: rackName(catalogFor(S.run), drop.item),
      icon: itemIcon(drop.item),
      blocks: [{ body: el("span", "k-coral", { text: drop.why }) }],
    };
  const act = {
    label: drop.does === "make" || drop.does === "boon" ? "Make" : drop.does === "give" ? "Give" : "Use",
    look: "sm wide",
    on: () => {
      done();
      doOrAsk(drop.command);
    },
  };
  if (drop.does === "tongs" || drop.does === "whetstone") {
    const back = drop.does === "tongs" ? drop.items.length : drop.holds;
    const what = back === 1 ? "1 item" : `${back} items`;
    return {
      name: TOOLS[drop.item].name,
      icon: itemIcon(drop.item),
      blocks: [
        {
          body:
            drop.does === "tongs"
              ? `${what} back to the rack.`
              : `${what} each become another of the same sort, at random.`,
        },
      ],
      actions: [act],
    };
  }
  if (drop.does === "make") return { ...itemDesc(catalogFor(S.run), drop.item, null), actions: [act] };
  if (drop.does === "boon") return { ...boonDesc(catalogFor(S.run), drop.boon), actions: [act] };
  return {
    ...itemDesc(catalogFor(S.run), drop.item, null),
    rows: [],
    stats: [{ label: "Holds", value: `${drop.holds}/${HOLDS}` }],
    actions: [act],
  };
}

export function registerDrop(done: () => void): void {
  register("drop", (id) => {
    const named = dropOfId(id);
    const drop = S.run && named ? dropOf(S.run, named.item, named.aim) : null;
    return drop ? tipOf(drop, done) : null;
  });
}

function pickPointed(run: RunView): Pickable | null {
  const choice = picksOf(run)[0];
  if (choice?.kind !== "component") return null;
  const card = document.querySelector<HTMLElement>("#picks [data-pick]:is(:hover, :focus-visible)");
  return (card && choice.options[Number(card.dataset.pick)]) ?? null;
}

export function seenNow(run: RunView | null): Seen {
  const pinned = deck.pinned();
  const named = pinned?.startsWith("drop:") ? dropOfId(pinned.slice(5)) : null;
  return { aim: named?.aim ?? null, item: itemOfRef(deck.pointed) ?? (run ? pickPointed(run) : null) };
}

export function paintRack(run: RunView | null, marks: Pick<Marks, "item" | "pairs" | "pair">): void {
  for (const slot of document.querySelectorAll<HTMLElement>("#rack [data-item]")) {
    const kind = slot.dataset.item;
    if (!isRackItem(kind)) continue;
    slot.classList.toggle("lit", kind === marks.item);
    slot.classList.toggle("pairs", marks.pairs.includes(kind));
    slot.classList.toggle("aimed", kind === marks.pair);
    slot.classList.toggle("wanted", run !== null && wanters(run, kind).length > 0);
  }
}

export function hearMade(notes: readonly RaidNote[]): void {
  for (const note of notes) {
    const at = note.t === "made" ? boardSpot(rackSlot(note.item)) : null;
    if (note.t !== "made" || !at) continue;
    snd.forge();
    burst(at.x, at.y, 14, [GOLD[2], GOLD[1], "#ffffff"], { speed: 30, ttl: 0.5 });
    fly(itemPic(note.item), { x: at.x, y: at.y - 14 }, at, { dur: 0.35, arc: 6 });
  }
}

export function hearRack(notes: readonly RaidNote[]): void {
  for (const note of notes) {
    if (note.t === "melted") snd.sell();
    if (note.t !== "tongs" && note.t !== "whetted") continue;
    const p = pawns.get(note.piece);
    if (!p) continue;
    const from = { x: p.x, y: p.y - 8 };
    if (note.t === "whetted") {
      snd.forge();
      burst(from.x, from.y, 12, [GOLD[2], GOLD[1], "#ffffff"], { speed: 26, ttl: 0.45 });
      continue;
    }
    snd.lift();
    note.items.forEach((item, i) => {
      const to = boardSpot(rackSlot(item)) ?? boardSpot(document.getElementById("rack")) ?? from;
      fly(itemPic(item), from, to, { delay: i * 0.12, dur: 0.5, arc: 20, land: () => snd.give() });
    });
  }
}
