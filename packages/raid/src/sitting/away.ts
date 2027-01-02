import { takeAny } from "./carousel.ts";
import { advance, settle } from "./clock.ts";
import { type Away, there } from "./lobby.ts";
import { marked, membersIn, type Sitting, waitingOn } from "./sitting.ts";

const goneFrom =
  (t: Sitting, away: Away, now: number) =>
  (seat: number): boolean => {
    const who = t.seats[seat]?.who;
    return who?.is === "member" && !there(away, who.id, now);
  };

export function passAway(t: Sitting, away: Away, now: number): Sitting {
  const gone = goneFrom(t, away, now);
  const waited = waitingOn(t);
  if (waited.length === 0 || !waited.every(gone) || membersIn(t).every(gone)) return t;
  const next = structuredClone(t);
  for (const seat of waited) passFor(next, seat);
  settle(next, now);
  return next;
}

function passFor(t: Sitting, seat: number): void {
  const { stage } = t;
  if (stage.at === "plan") stage.ready = marked(stage.ready, seat, true);
  else if (stage.at === "fight") stage.done = marked(stage.done, seat, true);
  else if (stage.at === "carousel") takeAny(t, stage, seat);
}

const MOST_PASSED = 64;

export function bringTo(t: Sitting, away: Away, now: number): Sitting {
  let at = advance(t, now);
  for (let n = 0; n < MOST_PASSED; n++) {
    const next = passAway(at, away, now);
    if (next === at) break;
    at = advance(next, now);
  }
  return at;
}
