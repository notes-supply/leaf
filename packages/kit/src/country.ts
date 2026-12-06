/**
 * The country, the game's side: being in the country's room on Leaf (core's `COUNTRY_ROOM`; the
 * wire is core's `country.ts`, the room `apps/api/src/live/country.ts`), among thousands, hearing
 * only those near. It is a room of `joinLive`'s (`realtime.ts`), which keeps the connection open,
 * comes back after a drop and paces the player's moves; this reads what only the country says.
 *
 * What a page knows of the country starts at a welcome, each time: who the player hears (the
 * welcome's roster, themselves too), then where they are (a frame of motion), then the marks they
 * hear. After it, whoever comes into hearing (`met`, a frame of their motion following), whoever
 * leaves it (`parted`), their motion as it changes, what they do (`act`), and marks put, changed and
 * gone (`marks`). Nothing heard before a welcome counts. The player is heard by nobody until they
 * say where they are (`move`): say it as soon as the page knows.
 *
 * It draws nobody. A page asks it each frame where somebody is to be drawn (`sample`): their motion
 * `INTERP_MS` behind the newest frames as they reach the page, as `realtime.ts` has it in any room.
 *
 * A watch (`watch`): the page may also be told what one visit's room is told (each batch done to that
 * yard, `did`; that it changed, `changed`), without being in it, as a visit's room hands them; one
 * at a time. Leaf says when it watches (`watching`), and what that room is told comes after that and
 * not before: the page reads the yard again then, as a visit does at its room's welcome. After each
 * welcome the kit says again what it would watch, nothing too, once a watch was ever asked for: a
 * reconnect keeps a watch, and one ended while the connection was down is ended there.
 */
import {
  COUNTRY_ROOM,
  type CountryToClient,
  decodeCountryFrame,
  encodeCountryMove,
  type Going,
  type LiveMember,
  type Mark,
  type Mode,
  readCountry,
} from "@sequoia-leaf/core";

import { outside } from "./net.ts";
import { Playout, Track } from "./playout.ts";
import { joinLive, type LiveEars, type LiveStatus, type RoomState, type Step } from "./realtime.ts";

export type { Going, Mark, Mode } from "@sequoia-leaf/core";

/** What a page hears from the country. Every one is optional. */
export interface CountryEars {
  /** In the room (again, after a reconnect): who the player hears, themselves too. Anybody heard of before and not among them is out of hearing. */
  welcome?(you: number, roster: readonly LiveMember[]): void;
  /** These came into the player's hearing. */
  met?(people: readonly LiveMember[]): void;
  /** These left the player's hearing, or the room. */
  parted?(ids: readonly number[]): void;
  act?(id: number, kind: string, arg: string): void;
  /** Marks that came into the player's hearing or changed (`put`), and those dropped or out of hearing (`gone`). */
  marks?(put: readonly Mark[], gone: readonly string[]): void;
  /** Leaf watches this visit's room for the page now (`watch`), or none. */
  watching?(room: string | null): void;
  /** What the watched visit's room is told, as a visit's room hands it (`LiveEars`). */
  did?: LiveEars["did"];
  changed?: LiveEars["changed"];
  status?(s: LiveStatus): void;
}

export interface CountryLive {
  /** Who the player hears, themselves too, by their number in the room. */
  people(): ReadonlyMap<number, LiveMember>;
  /** The marks the player hears, by key. */
  marks(): ReadonlyMap<string, Mark>;
  /** The player's own number in the room, once in it. */
  you(): number | null;
  /**
   * Says where the player is (whole units of the country), how they move and how they go, `jumped`
   * when they did not go there: paced as any room's moves (`LiveRoom.move`).
   */
  move(step: Step, mode: Mode, jumped?: boolean): void;
  /** Something the player did that whoever hears them sees once: one of core's `ACTS`. */
  act(kind: string, arg: string): void;
  /** Watches a visit's room (core's `visitRoom`) beside the country, or none (`null`); one at a time. */
  watch(room: string | null): void;
  /** Where somebody heard is to be drawn now, and how they go. */
  sample(id: number): Going | null;
  /** Where the page stands with the room just now (`RoomState`). */
  state(): RoomState;
  /** Leaves the room and closes the connection for good. */
  close(): void;
}

/** Somebody the player hears, with their motion as it came. */
type Heard = LiveMember & { readonly track: Track<Going> };
const heard = (m: LiveMember): Heard => ({ ...m, track: new Track<Going>() });

/**
 * Puts the player in the country, live (`joinLive`), and keeps what they hear of it. Without Leaf
 * it does nothing, and nobody is ever there.
 */
export function joinCountry(ears: CountryEars = {}): CountryLive {
  const people = new Map<number, Heard>();
  const marks = new Map<string, Mark>();
  let you: number | null = null;
  let playout = new Playout();
  /** How the player goes, as the page last said: what their next move is sent with. */
  let mode: Mode = "foot";
  /** What the page last asked to watch (a visit's room, or nothing), said again at each welcome; never asked, nothing is said. */
  let watched: string | null | undefined;

  const hear = (m: CountryToClient): void => {
    switch (m.t) {
      case "met":
        for (const p of m.people) people.set(p.id, heard(p));
        return ears.met?.(m.people);
      case "parted":
        for (const id of m.ids) people.delete(id);
        return ears.parted?.(m.ids);
      case "marks":
        for (const key of m.gone) marks.delete(key);
        for (const mark of m.put) marks.set(mark.key, mark);
        return ears.marks?.(m.put, m.gone);
      case "watching":
        return ears.watching?.(m.room);
    }
  };
  const said = (text: string): void => {
    const m = readCountry(text);
    if (m !== null) hear(m);
  };
  const moved = (data: ArrayBuffer): void => {
    const frame = decodeCountryFrame(new Uint8Array(data));
    if (frame === null) return;
    playout.heard(frame.time, outside.now());
    for (const e of frame.entries) if (e.id !== you) people.get(e.id)?.track.add(frame.time, e);
  };

  const live = joinLive(
    COUNTRY_ROOM,
    {
      welcome(id, _room, roster) {
        you = id;
        playout = new Playout();
        people.clear();
        marks.clear();
        for (const m of roster) people.set(m.id, heard(m));
        ears.welcome?.(id, roster);
        if (watched !== undefined) live.send({ t: "watch", room: watched });
      },
      did: (rev, did, after, ids, room) => ears.did?.(rev, did, after, ids, room),
      changed: (rev, room) => ears.changed?.(rev, room),
      act: (id, kind, arg) => (people.has(id) ? ears.act?.(id, kind, arg) : undefined),
      own: (frame) => (typeof frame === "string" ? said(frame) : moved(frame)),
      status: (s) => ears.status?.(s),
    },
    (seq, m) => encodeCountryMove(seq, { ...m, mode }),
  );

  return {
    people: () => people,
    marks: () => marks,
    you: () => you,
    move(step, going, jumped = false) {
      mode = going;
      // The mode is in what the page says, so that a change of it alone is sent.
      const goes = { ...step, mode };
      live.move(goes, jumped);
    },
    act: (kind, arg) => live.act(kind, arg),
    watch(room) {
      watched = room;
      live.send({ t: "watch", room });
    },
    sample(id) {
      const time = playout.time(outside.now());
      return time === null ? null : (people.get(id)?.track.at(time) ?? null);
    },
    state: () => live.state(),
    close: () => live.close(),
  };
}
