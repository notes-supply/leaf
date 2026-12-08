import { type Balances, readBalances } from "@sequoia-leaf/core";

import { withLaunch } from "./launch.ts";

export type ToTown =
  | { readonly town: "leave"; readonly camp?: string; readonly by?: "gate" }
  | { readonly town: "news"; readonly text: string; readonly tone?: "gold" | "leaf" | "coral" | "rose" }
  | { readonly town: "ready" }
  | { readonly town: "purse"; readonly purse: Balances }
  | { readonly town: "open"; readonly url: string };

export type FromTown = { readonly town: "closing" } | { readonly town: "purse"; readonly purse: Balances };

export const inTown = (): boolean => {
  try {
    return typeof window !== "undefined" && (window.frameElement?.closest("#door") ?? null) !== null;
  } catch {
    return false;
  }
};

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

export function leaveByGate(): void {
  if (inTown()) tell({ town: "leave", by: "gate" });
  else window.location.assign(withLaunch("../town/?by=gate", window.location.href));
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function fromTown(fn: (msg: FromTown) => void): () => void {
  const on = (e: MessageEvent): void => {
    if (e.origin !== window.location.origin || !isRecord(e.data)) return;
    const purse = e.data.town === "purse" ? readBalances(e.data.purse) : null;
    if (e.data.town === "closing") fn({ town: "closing" });
    else if (purse) fn({ town: "purse", purse });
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
    return d.by === "gate" ? { town: "leave", by: "gate" } : { town: "leave" };
  }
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
