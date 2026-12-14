/** A member's space projects, as seen from any yard and by visitors. Only the current
 * stage takes freight. The picture, manifest and pad read the same flight counts. */
import {
  CHARGED,
  type Deck,
  deckAt,
  type Flight,
  flightRocket,
  goal,
  GOALS,
  hasProjectKey,
  type Item,
  ITEM_INFO,
  nextStage,
  type Project,
  PROJECTS,
  projectWait,
  type Stage,
  STAGES,
  type Yard,
  yardAt,
} from "@sequoia-leaf/factory";
import { link } from "@sequoia-leaf/kit/card.ts";
import { amount, asking, asksAgain, el, icon, pressedTwice, unask, when } from "@sequoia-leaf/kit/dom.ts";
import { coinsText, whole } from "@sequoia-leaf/kit/say.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { DOCK_H, DOCK_W, draw } from "../art/high-dock.ts";
import { buildOn } from "../outposts/building.ts";
import { yardSfx } from "../sound.ts";
import { S } from "../state.ts";
import { coins, doNow } from "../yard.ts";
import { pictureOf } from "./goal.ts";
import { feed } from "./notes.ts";
import { button } from "./parts.ts";
import { itemRef } from "./refs.ts";
import { nextBuild } from "./standing.ts";

/** Each drawing takes one count per flight in table order. */
const drawings: Record<string, (flights: number[]) => HTMLCanvasElement> = {
  dock: ([keel = 0, wire = 0, dish = 0, road = 0, heavy = 0]) => {
    const { c, g } = makeCanvas(DOCK_W, DOCK_H);
    draw(
      (x, y, w, h, color) => {
        g.fillStyle = color;
        g.fillRect(x, y, w, h);
      },
      keel,
      wire,
      dish,
      road,
      heavy,
    );
    return c;
  },
};

const visible = (p: Project): boolean =>
  !!S.home.projects &&
  S.home.open.tier >= p.tier &&
  (S.visiting === null || p.stages.some((s) => S.home.projects?.stages[s.key] !== undefined));

export const inOrbit = (): boolean => PROJECTS.some(visible);
const fitted = (s: Stage, f: Flight): number => {
  const counts = S.home.projects?.stages[s.key];
  return counts === null ? f.count : (counts?.[f.rocket] ?? 0);
};

const sum = (ns: number[]) => ns.reduce((a, n) => a + n, 0);

function progress(p: Project) {
  const flights = p.stages.flatMap((s) => s.flights.map((f) => fitted(s, f)));
  const plan = p.stages.flatMap((s) => s.flights.map((f) => f.count));
  return { flights, plan, have: sum(flights), total: sum(plan) };
}

/** A single way in from the tier or the launch pad. */
export function projectLabel(w: Yard): string | null {
  const open = w.projects ? PROJECTS.filter((p) => w.open.tier >= p.tier) : [];
  if (!open.length) return null;
  return open.length === 1 ? (open[0]?.name ?? null) : "Space projects";
}

export function projectLine(): string | null {
  const p = PROJECTS.find(visible);
  if (!p) return null;
  return nextBuild()?.line ?? p.name + " complete";
}

function reward(s: Stage): string {
  const out = [s.slots ? `Each yard gains ${whole(s.slots)} overclock slots.` : s.opens];
  if (s.gate && S.home.open.gates?.has(s.gate)) {
    const commission = GOALS[goal(s.gate)];
    if (commission) out.push(`Build it to reach tier ${commission.tier + 1}.`);
  }
  return out.join(" ");
}

/** The next flight asks for everything the real pad will take. Each item opens its usual card. */
function part(n: Item, count: number): HTMLElement {
  const ref = itemRef(n);
  const a = el(
    "span",
    "orbit-part",
    {},
    pictureOf(ref, 14),
    el("span", "k-thing-name", { text: n === CHARGED.gives ? "Charged cell" : (ITEM_INFO[n]?.name ?? "") }),
    el("span", "k-dim", { text: whole(count) }),
  );
  link(a, ref);
  return a;
}

function manifest(s: Stage, f: Flight): HTMLElement {
  const r = flightRocket(f);
  const n = fitted(s, f);
  const done = n === f.count;
  const head = el(
    "div",
    "orbit-pair",
    {},
    el("span", "k-name", { text: r.name }),
    el("span", done ? "k-leafy" : "k-dim", {}, done ? icon("check") : null, `${n} / ${f.count}`),
  );
  const box = el("div", "k-card goal orbit-load", {}, head);
  if (!done) box.append(...r.parts.map((g) => part(g.item, g.need)), part(CHARGED.gives, r.cells));
  return box;
}

/** A return trip keeps one button in the same place in both yards. */
export function destination(): Deck | undefined {
  if (!S.home.projects || S.visiting || S.alone) return;
  if (S.site !== null) return deckAt(S.site);
  return STAGES.find((s) => s.deck && hasProjectKey(S.home, s.key))?.deck;
}

export function travel(d: Deck): void {
  if (S.visiting) return;
  if (!yardAt(S.home, d.site)) {
    const did = doNow({ do: "openDeck", deck: d.site });
    if ("refused" in did) return feed(did.why, "coral");
  }
  void buildOn(S.site === d.site ? null : d.site);
}

