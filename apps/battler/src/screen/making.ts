import {
  type BoonId,
  type Catalog,
  catalogOf,
  type ComponentId,
  countOn,
  type FinishedId,
  forgeItems,
  giveItem,
  GOOD_WITH,
  halvesOf,
  HOLDS,
  isComponentId,
  isEmblemId,
  isFinishedId,
  isItemId,
  isToolId,
  type ItemId,
  kindsOn,
  legal,
  type Note,
  type Piece,
  type PlanningCommand,
  type Predicted,
  type RackItem,
  type RunView,
  type Spot,
  spotOf,
  toolRefusal,
  useTongs,
} from "@sequoia-leaf/raid";

export type Holder = Pick<Piece, "kind" | "items">;

const looseOf = (holder: Holder): ComponentId | undefined => holder.items.find(isComponentId);
const isHalf = (cat: Catalog, item: FinishedId, part: ItemId | undefined): boolean =>
  halvesOf(cat, item).some((c) => c === part);

const roomFor = (cat: Catalog, holder: Holder, item: FinishedId): boolean =>
  holder.items.length < HOLDS || isHalf(cat, item, looseOf(holder));

export const wants = (cat: Catalog, holder: Holder, item: FinishedId): boolean =>
  GOOD_WITH[holder.kind].includes(item) && !holder.items.includes(item) && roomFor(cat, holder, item);

export function wanters(run: Pick<RunView, "board" | "era">, item: RackItem): Piece[] {
  if (isToolId(item)) return [];
  const cat = catalogOf(run);
  const made = isFinishedId(item) ? [item] : cat.ids.finished.filter((id) => isHalf(cat, id, item));
  return run.board.flatMap((p) => (p && made.some((id) => wants(cat, p, id)) ? [p] : []));
}

export type Offer = { readonly item: FinishedId } & (
  | { readonly how: "give" | "make"; readonly give: ItemId }
  | { readonly how: "make"; readonly forge: readonly [ComponentId, ComponentId] }
  | { readonly how: "needs"; readonly needs: readonly ComponentId[] }
  | { readonly how: "held" | "full" }
);

const bothOn = (run: Pick<RunView, "rack">, a: ItemId, b: ItemId): boolean =>
  a === b ? countOn(run.rack, a) >= 2 : countOn(run.rack, a) > 0 && countOn(run.rack, b) > 0;

export function offerOf(run: Pick<RunView, "rack" | "era">, holder: Holder, item: FinishedId): Offer {
  const cat = catalogOf(run);
  if (holder.items.includes(item)) return { item, how: "held" };
  if (!roomFor(cat, holder, item)) return { item, how: "full" };
  const [a, b] = halvesOf(cat, item);
  const loose = looseOf(holder);
  const free = holder.items.length < HOLDS;
  if (free && countOn(run.rack, item) > 0) return { item, how: "give", give: item };
  const other = loose === a ? b : loose === b ? a : undefined;
  if (other !== undefined && countOn(run.rack, other) > 0) return { item, how: "make", give: other };
  if (free && bothOn(run, a, b)) return { item, how: "make", forge: [a, b] };
  const at = new Map<ItemId, number>([a, b].map((part) => [part, countOn(run.rack, part)]));
  if (other !== undefined && loose !== undefined) at.set(loose, (at.get(loose) ?? 0) + 1);
  const needs = [a, b].filter((part) => {
    const n = at.get(part) ?? 0;
    at.set(part, n - 1);
    return n <= 0;
  });
  return { item, how: "needs", needs };
}
export const offersFor = (run: Pick<RunView, "rack" | "era">, holder: Holder): Offer[] =>
  GOOD_WITH[holder.kind].map((item) => offerOf(run, holder, item));

export const onOffer = (offer: Offer): boolean => offer.how === "give" || offer.how === "make";

export function commandsFor(offer: Offer, to: Spot): Predicted[] {
  if ("give" in offer) return [{ do: "give", item: offer.give, to }];
  if (!("forge" in offer)) return [];
  const [item, other] = offer.forge;
  return [
    { do: "forge", item, with: other },
    { do: "give", item: offer.item, to },
  ];
}

