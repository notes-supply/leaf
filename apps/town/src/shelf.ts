// What this page knows of items: the shelf from Leaf (every definition, what is sold, held and worn), what each
// member of the live room wears, and this player's own uses on their way. The room's frames come in through
// `itemEars`, which `players.ts` hands the live room.

import type { LiveMember, Slot, ToClient, ToServer } from "@sequoia-leaf/core";
import { member } from "@sequoia-leaf/kit/live.ts";
import { ask } from "@sequoia-leaf/kit/net.ts";
import type { LiveEars } from "@sequoia-leaf/kit/realtime.ts";

import type { Actor } from "./game.ts";
import { afterUse, EMPTY_SHELF, heldWords, type Shelf, shelfOf, type Show, showOf, slotOfKind } from "./wares.ts";

const kept: { shelf: Shelf; loading: Promise<void> | null; stale: boolean; nextC: number } = {
  shelf: EMPTY_SHELF,
  loading: null,
  stale: true,
  // Numbers for `use`, apart from those a chat line takes.
  nextC: 1 << 20,
};
const watchers = new Set<() => void>();

// What each member of the room wears, by player, and each member's player by their number in the room.
const wears = new Map<string, readonly string[]>();
const playerOf = new Map<number, string>();

/** This player's uses sent and not yet answered, by the number the page gave each: the item. */
const asked = new Map<number, string>();
/** When this player may use each gadget again (Leaf's ms), and the last word on a use held back. */
const waits = new Map<string, number>();
const said = new Map<string, string>();

const tell = (): void => {
  for (const fn of watchers) fn();
};

export const shelfNow = (): Shelf => kept.shelf;

export function onShelf(fn: () => void): () => void {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

/** Reads the shelf from Leaf when it may have changed; one read at a time. */
export function loadShelf(): Promise<void> {
  if (member() === null) return Promise.resolve();
  if (kept.loading) return kept.loading;
  if (!kept.stale && kept.shelf.rev >= 0) return Promise.resolve();
  kept.loading = (async () => {
    const answer = await ask("/v1/game/items");
    const read = answer.status === 200 ? shelfOf(answer.body) : null;
    if (read) {
      kept.shelf = read;
      kept.stale = false;
      const me = member()?.id;
      if (me) wears.set(me, read.worn);
    }
    kept.loading = null;
    tell();
  })();
  return kept.loading;
}

/** Reads the shelf again, after something this page did changed it. */
export function reloadShelf(): Promise<void> {
  kept.stale = true;
  return kept.loading ? kept.loading.then(loadShelf) : loadShelf();
}

export function setShelf(next: Shelf): void {
  kept.shelf = next;
  const me = member()?.id;
  if (me) wears.set(me, next.worn);
  tell();
}

/** The look of what `player` wears in `slot`: null for nothing, "" for an item whose look the page does not know. */
export function wornLook(player: string, slot: Slot): string | null {
  const worn = wears.get(player);
  if (worn === undefined) return null;
  for (const id of worn) {
    const w = kept.shelf.wares.get(id);
    if (w && slotOfKind(w.kind) === slot) return w.look ?? "";
  }
  return null;
}

/** Whether anybody in the room wears anything: nothing to look up for anyone while nobody does. */
export const anyWorn = (): boolean => wears.size > 0;

function wear(m: Pick<LiveMember, "id" | "player" | "wears">): void {
  playerOf.set(m.id, m.player);
  if (m.wears && m.wears.length > 0) {
    wears.set(m.player, m.wears);
    if (m.wears.some((id) => !kept.shelf.wares.has(id))) kept.stale = true;
    void loadShelf();
  } else wears.delete(m.player);
}

/** Who wears what as the room is entered, a member comes and goes. */
export const wornIn = {
  welcome(roster: readonly LiveMember[]): void {
    wears.clear();
    playerOf.clear();
    for (const m of roster) wear(m);
    void loadShelf();
  },
  joined: wear,
  left(id: number): void {
    const player = playerOf.get(id);
    playerOf.delete(id);
    if (player !== undefined && player !== member()?.id) wears.delete(player);
  },
};

/** Sends one use of a gadget the player holds; false when there is no room to send it to. */
export function sendUse(send: (m: ToServer) => boolean, item: string, text?: string): boolean {
  const c = kept.nextC++;
  if (!send({ t: "use", c, item, ...(text === undefined ? {} : { text }) })) return false;
  asked.set(c, item);
  said.delete(item);
  tell();
  return true;
}

/** Whether a use of `item` is on its way. */
export function asking(item: string): boolean {
  for (const id of asked.values()) if (id === item) return true;
  return false;
}
export const waitUntil = (item: string): number | undefined => waits.get(item);
export const lastWord = (item: string): string | undefined => said.get(item);

/** The room's item frames: uses shown, wears changed, this player's uses held back, data changed. `actor` finds who used it, `play` shows it. */
export function itemEars(
  actor: (id: number) => Actor | null,
  play: (a: Actor, show: NonNullable<Show>) => void,
): Pick<LiveEars, "used" | "wore" | "held" | "data"> {
  return {
    used(m: Extract<ToClient, { t: "used" }>) {
      const ware = kept.shelf.wares.get(m.item);
      if (m.c !== undefined && asked.delete(m.c)) {
        if (ware) waits.set(m.item, m.at + ware.wait * 1000);
        setShelf(afterUse(kept.shelf, m.item));
      }
      if (!ware) {
        kept.stale = true;
        void loadShelf();
      }
      const a = actor(m.id);
      const show = showOf(ware, m.text, m.drew);
      if (a && show) play(a, show);
    },
    wore(id, worn) {
      const player = playerOf.get(id);
      if (player === undefined) return;
      wear({ id, player, wears: [...worn] });
      if (player === member()?.id) {
        kept.shelf = { ...kept.shelf, worn: [...worn] };
        tell();
      }
    },
    held(c, why, until) {
      const item = asked.get(c);
      if (item === undefined) return;
      asked.delete(c);
      if (why === "waiting" && until !== undefined) waits.set(item, until);
      else said.set(item, heldWords(why, undefined, 0));
      if (why === "not_held") {
        kept.stale = true;
        void loadShelf();
      }
      tell();
    },
    data(name) {
      if (name !== "items") return;
      kept.stale = true;
      void loadShelf();
    },
  };
}