/** Cancel stays under the first press. Payment needs a separate deliberate press at the quoted price. */
function fund(parent: HTMLElement, s: Stage, life: Scope, refresh: () => void): () => void {
  const spend = { on: "stage-" + s.key, price: s.coins };
  const short = el("div", "k-dim orbit-funds");
  const ask = button("", [], () => {
    if (asking(spend)) unask();
    else pressedTwice(life, spend, redraw);
  });
  ask.dataset.toggle = spend.on;
  const pay = button("asking", [], () => {
    if (!asking(spend) || !pressedTwice(life, spend, redraw)) return;
    const did = doNow({ do: "fundStage", stage: s.key, price: spend.price });
    if ("refused" in did) {
      yardSfx.no();
      feed(did.why, "coral");
      redraw();
    } else {
      yardSfx.plan();
      refresh();
    }
  });
  const slot = el("div", "orbit-confirm");
  parent.append(ask, slot);
  const balance = when(
    () => String(Math.max(0, spend.price - coins())),
    () => {
      const missing = spend.price - coins();
      ask.disabled = pay.disabled = missing > 0;
      short.textContent = missing > 0 ? `${coinsText(missing)} short` : "Only flights after funding count.";
    },
  );
  function redraw(): void {
    const on = asking(spend);
    ask.textContent = on ? "Cancel" : `Fund ${s.name}`;
    ask.classList.toggle("wood", on);
    if (on) pay.replaceChildren(asksAgain(spend, ["Pay"], `Pay ${coinsText(s.coins)}?`));
    slot.replaceChildren(on ? pay : short);
  }
  redraw();
  return balance;
}

function overview(p: Project): HTMLElement {
  const { have, total, flights, plan } = progress(p);
  const art = drawings[p.id]?.(have ? flights : plan);
  const title = el(
    "div",
    "orbit-pair",
    {},
    el("span", "k-title", { text: p.name }),
    el("span", "k-dim", { text: `${have} / ${total} flights` }),
  );
  const scene = el("div", "orbit-scene");
  if (art) {
    art.setAttribute("role", "img");
    art.setAttribute("aria-label", `${p.name}, ${have ? have + " flights fitted" : "finished plan"}`);
    scene.append(art);
  }
  if (!have) scene.append(el("span", "orbit-preview", { text: "Plan" }));
  return el("div", "k-col orbit-overview", {}, title, scene);
}

function stages(p: Project, current?: Stage): HTMLElement {
  const list = el("div", "k-col orbit-stages");
  for (const [i, s] of p.stages.entries()) {
    if (s === current) continue;
    const done = hasProjectKey(S.home, s.key);
    list.append(
      el(
        "div",
        "k-col orbit-stage",
        {},
        el(
          "div",
          "orbit-pair",
          {},
          el("span", "k-name", { text: `${i + 1}. ${s.name}` }),
          done ? el("span", "k-leafy", {}, icon("check"), "Built") : amount("coin", s.coins),
        ),
        el("span", "k-read k-dim", { text: reward(s) }),
      ),
    );
  }
  return list;
}

/** A project's picture changes on a flight. A Coin earned can change just the shortfall. */
export function orbit(body: HTMLElement, life: Scope): () => void {
  const update: (() => void)[] = [];
  const drawBooks = when(
    () => JSON.stringify([S.home.projects, S.home.done.length, S.site]),
    () => {
      update.length = 0;
      const scroll = body.scrollTop;
      body.replaceChildren();
      for (const p of PROJECTS.filter(visible)) {
        const s = nextStage(S.home, p);
        const plan = el("div", "k-col orbit-plan");
        const section = el("div", "orbit-book", {}, overview(p), plan, stages(p, s));
        body.append(section);
        if (s) {
          const paid = S.home.projects?.stages[s.key] !== undefined;
          plan.append(
            el(
              "div",
              "orbit-pair",
              {},
              el("span", "k-title", { text: `${p.stages.indexOf(s) + 1}. ${s.name}` }),
              paid ? el("span", "k-leafy", { text: "Funded" }) : amount("coin", s.coins),
            ),
            el("div", "k-read", { text: reward(s) }),
          );
          const wait = paid ? null : projectWait(S.home, p, s);
          if (!S.visiting && paid) {
            const remaining = s.flights.filter((f) => fitted(s, f) < f.count);
            const one = remaining.length === 1 ? remaining[0] : undefined;
            plan.append(
              el("div", "k-read orbit-hint", {
                text: one
                  ? `Choose ${flightRocket(one).name} on any launch pad, then feed it the goods below.`
                  : "Set a launch pad to any rocket below. The loads can arrive in any order.",
              }),
            );
          } else if (!S.visiting && !wait) update.push(fund(plan, s, life, refresh));
          else if (!S.visiting && wait) plan.append(el("span", "k-dim", {}, icon("lock"), " ", wait));
          plan.append(
            el("div", "k-label", { text: "Each flight from any pad needs" }),
            ...s.flights.map((f) => manifest(s, f)),
          );
        } else {
          plan.append(el("div", "k-title", { text: `${p.name} complete` }));
        }
        for (const built of p.stages) {
          const d = built.deck;
          if (!d || !hasProjectKey(S.home, built.key)) continue;
          plan.append(
            el("div", "k-read", {
              text: `${d.width} × ${d.height} tiles in orbit. Place a gatherer on each of the ${d.spots.length} ${d.source.toLowerCase()} deposits. Join a loading dock here to a cart dock at home.`,
            }),
          );
          if (!S.visiting)
            plan.append(button("", [S.site === d.site ? "Build at home" : `Build on ${d.name}`], () => travel(d)));
        }
        if (S.visiting) plan.append(el("span", "k-dim", { text: `Built by ${S.visiting.name}` }));
        else if (s)
          plan.append(
            el("div", "k-dim k-read", {
              text: "Cells with any charge will do. Each launch still counts for research.",
            }),
          );
      }
      body.scrollTop = scroll;
    },
  );
  function refresh(): void {
    drawBooks();
    for (const f of update) f();
  }
  return refresh;
}
