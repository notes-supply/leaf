import { type Answer, isRecord } from "./net.ts";

export interface CatchingUp {
  readonly done: number;
  readonly of: number;
  readonly ahead: number;
}

export const CATCHING_EVERY = 2000;

export interface Catching {
  readonly catching?: (said: CatchingUp) => void;
  readonly catchingEvery?: number;
}

export function catchingOf(reply: Answer): CatchingUp | null {
  if (reply.status !== 202 || !isRecord(reply.body) || reply.body.code !== "catching_up") return null;
  const said = reply.body.catchingUp;
  if (!isRecord(said)) return null;
  const { done, of, ahead } = said;
  return typeof done === "number" && typeof of === "number" && typeof ahead === "number" ? { done, of, ahead } : null;
}

export interface Waiting {
  readonly stopped: () => boolean;
  readonly wait: (ms: number) => Promise<void>;
}

export async function caughtUp(asking: () => Promise<Answer>, page: Catching, waiting: Waiting): Promise<Answer> {
  const reply = await asking();
  const said = catchingOf(reply);
  if (said === null || waiting.stopped()) return reply;
  page.catching?.(said);
  await waiting.wait(page.catchingEvery ?? CATCHING_EVERY);
  return caughtUp(asking, page, waiting);
}
