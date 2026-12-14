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

export interface CountryEars {
  welcome?(you: number, roster: readonly LiveMember[], restarted: boolean): void;
  met?(people: readonly LiveMember[]): void;
  parted?(ids: readonly number[]): void;
  act?(id: number, kind: string, arg: string): void;
  marks?(put: readonly Mark[], gone: readonly string[]): void;
  watching?(room: string | null): void;
  did?: LiveEars["did"];
  changed?: LiveEars["changed"];
  status?(s: LiveStatus): void;
}

export interface CountryLive {
  people(): ReadonlyMap<number, LiveMember>;
  marks(): ReadonlyMap<string, Mark>;
  you(): number | null;
  move(step: Step, mode: Mode, jumped?: boolean): void;
  act(kind: string, arg: string): void;
  watch(room: string | null): void;
  sample(id: number): Going | null;
  state(): RoomState;
  close(): void;
}

type Heard = LiveMember & { readonly track: Track<Going> };
const heard = (m: LiveMember): Heard => ({ ...m, track: new Track<Going>() });

export function joinCountry(ears: CountryEars = {}): CountryLive {
  const people = new Map<number, Heard>();
  const marks = new Map<string, Mark>();
  let you: number | null = null;
  let playout = new Playout();
  let mode: Mode = "foot";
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
      welcome(id, _room, roster, restarted) {
        you = id;
        playout = new Playout();
        people.clear();
        marks.clear();
        for (const m of roster) people.set(m.id, heard(m));
        ears.welcome?.(id, roster, restarted);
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
