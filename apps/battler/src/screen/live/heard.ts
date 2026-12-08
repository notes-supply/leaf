import { type Nudge, SITTINGS_ROOM } from "@sequoia-leaf/core";
import { outside } from "@sequoia-leaf/kit/net.ts";
import { joinLive, type LiveEars, type LiveRoom } from "@sequoia-leaf/kit/realtime.ts";

export const POLL_EVERY = 5000;
export const LINGER_MS = 10_000;

export type Opens = (room: string, ears: LiveEars) => LiveRoom;

const H: {
  room: LiveRoom | null;
  hearing: boolean;
  unwanted: number | null;
  letGo: boolean;
  opens: Opens;
} = { room: null, hearing: false, unwanted: null, letGo: false, opens: joinLive };

const nudgeHearers: ((n: Nudge) => void)[] = [];
const hearingHearers: ((hearing: boolean) => void)[] = [];

export const hearing = (): boolean => H.hearing;

export const onNudge = (fn: (n: Nudge) => void): void => void nudgeHearers.push(fn);
export const onHearing = (fn: (hearing: boolean) => void): void => void hearingHearers.push(fn);

function heard(now: boolean): void {
  if (H.hearing === now) return;
  H.hearing = now;
  for (const fn of hearingHearers) fn(now);
}

const ears: LiveEars = {
  welcome: () => heard(true),
  status(s) {
    if (s === "open") return;
    heard(false);
    if (s === "replaced" || s === "signedout") H.letGo = true;
  },
  nudged: (n) => {
    for (const fn of nudgeHearers) fn(n);
  },
};

export function hearLive(wanted: boolean): void {
  const now = outside.now();
  if (wanted) {
    H.unwanted = null;
    if (!H.room && !H.letGo) H.room = H.opens(SITTINGS_ROOM, ears);
    return;
  }
  H.unwanted ??= now;
  if (H.room && now - H.unwanted >= LINGER_MS) {
    H.room.close();
    H.room = null;
    heard(false);
  }
}

export function hearFresh(opens: Opens = joinLive): void {
  H.room?.close();
  Object.assign(H, { room: null, hearing: false, unwanted: null, letGo: false, opens });
  nudgeHearers.length = 0;
  hearingHearers.length = 0;
}
