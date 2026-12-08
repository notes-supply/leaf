/**
 * A state Leaf is still bringing up to date (`openPlay`): while it does, a read is answered 202
 * `catching_up` with how far along it is (`CatchingUp`). The page is told, and asks again every
 * `CATCHING_EVERY`, for as long as that takes: it is never a trouble.
 */
import { type Answer, isRecord } from "./net.ts";

/**
 * How far along Leaf is in bringing a state up to date, as a read answered 202 `catching_up` says: in
 * milliseconds of the state's own time since it began (`done` of `of`), and how many catch-ups go
 * before its own first slice (`ahead`, none once it has begun).
 */
export interface CatchingUp {
  readonly done: number;
  readonly of: number;
  readonly ahead: number;
}

/** How often a page asks again for a state Leaf is still bringing up to date: every two seconds. */
export const CATCHING_EVERY = 2000;

/** What a page opening a play is told while it waits, and how often it asks again (`CATCHING_EVERY`, in milliseconds). */
export interface Catching {
  readonly catching?: (said: CatchingUp) => void;
  readonly catchingEvery?: number;
}

/** What a read answered 202 `catching_up` says of how far along it is; null for any other answer. */
export function catchingOf(reply: Answer): CatchingUp | null {
  if (reply.status !== 202 || !isRecord(reply.body) || reply.body.code !== "catching_up") return null;
  const said = reply.body.catchingUp;
  if (!isRecord(said)) return null;
  const { done, of, ahead } = said;
  return typeof done === "number" && typeof of === "number" && typeof ahead === "number" ? { done, of, ahead } : null;
}

/** How a page waits on Leaf while it asks (`caughtUp`): whether it has stopped, and a wait of so many milliseconds. */
export interface Waiting {
  readonly stopped: () => boolean;
  readonly wait: (ms: number) => Promise<void>;
}

/**
 * Asks (`asking`), and while Leaf answers that it is still bringing the state up to date, tells the
 * page (`Catching.catching`) and asks again in a while, until another answer comes or the page stops.
 */
export async function caughtUp(asking: () => Promise<Answer>, page: Catching, waiting: Waiting): Promise<Answer> {
  const reply = await asking();
  const said = catchingOf(reply);
  if (said === null || waiting.stopped()) return reply;
  page.catching?.(said);
  await waiting.wait(page.catchingEvery ?? CATCHING_EVERY);
  return caughtUp(asking, page, waiting);
}
