import { drawFigure, framesOf, type Pose, withCpuFigures } from "@sequoia-leaf/figures/sprites.ts";
import { el, icon as glyph, lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { INK } from "@sequoia-leaf/kit/palette.ts";
import { ell } from "@sequoia-leaf/kit/pix.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { clamp, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { type PullsView, RARITIES } from "@sequoia-leaf/pulls";
import type { BannerPerson } from "@sequoia-leaf/pulls/wire.ts";
import { catalogOf } from "@sequoia-leaf/raid/content/catalog.ts";
import { LEVELS } from "@sequoia-leaf/raid/content/rooms.ts";

import {
  abilitySaid,
  copiesLines,
  type Entry,
  gotLine,
  showcaseFull,
  toggled,
  traitsSaid,
  waysToGet,
} from "./collect.ts";
import { cardNode, type Geo, geoOf, geoVars, held } from "./collectart.ts";
import { button } from "./hud.ts";

export interface CardHost {
  view(): PullsView;
  people(): readonly BannerPerson[];
  // The shelf as it is shown, for Previous and Next; and all of it, for a card the filter leaves off the shelf.
  entries(): readonly Entry[];
  all(): readonly Entry[];
  slotOf(prize: string): HTMLElement | null;
  setShowcase(prizes: string[]): void;
  share(entry: Entry): void;
  tilt(slot: HTMLElement, e: PointerEvent | null): void;
}

interface Posed {
  readonly lift?: number;
  readonly sx?: number;
  readonly sy?: number;
  readonly lean?: number;
  readonly spin?: number;
  readonly pose?: Pose;
}
const hop = (k: number, high: number): number => Math.round(Math.sin(Math.PI * clamp(k, 0, 1)) * high);
// What a figure does when it is tapped, by how far through it is: all in whole pixels of its own.
const ACTS = {
  boop: {
    ms: 420,
    sound: () => sfx.pop(),
    at: (k: number): Posed =>
      k < 0.22 ? { sy: -3, sx: 2 } : { lift: hop((k - 0.22) / 0.78, 5), sy: k < 0.5 ? 2 : 0, sx: k < 0.5 ? -1 : 0 },
  },
  show: {
    ms: 950,
    sound: () => sfx.twinkle(),
    at: (k: number): Posed => ({ lift: hop((k * 2) % 1, 4), pose: k > 0.2 && k < 0.85 ? "cast" : "idle" }),
  },
  twirl: {
    ms: 640,
    sound: () => sfx.rustle(),
    at: (k: number): Posed => ({ spin: Math.PI * 2 * (1 - (1 - k) ** 3), lift: hop(k, 3) }),
  },
  tumble: {
    ms: 2100,
    sound: () => sfx.plop(),
    at: (k: number): Posed =>
      k < 0.08
        ? { lean: -3, lift: 2 }
        : k < 0.72
          ? { pose: "fallen" }
          : { lift: hop((k - 0.72) / 0.28, 4), sy: k < 0.8 ? -2 : 0 },
  },
  // One not had yet is a blank the gnomes have not carved: it only rocks.
  knock: {
    ms: 320,
    sound: () => sfx.knock(),
    at: (k: number): Posed => ({ lean: Math.round(Math.sin(k * Math.PI * 4) * 2 * (1 - k)) }),
  },
} as const;
type Act = keyof typeof ACTS;
const TAPS: readonly Act[] = ["boop", "show", "boop", "twirl", "boop", "tumble"];

// In the figure's own pixels: room round it to hop, lean and lie down in.
const STAGE = { w: 56, h: 52, under: 6 } as const;

function makeStage(entry: Entry, geo: Geo, life: Scope) {
  const { c, g } = makeCanvas(STAGE.w, STAGE.h, true);
  c.className = "k-px";
  c.style.width = `calc(var(--u) * ${STAGE.w * geo.s})`;
  c.style.height = `calc(var(--u) * ${STAGE.h * geo.s})`;
  c.style.bottom = `calc(var(--u) * ${-STAGE.under * geo.s})`;
  const f = framesOf(entry.figure);
  const tall = Math.min(f.tall, f.room);
  // One too tall for the card stands lower, its foot behind the name.
  const feet = STAGE.h - STAGE.under - 2 + Math.max(0, tall + 2 - (geo.fh / geo.s - 3));
  const at = { turn: 0, beat: 0 as 0 | 1, taps: 0, act: null as { name: Act; from: number } | null };
  const settle = { from: 0, to: 0, at: -1 };
  let waiting = false;

  function draw(now: number): boolean {
    const act = at.act;
    const k = act ? (now - act.from) / ACTS[act.name].ms : 1;
    if (act && k >= 1) at.act = null;
    const p: Posed = act && k < 1 ? ACTS[act.name].at(k) : {};
    if (settle.at >= 0) {
      const s = clamp((now - settle.at) / 260, 0, 1);
      at.turn = settle.from + (settle.to - settle.from) * (1 - (1 - s) ** 3);
      if (s >= 1) settle.at = -1;
    }
    const cos = Math.cos(at.turn + (p.spin ?? 0));
    const lift = (p.lift ?? 0) + (f.flies ? 2 + at.beat : 0);
    g.clearRect(0, 0, STAGE.w, STAGE.h);
    if (entry.owned) {
      g.globalAlpha = 0.5;
      ell(g, STAGE.w / 2, feet, f.wide * 0.42 * (1 - lift * 0.04), 1.5, INK);
      g.globalAlpha = 1;
    }
    withCpuFigures(() =>
      drawFigure(g, entry.figure, STAGE.w / 2, feet - lift, {
        pose: p.pose ?? "idle",
        beat: at.beat,
        left: cos < 0,
        dark: !entry.owned,
        bend: {
          sx: Math.round(f.w * (Math.abs(cos) - 1)) + (p.sx ?? 0),
          sy: p.sy ?? 0,
          lean: p.lean ?? 0,
          turn: 0,
        },
      }),
    );
    return at.act !== null || settle.at >= 0;
  }
  function run(now: number): void {
    waiting = draw(now);
    if (waiting) life.frame(run);
  }
  // Drawn when something changes, and for as long as it goes on changing: never while the figure only stands.
  const wake = (): void => {
    if (!waiting) run(performance.now());
  };
  wake();
  return {
    canvas: c,
    beat(beat: 0 | 1): void {
      if (at.beat === beat || lessMotion()) return;
      at.beat = beat;
      wake();
    },
    turnBy(d: number): void {
      settle.at = -1;
      at.turn += d;
      wake();
    },
    rest(): void {
      Object.assign(settle, { from: at.turn, to: Math.round(at.turn / Math.PI) * Math.PI, at: performance.now() });
      wake();
    },
    tap(): void {
      const name: Act = entry.owned ? (TAPS[at.taps++ % TAPS.length] ?? "boop") : "knock";
      at.act = { name, from: performance.now() };
      ACTS[name].sound();
      if (name === "tumble") life.after(ACTS.tumble.ms * 0.72, () => sfx.boing());
      navigator.vibrate?.(8);
      wake();
    },
  };
}

const plate = (entry: Entry): HTMLElement => {
  const b = el("b", "cl-rarity", { text: entry.rarity });
  b.style.setProperty("--c", RARITIES[entry.rarity].colour);
  return b;
};
const lines = (cls: string, list: readonly string[]): HTMLElement[] => list.map((text) => el("div", cls, { text }));

function said(host: CardHost, entry: Entry): HTMLElement[] {
  const view = host.view();
  const cat = catalogOf(view);
  const traits = traitsSaid(cat, entry).map((t) =>
    el(
      "div",
      "co-trait",
      {},
      el("span", "k-chip", { text: t.name }),
      el("span", "k-read", { text: t.gist }),
      ...lines("k-d", entry.owned ? t.steps : []),
    ),
  );
  if (!entry.owned)
    return [
      el("div", "k-row", {}, plate(entry), el("span", "k-dim", { text: "Not yours yet." })),
      el("div", "k-label", { text: "How to get it" }),
      ...lines("k-read", waysToGet(view, entry, host.people())),
      el("div", "k-label", { text: "What is known of it" }),
      ...traits,
    ];
  const ability = abilitySaid(cat, entry.figure);
  const shown = view.showcase.includes(entry.prize);
  const full = !shown && showcaseFull(view.showcase);
  const show = button(shown ? "wood sm" : "sm", [shown ? "Take out of showcase" : "Put in showcase"], () => {
    if (!full) host.setShowcase(toggled(view.showcase, entry.prize));
  });
  if (full) show.classList.add("off");
  return [
    el(
      "div",
      "k-row",
      {},
      plate(entry),
      el("b", "co-level", { text: `Level ${entry.level} of ${LEVELS.most}` }),
      entry.fresh ? el("span", "k-chip lit", { text: "New" }) : null,
    ),
    ...(ability
      ? [
          el("div", "k-d", { text: ability.quip }),
          el("div", "k-label", { text: "In the raid" }),
          el("div", "k-read", {}, el("b", "k-pix", { text: ability.name }), ` ${ability.does}`),
        ]
      : []),
    ...traits,
    el("div", "k-label", { text: "Yours" }),
    el("div", "k-read", { text: gotLine(entry.first, host.people()) }),
    ...lines("k-read", copiesLines(entry.copies)),
    el(
      "div",
      "k-row",
      {},
      button("blue sm", ["Share"], () => host.share(entry)),
      show,
      full ? el("span", "k-dim", { text: "Your showcase is full." }) : null,
    ),
  ];
}

const SPRING = "linear(0, 0.4 10%, 0.86 24%, 1.04 38%, 1.02 52%, 0.995 70%, 1)";
function moved(node: HTMLElement, frames: Keyframe[], ms: number, easing: string): Animation | null {
  if (lessMotion()) return null;
  try {
    return node.animate(frames, { duration: ms, easing });
  } catch {
    return node.animate(frames, { duration: ms, easing: "ease-out" });
  }
}
const boxOf = (from: DOMRect, to: DOMRect): string =>
  `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`;

export interface Opened {
  readonly prize: () => string;
  close(): void;
  step(by: number): void;
  redraw(): void;
  beat(beat: 0 | 1): void;
}

export function openCard(
  host: CardHost,
  into: HTMLElement,
  first: string,
  life: Scope,
  shut: () => void,
): Opened | null {
  const geo = geoOf(window.innerWidth >= 900 && window.innerHeight >= 640 ? 6 : 4);
  const stageBox = el("div", "co-stage");
  const say = el("div", "co-say k-scroll");
  const x = el("button", "k-btn wood icon co-x", { type: "button", "aria-label": "Close" }, glyph("close"));
  const prev = el("button", "k-btn wood icon co-prev", { type: "button", "aria-label": "Previous" }, glyph("back"));
  const next = el("button", "k-btn wood icon co-next", { type: "button", "aria-label": "Next" }, glyph("back"));
  const root = el("div", "co", {}, stageBox, say, prev, next, x);
  stageBox.style.cssText = geoVars(geo);
  const on: { prize: string; slot: HTMLElement | null; stage: ReturnType<typeof makeStage> | null; life: Scope } = {
    prize: first,
    slot: null,
    stage: null,
    life: life.child(),
  };
  const entryOf = (prize: string): Entry | undefined => host.all().find((e) => e.prize === prize);
  const source = (): HTMLElement | null => host.slotOf(on.prize);

  function show(prize: string): boolean {
    const entry = entryOf(prize);
    if (!entry) return false;
    on.life.close();
    on.life = life.child();
    source()?.classList.remove("out");
    on.prize = prize;
    const stage = makeStage(entry, geo, on.life);
    const { slot } = cardNode(entry, geo, "div", stage.canvas);
    slot.classList.add("co-card");
    slot.setAttribute("aria-label", entry.owned ? `${entry.name}. Drag to turn it, tap it to see what it does.` : "?");
    on.stage = stage;
    on.slot = slot;
    turning(slot, stage, on.life);
    const hint = entry.owned ? "Drag to turn it. Tap it." : "Nobody has carved yours yet.";
    stageBox.replaceChildren(slot, el("div", "k-dim", { text: hint }));
    say.replaceChildren(...said(host, entry));
    say.scrollTop = 0;
    source()?.classList.add("out");
    return true;
  }

  function turning(slot: HTMLElement, stage: ReturnType<typeof makeStage>, own: Scope): void {
    const drag = { id: -1, x: 0, far: 0 };
    own.on(slot, "pointerdown", (e) => {
      Object.assign(drag, { id: e.pointerId, x: e.clientX, far: 0 });
      held(slot, e.pointerId);
      slot.classList.add("down");
    });
    own.on(slot, "pointermove", (e) => {
      host.tilt(slot, e);
      if (e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      drag.x = e.clientX;
      drag.far += Math.abs(dx);
      if (drag.far > 6) stage.turnBy(dx * 0.014);
    });
    const up = (e: PointerEvent): void => {
      if (e.pointerId !== drag.id) return;
      drag.id = -1;
      slot.classList.remove("down");
      if (drag.far > 6) stage.rest();
      else if (e.type === "pointerup") stage.tap();
    };
    own.on(slot, "pointerup", up);
    own.on(slot, "pointercancel", up);
    own.on(slot, "pointerleave", () => host.tilt(slot, null));
  }

  if (!show(first)) return null;
  into.append(root);
  const from = source()?.getBoundingClientRect();
  const to = on.slot?.getBoundingClientRect();
  if (from && to && on.slot) moved(on.slot, [{ transform: boxOf(from, to) }, { transform: "none" }], 380, SPRING);
  sfx.open();
  navigator.vibrate?.(10);
  x.focus({ preventScroll: true });

  function step(by: number): void {
    const list = host.entries();
    const i = list.findIndex((e) => e.prize === on.prize);
    const to2 = list[(i + by + list.length) % list.length];
    if (!to2 || to2.prize === on.prize || !show(to2.prize)) return;
    sfx.paper();
    const dx = by * 28;
    if (on.slot)
      moved(
        on.slot,
        [
          { transform: `translateX(${dx}px)`, opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        150,
        "ease-out",
      );
  }
  function close(): void {
    const back = source();
    const a = on.slot?.getBoundingClientRect();
    const b = back?.getBoundingClientRect();
    const gone = (): void => {
      back?.classList.remove("out");
      life.close();
      root.remove();
      shut();
    };
    sfx.close();
    root.inert = true;
    say.style.opacity = "0";
    const going =
      a && b && on.slot ? moved(on.slot, [{ transform: "none" }, { transform: boxOf(b, a) }], 220, "ease-in") : null;
    if (going) going.finished.then(gone, gone);
    else gone();
  }
  life.on(x, "click", close);
  life.on(prev, "click", () => step(-1));
  life.on(next, "click", () => step(1));
  life.on(root, "click", (e) => {
    if (e.target === root) close();
  });
  return {
    prize: () => on.prize,
    close,
    step,
    redraw() {
      const entry = entryOf(on.prize);
      if (entry) say.replaceChildren(...said(host, entry));
    },
    beat: (beat) => on.stage?.beat(beat),
  };
}
