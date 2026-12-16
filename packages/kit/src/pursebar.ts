import { el, icon, type IconName, replay, say } from "./dom.ts";
import { balance, type Currency, leafShut } from "./purse.ts";
import { whole } from "./say.ts";
import { sfx } from "./sound.ts";
import { tip, tipAt } from "./tip.ts";
import type { Pt } from "./util.ts";

export interface PurseBar {
  tick(dt: number): void;
  at(kind: Currency): Pt;
  bump(kind: Currency): void;
}

const ABOUT: Readonly<Record<Currency, readonly [string, string]>> = {
  leaf: ["Leaf", "Earned with the guild, out in the world."],
  coins: ["Coins", "Made in town: the Works, the games."],
};

export interface PurseOptions {
  readonly coins?: () => number;
  readonly about?: Readonly<Partial<Record<Currency, string>>>;
}

const centre = (node: Element): Pt => {
  const r = node.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

export function purseBar(host: HTMLElement, of: PurseOptions = {}): PurseBar {
  const kinds = ["leaf", "coins"] as const;
  const coins = of.coins ?? (() => balance().coins);
  const held = (kind: Currency): number => (kind === "coins" ? coins() : balance().leaf);
  const parts = kinds.map((kind) => {
    const art = icon(kind === "leaf" ? "leaf" : "coin");
    const num = el("span", "", { text: whole(held(kind)) });
    const box = el("span", kind === "leaf" ? "k-cur leaf" : "k-cur", { tabindex: 0 }, art, num);
    host.append(box);
    tip(box, ABOUT[kind][0], of.about?.[kind] ?? ABOUT[kind][1]);
    return { kind, art, num, shown: held(kind) };
  });
  let tickAt = 0;
  return {
    tick(dt) {
      for (const c of parts) {
        const real = held(c.kind);
        if (c.shown === real) continue;
        const d = real - c.shown;
        c.shown += Math.sign(d) * Math.min(Math.abs(d), Math.max(1, Math.ceil(Math.abs(d) * dt * 5)));
        c.num.textContent = whole(c.shown);
        const now = performance.now();
        if (d > 0 && now > tickAt) {
          tickAt = now + 70;
          if (c.kind === "leaf") sfx.leaf(c.shown);
          else sfx.coin(c.shown);
        }
      }
    },
    at(kind) {
      const c = parts.find((p) => p.kind === kind);
      return c ? centre(c.art) : { x: 30, y: 30 };
    },
    bump(kind) {
      const c = parts.find((p) => p.kind === kind);
      if (c) replay(c.art, "k-bump");
    },
  };
}

export type Flier = IconName | (() => HTMLElement);

export function fly(what: Flier, from: Pt, to: Pt, count: number, each: ((i: number) => void) | null = null): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (let i = 0; i < count; i++) each?.(i);
    return;
  }
  for (let i = 0; i < count; i++) {
    const c = el("div", "k-flier", {}, typeof what === "string" ? icon(what) : what());
    document.body.append(c);
    const midX = (from.x + to.x) / 2 + (Math.random() - 0.5) * 90;
    const midY = Math.min(from.y, to.y) - 24 - Math.random() * 46;
    // Centre on the flier's own box before scaling it. Reading it after every append lays out the page per coin.
    const tr = (x: number, y: number, s: number): string =>
      `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`;
    const anim = c.animate(
      [
        { transform: tr(from.x, from.y, 0.5), opacity: 0 },
        { transform: tr(from.x, from.y, 1.1), opacity: 1, offset: 0.12 },
        { transform: tr(midX, midY, 1.3), opacity: 1, offset: 0.55 },
        { transform: tr(to.x, to.y, 0.7), opacity: 1 },
      ],
      { duration: 640, delay: i * 75, easing: "ease-in-out", fill: "both" },
    );
    anim.addEventListener("finish", () => {
      c.remove();
      each?.(i);
    });
  }
}

export function closeLeaf(b: HTMLElement, title = "Leaf", why = leafShut()): boolean {
  b.classList.add("off");
  b.setAttribute("aria-disabled", "true");
  tip(b, title, why);
  b.addEventListener(
    "click",
    (e) => {
      e.stopImmediatePropagation();
      e.preventDefault();
      sfx.no();
      say(why);
      replay(b, "shake");
      const r = b.getBoundingClientRect();
      tipAt({ x: r.left, y: r.top, w: r.width, h: r.height }, title, why, b);
    },
    true,
  );
  return true;
}
