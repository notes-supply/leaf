/**
 * A watch (`docs/COUNTRY.md` 8 and 11): a player in the country's room also told what one visit's
 * room (`visitRoom`), or one of its yards' (`yardRoom`), is told, each batch Leaf keeps of that yard and that it changed (`Watchers`),
 * without being in it, counted in it or seen by it. A player's page in the country follows a
 * neighbour's yard so, as Live holds one room a connection. One watch a player, kept with their
 * place: a `watch` of another room changes it, of none ends it, and leaving the country ends it.
 */
import { COUNTRY_ROOM, type CountryToClient, type ToClient, visitOwnerOf, yardRoomOf } from "@sequoia-leaf/core";

import type { Player } from "./player.ts";
import type { Watchers } from "./watchers.ts";

/** Ends a player's watch, if they keep one. */
export function unwatch(p: Player): void {
  p.watch?.stop();
  p.watch = null;
}

/**
 * Has a player watch a visit's room (or none), and says so (`watching`): only a player in the
 * country's room may, and only a visit's room; anything else is answered as an error and changes
 * nothing.
 */
export function watch(p: Player, room: string | null, watchers: Watchers["Service"]): CountryToClient | ToClient {
  const inCountry = p.place.at === "room" && p.place.room.kindName === COUNTRY_ROOM;
  if (!inCountry) return { t: "error", code: "not_in_room" };
  // A visit's room (every command done to a player's state) or one yard's (`yardRoom`: the commands that name it).
  if (room !== null && visitOwnerOf(room) === undefined && yardRoomOf(room) === undefined)
    return { t: "error", code: "unknown_room" };
  if (room === p.watch?.room) return { t: "watching", room };
  unwatch(p);
  if (room !== null) p.watch = { room, stop: watchers.hear(room, p) };
  return { t: "watching", room };
}