export type Aim = { readonly piece: number } | { readonly rack: RackItem };

export const aimKey = (aim: Aim | null): string =>
  aim === null ? "" : "piece" in aim ? `piece:${aim.piece}` : `rack:${aim.rack}`;

export function commandOf(run: RunView, item: RackItem, aim: Aim): PlanningCommand | null {
  if ("rack" in aim) return isItemId(item) && isItemId(aim.rack) ? { do: "forge", item: aim.rack, with: item } : null;
  const to = spotOf(run, aim.piece);
  if (!to) return null;
  if (item === "tongs") return { do: "tongs", to };
  if (item === "whetstone") return { do: "whetstone", to };
  return { do: "give", item, to };
}

export const pairsOf = (run: RunView, item: RackItem): ItemId[] =>
  isItemId(item)
    ? kindsOn(run.rack).flatMap((other) =>
        isItemId(other) && legal(run, { do: "forge", item: other, with: item }) ? [other] : [],
      )
    : [];

export type Drop = { readonly command: PlanningCommand } & (
  | { readonly does: "make"; readonly item: ItemId }
  | { readonly does: "boon"; readonly item: ItemId; readonly boon: BoonId }
  | { readonly does: "give"; readonly item: ItemId; readonly holds: number }
  | { readonly does: "tongs"; readonly item: "tongs"; readonly items: readonly ItemId[] }
  | { readonly does: "whetstone"; readonly item: "whetstone"; readonly holds: number }
  | { readonly does: "nothing"; readonly item: RackItem; readonly why: string }
);

const pieceHolds = (run: RunView, to: Spot): number =>
  (to.on === "board" ? run.board[to.at] : run.bench[to.at])?.items.filter((i) => !isEmblemId(i)).length ?? 0;

function toolDrop(run: RunView, command: Extract<PlanningCommand, { do: "tongs" | "whetstone" }>): Drop | null {
  const no = toolRefusal(run, command.do, command.to);
  if (no) return { does: "nothing", item: command.do, why: no.why, command };
  if (command.do === "whetstone")
    return { does: "whetstone", item: "whetstone", holds: pieceHolds(run, command.to), command };
  const done = useTongs(structuredClone(run), command.to);
  const took = done.ok ? done.notes.find((n) => n.t === "tongs") : undefined;
  return took?.t === "tongs" ? { does: "tongs", item: "tongs", items: took.items, command } : null;
}

function boonDrop(notes: readonly Note[], command: PlanningCommand, item: ItemId): Drop | null {
  const made = notes.find((n) => n.t === "boon");
  return made?.t === "boon" ? { does: "boon", item, boon: made.boon, command } : null;
}

export function dropOf(run: RunView, item: RackItem, aim: Aim): Drop | null {
  const command = commandOf(run, item, aim);
  if (countOn(run.rack, item) === 0 || !command) return null;
  if (command.do === "tongs" || command.do === "whetstone") return toolDrop(run, command);
  if (command.do === "forge") return forgeDrop(structuredClone(run), command);
  return command.do === "give" ? giveDrop(structuredClone(run), command) : null;
}
function forgeDrop(copy: RunView, command: Extract<PlanningCommand, { do: "forge" }>): Drop | null {
  const done = forgeItems(copy, command.item, command.with);
  if (!done.ok) return null;
  const made = done.notes.find((n) => n.t === "made");
  const boon = boonDrop(done.notes, command, command.item);
  return boon ?? (made?.t === "made" ? { does: "make", item: made.item, command } : null);
}
function giveDrop(copy: RunView, command: Extract<PlanningCommand, { do: "give" }>): Drop | null {
  const done = giveItem(copy, command.item, command.to);
  if (!done.ok) return { does: "nothing", item: command.item, why: done.why, command };
  const gave = done.notes.find((n) => n.t === "gave");
  const boon = boonDrop(done.notes, command, command.item);
  if (boon || gave?.t !== "gave") return boon;
  return gave.forged
    ? { does: "make", item: gave.forged, command }
    : { does: "give", item: command.item, holds: gave.holds.length, command };
}
