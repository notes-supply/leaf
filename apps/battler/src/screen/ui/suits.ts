import { type Block, type Row, thing } from "@sequoia-leaf/kit/card.ts";
import { el, shown } from "@sequoia-leaf/kit/dom.ts";
import {
  catalogOf,
  figureIn,
  type FinishedId,
  isFigureId,
  type ItemId,
  type Piece,
  pieceAt,
  type RunView,
  spotOf,
  type UnitKind,
} from "@sequoia-leaf/raid";

import { commandsFor, type Offer, offerOf, offersFor, onOffer, wanters } from "../making.ts";
import { doNow, S } from "../state.ts";
import { headOf } from "./heads.ts";
import { itemRef } from "./refs.ts";

export function wantedBy(run: RunView | null, item: ItemId): HTMLElement | null {
  const kinds = [...new Set(run ? wanters(run, item).map((p) => p.kind) : [])];
  if (kinds.length === 0) return null;
  const names = kinds.map((kind) => (run ? figureIn(catalogOf(run), kind).name : kind)).join(", ");
  return el(
    "span",
    "wantedby",
    { role: "img", "aria-label": `For ${names}` },
    ...kinds.map((k) => shown(headOf(k), 0.5)),
  );
}

function have(id: number, item: FinishedId): void {
  const run = S.run;
  const to = run ? spotOf(run, id) : null;
  const piece = run && to ? pieceAt(run, to) : null;
  if (!run || !to || !piece) return;
  for (const command of commandsFor(offerOf(run, piece, item), to)) if (!doNow(command)?.ok) return;
}

function ending(offer: Offer, id: number): HTMLElement {
  if (offer.how === "needs")
    return el("span", "needs k-dim", {}, "needs", ...offer.needs.map((part) => thing(itemRef(part), { bare: true })));
  if (!onOffer(offer)) return el("span", "k-info-tagged", { text: offer.how === "held" ? "held" : "no room" });
  return el(
    "button",
    "k-btn sm",
    { type: "button", onclick: () => have(id, offer.item) },
    offer.how === "give" ? "Give" : "Make",
  );
}

const row = (label: string, look: string, ...things: Node[]): HTMLElement =>
  el(
    "div",
    `k-info-row ${look}`.trim(),
    {},
    el("span", "k-label", { text: label }),
    el("div", "k-info-things", {}, ...things),
  );

function ownItems(run: RunView, piece: Piece): HTMLElement {
  const held = piece.items.map((item) => el("span", "k-slot k-info-icon", {}, thing(itemRef(item), { bare: true })));
  const lines = offersFor(run, piece).map((offer) =>
    el(
      "div",
      `suit${onOffer(offer) ? " lit" : ""}`,
      {},
      thing(itemRef(offer.item), { lit: onOffer(offer) }),
      ending(offer, piece.id),
    ),
  );
  return el(
    "div",
    "suits",
    {},
    held.length > 0 ? row("Holds", "k-look-icons", ...held) : null,
    row("Good with", "", ...lines),
  );
}

export function itemsOf(
  kind: UnitKind,
  items: readonly ItemId[],
  run: RunView | null,
  own: Piece | undefined,
): { blocks: Block[]; rows: Row[] } {
  if (run && own) return { blocks: [{ body: ownItems(run, own) }], rows: [] };
  const rows: Row[] = [{ label: "Holds", look: "icons", things: items.map((item) => ({ ref: itemRef(item) })) }];
  if (isFigureId(kind))
    rows.push({
      label: "Good with",
      look: "icons",
      things: offersFor(run ?? { rack: {}, era: S.era }, { kind, items: [...items] }).map((offer) => ({
        ref: itemRef(offer.item),
        lit: run !== null && onOffer(offer),
      })),
    });
  return { blocks: [], rows };
}
