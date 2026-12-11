/**
 * Whether the neighbours' yards run live this frame (`run.ts`): an extra the frame earns, never one it pays for.
 * Never on a device that draws art pixels only (a software renderer, `resolution.fine`) or whose picture has been
 * lowered for frames that ran short; there they stay the pictures kept of them. Elsewhere only while the page's own
 * frames keep the screen's pace and the card keeps up: they stop as soon as one frame in ten runs short, and come
 * back only after a whole run of frames on time and a wait that doubles each time they had to stop. The yard you are
 * in is not held back by it: it runs whatever the frame's time (`runInView`).
 */
import { screenFrameMs } from "@sequoia-leaf/kit/pace.ts";

/** Frames looked back over. */
const WINDOW = 60;
/** A frame this many of the screen's long, or the card behind, runs short. */
const SHORT = 1.5;
/** No frame quicker than this runs short, in milliseconds: faster than any screen (a page drawn without pacing). */
const QUICK = 4;
/** More short frames than this share, and they stop. */
const STOP = 0.1;
/** No more than this share, over a whole window, and they may run again. */
const GO = 0.02;
/** Milliseconds they wait before running again, the first time and at most. */
const WAIT = [5000, 120_000] as const;
/** Running this long without a stop, the wait is the first again. */
const FORGIVE = 60_000;
/** A gap this long between frames is a page put away, not a short frame. */
const AWAY = 1000;

const gate = {
  live: false,
  last: 0,
  since: 0,
  short: new Uint8Array(WINDOW),
  n: 0,
  until: 0,
  wait: WAIT[0] as number,
};

const shortShare = (): number => {
  const k = Math.min(gate.n, WINDOW);
  let s = 0;
  for (let i = 0; i < k; i++) s += gate.short[i] ?? 0;
  return k === 0 ? 0 : s / k;
};

/**
 * A frame at `now` (milliseconds): whether the neighbours run live in it. `fine`: the device draws the screen's own
 * pixels and has not been lowered; `behind`: the card is behind the page (null where it cannot say); `resting`: the
 * page rests (unwatched), and nothing is counted or changed.
 */
export function liveNeighbours(fine: boolean, behind: boolean | null, resting: boolean, now: number): boolean {
  if (!fine) {
    gate.live = false;
    gate.n = 0;
    return false;
  }
  const dt = gate.last === 0 ? AWAY : now - gate.last;
  gate.last = now;
  if (resting) return gate.live;
  if (dt >= AWAY) {
    gate.n = 0;
    return gate.live;
  }
  gate.short[gate.n % WINDOW] = (dt > QUICK && dt > screenFrameMs() * SHORT) || behind === true ? 1 : 0;
  gate.n++;
  const share = shortShare();
  if (gate.live && share > STOP) {
    gate.live = false;
    gate.until = now + gate.wait;
    gate.wait = Math.min(gate.wait * 2, WAIT[1]);
    gate.n = 0;
  } else if (!gate.live && gate.n >= WINDOW && share <= GO && now >= gate.until) {
    gate.live = true;
    gate.since = now;
  } else if (gate.live && now - gate.since > FORGIVE) gate.wait = WAIT[0];
  return gate.live;
}
