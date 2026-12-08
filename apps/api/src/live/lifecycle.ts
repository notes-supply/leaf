export interface Grace {
  readonly since: number;
}

export type Link<P> =
  | { readonly state: "none" }
  | { readonly state: "open"; readonly pipe: P }
  | { readonly state: "grace"; readonly grace: Grace; readonly handoff: boolean };

export const NO_LINK: Link<never> = { state: "none" };

export function linked<P>(link: Link<P>, pipe: P): { readonly link: Link<P>; readonly replaced: P | null } {
  return { link: { state: "open", pipe }, replaced: link.state === "open" && link.pipe !== pipe ? link.pipe : null };
}

export function unlinked<P>(link: Link<P>, pipe: P, signedOut: boolean, at: number, clean: boolean): Link<P> | null {
  if (link.state !== "open" || link.pipe !== pipe) return null;
  return signedOut ? NO_LINK : { state: "grace", grace: { since: at }, handoff: clean };
}

export const handsOver = <P>(link: Link<P>, now: number, withinMs: number): boolean =>
  link.state === "open" || (link.state === "grace" && link.handoff && now - link.grace.since <= withinMs);

export const handedOver = <P>(link: Link<P>): Link<P> => (link.state === "grace" ? { ...link, handoff: false } : link);

export const graceRunsOut = <P>(link: Link<P>, grace: Grace): boolean => link.state === "grace" && link.grace === grace;

export type Stop = "running" | "handing over" | "handed over";

export function stopped(stop: Stop, event: "farewell" | "handed over"): Stop {
  if (event === "farewell") return stop === "running" ? "handing over" : stop;
  return stop === "handing over" ? "handed over" : stop;
}
