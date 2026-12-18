import { type Balances, readBalances } from "@sequoia-leaf/core";

import { withLaunch } from "./launch.ts";

export type ToTown =
  | { readonly town: "leave"; readonly camp?: string }
  | { readonly town: "news"; readonly text: string; readonly tone?: "gold" | "leaf" | "coral" | "rose" }
  | { readonly town: "arriving" }
  | { readonly town: "ready" }
  | { readonly town: "purse"; readonly purse: Balances }
  | { readonly town: "open"; readonly url: string };

export type FromTown =
  | { readonly town: "closing" }
  | { readonly town: "purse"; readonly purse: Balances }
  | { readonly town: "accolade"; readonly text: string };

export const inTown = (): boolean => {
  try {
    return typeof window !== "undefined" && (window.frameElement?.closest("#door") ?? null) !== null;
  } catch {
    return false;
  }
};

/**
 * Whether a page is opened for review with `?name`: on its own address, or, for a game inside the Town's door, on the
 * Town's (the door opens a game by its bare address).
 */
export function reviewed(name: string): boolean {
  if (typeof location === "undefined") return false;
  if (!hosted.asked) Object.assign(hosted, { asked: true, is: inTown() });
  // Asked every frame by what it lights: the two addresses are read again only once one has changed.
  const own = location.search;
  const town = hosted.is ? window.parent.location.search : "";
  const had = flags.get(name);
  if (had?.own === own && had.town === town) return had.is;
  const is = new URLSearchParams(own).has(name) || new URLSearchParams(town).has(name);
  flags.set(name, { own, town, is });
  return is;
}
/** Whether this page is inside the Town's door, asked once: a frame stays where it was opened. */
const hosted = { asked: false, is: false };
const flags = new Map<string, { readonly own: string; readonly town: string; readonly is: boolean }>();

export function tell(msg: ToTown): void {
  if (inTown()) window.parent.postMessage(msg, window.location.origin);
}

export function leave(camp?: string): void {
  if (inTown()) tell(camp === undefined ? { town: "leave" } : { town: "leave", camp });
  else {
    const town = camp === undefined ? "../town/" : `../town/?camp=${encodeURIComponent(camp)}`;
    window.location.assign(withLaunch(town, window.location.href));
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function fromTown(fn: (msg: FromTown) => void): () => void {
  const on = (e: MessageEvent): void => {
    if (e.origin !== window.location.origin || !isRecord(e.data)) return;
    const purse = e.data.town === "purse" ? readBalances(e.data.purse) : null;
    if (e.data.town === "closing") fn({ town: "closing" });
    else if (purse) fn({ town: "purse", purse });
    else if (e.data.town === "accolade" && typeof e.data.text === "string") fn({ town: "accolade", text: e.data.text });
  };
  window.addEventListener("message", on);
  return () => window.removeEventListener("message", on);
}

export function toGame(frame: HTMLIFrameElement, msg: FromTown): void {
  frame.contentWindow?.postMessage(msg, window.location.origin);
}

const toneOf = (v: unknown): "gold" | "leaf" | "coral" | "rose" =>
  v === "leaf" || v === "coral" || v === "rose" ? v : "gold";

export function readToTown(d: Record<string, unknown>): ToTown | null {
  if (d.town === "leave") {
    if (typeof d.camp === "string") return { town: "leave", camp: d.camp };
    return { town: "leave" };
  }
  if (d.town === "arriving") return { town: "arriving" };
  if (d.town === "ready") return { town: "ready" };
  if (d.town === "open") return typeof d.url === "string" ? { town: "open", url: d.url } : null;
  if (d.town === "purse") {
    const purse = readBalances(d.purse);
    return purse ? { town: "purse", purse } : null;
  }
  return d.town === "news" && typeof d.text === "string" ? { town: "news", text: d.text, tone: toneOf(d.tone) } : null;
}

export function fromGame(frame: HTMLIFrameElement, fn: (msg: ToTown) => void): () => void {
  const on = (e: MessageEvent): void => {
    if (e.origin !== window.location.origin || e.source !== frame.contentWindow || !isRecord(e.data)) return;
    const msg = readToTown(e.data);
    if (msg) fn(msg);
  };
  window.addEventListener("message", on);
  return () => window.removeEventListener("message", on);
}
