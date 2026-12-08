import { heldAgain } from "./keys.ts";
import { scope } from "./scope.ts";

interface Layer {
  readonly at: () => HTMLElement | null;
  readonly close: (() => void) | null;
  readonly back: Element | null;
  keyed: boolean;
  readonly takes: ((e: KeyboardEvent) => boolean) | null;
}

const layers: Layer[] = [];
let made = 0;
let quiet = false;

export const givingBack = (): boolean => quiet;

// Puts the focus back on what had it, with nothing showing itself for that focus: a link given the focus back must not open its card again, nor a button show its tip.
export function giveBack(to: HTMLElement): void {
  quiet = true;
  try {
    to.focus({ preventScroll: true });
  } finally {
    quiet = false;
  }
}

const stops = (node: HTMLElement): HTMLElement[] =>
  [...node.querySelectorAll("*")].filter(
    (e): e is HTMLElement =>
      e instanceof HTMLElement && e.tabIndex >= 0 && !e.matches(":disabled") && e.getClientRects().length > 0,
  );

export function layer(
  at: () => HTMLElement | null,
  close: (() => void) | null,
  takes: ((e: KeyboardEvent) => boolean) | null = null,
): () => void {
  const l: Layer = {
    at,
    close,
    back: typeof document === "undefined" ? null : document.activeElement,
    keyed: false,
    takes,
  };
  layers.push(l);
  return () => {
    const i = layers.indexOf(l);
    if (i < 0) return;
    layers.splice(i, 1);
    if (typeof document === "undefined") return;
    const now = document.activeElement;
    const lost = now === null || now === document.body || !now.isConnected || (at()?.contains(now) ?? false);
    if (l.keyed && lost && l.back instanceof HTMLElement && l.back.isConnected) giveBack(l.back);
  };
}

export function dialog(
  node: HTMLElement,
  title: HTMLElement | string,
  close: (() => void) | null,
  takes: ((e: KeyboardEvent) => boolean) | null = null,
): () => void {
  if (!node.hasAttribute("role")) node.setAttribute("role", "dialog");
  if (typeof title === "string") node.setAttribute("aria-label", title);
  else {
    if (!title.id) title.id = `k-dialog-${++made}`;
    node.setAttribute("aria-labelledby", title.id);
  }
  const done = layer(() => node, close, takes);
  if (!node.contains(document.activeElement)) {
    if (!node.hasAttribute("tabindex")) node.tabIndex = -1;
    node.focus({ preventScroll: true });
  }
  return done;
}

function goRound(e: KeyboardEvent, node: HTMLElement): void {
  const all = stops(node);
  const [first, last] = [all[0], all.at(-1)];
  const at = document.activeElement;
  const inside = at instanceof Node && node.contains(at);
  if (!first || !last) {
    e.preventDefault();
    node.focus({ preventScroll: true });
  } else if (!inside || (e.shiftKey ? at === first || at === node : at === last)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus({ preventScroll: true });
  }
}

export const dialogOpen = (): boolean => layers.length > 0;

const unkeyed = (on: boolean): void => void document.documentElement?.classList?.toggle("k-unkeyed", on);

function onPointerDown(e: Event): void {
  unkeyed(true);
  const top = layers.at(-1);
  if (top && e.target instanceof Node && top.at()?.contains(e.target)) top.keyed = false;
}

function onKeyDown(e: KeyboardEvent): void {
  unkeyed(false);
  const top = layers.at(-1);
  const node = top?.at();
  if (!top) return;
  if (top.takes?.(e)) {
    top.keyed = true;
    e.stopImmediatePropagation();
    return;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (heldAgain(e)) return;
    top.keyed = true;
    top.close?.();
    return;
  }
  if (node && e.target instanceof Node && node.contains(e.target)) top.keyed = true;
  if (e.key !== "Tab" || !node) return;
  goRound(e, node);
  top.keyed = true;
}

export function bindDialog(win: EventTarget): () => void {
  const s = scope();
  s.on(win, "pointerdown", onPointerDown);
  s.on(win, "keydown", onKeyDown, { capture: true });
  return () => {
    s.close();
  };
}

if (typeof window !== "undefined") {
  unkeyed(true);
  bindDialog(window);
}
