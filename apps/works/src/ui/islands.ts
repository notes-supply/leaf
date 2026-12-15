/** Sky Islands. Browsing and trying different cargoes are entirely local. A flight is one
 * Works command, with the two costs and the exact leg of the trip that was on the button. */
import {
  type ActOf,
  ANY_ROCKET,
  FLIGHTS,
  islandCount,
  nextFlight,
  onIsland,
  SKY_LOTS,
  type SkyChoice,
  spareLaunches,
  TRACKS,
} from "@sequoia-leaf/factory";
import { amount, asking, asksAgain, el, icon, lessMotion, pressedTwice, unask, when } from "@sequoia-leaf/kit/dom.ts";
import { coinsText, whole } from "@sequoia-leaf/kit/say.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { HEIGHT, WIDTH } from "../art/highlands.ts";
import { cargoPic, islandName, telescope } from "../art/sky.ts";
import { yardSfx } from "../sound.ts";
import { S } from "../state.ts";
import { coins, type Did, member } from "../yard.ts";
import { button, iconButton } from "./parts.ts";

const SHARED_TRACK = TRACKS.find((t) => t.fed === "any")?.name ?? "Endless";

/** At the head of Top yards, the island this yard shows, or a free look at the first one. */
export function telescopeButton(open: () => void): HTMLButtonElement {
  const sky = S.home.sky;
  const n = (S.visiting && sky.show) || islandCount(sky);
  return skyLink(
    "Sky Islands",
    n ? islandName(n) : "Look through the telescope",
    S.visiting?.id ?? member(),
    n || 1,
    n ? onIsland(sky, n) : SKY_LOTS.map((l) => l.choices[0]),
    open,
  );
}

export function skyLink(
  title: string,
  detail: string,
  owner: string,
  n: number,
  parts: readonly SkyChoice[],
  open: () => void,
): HTMLButtonElement {
  const { c, g } = makeCanvas(WIDTH, HEIGHT);
  telescope(owner, n, parts)(g, 0);
  const b = button(
    "wood sky-link",
    [c, el("span", "k-col", {}, title, el("span", "sky-caption", { text: detail })), icon("play")],
    open,
  );
  b.setAttribute("aria-label", title);
  return b;
}

const rockets = (n: number) => (n === 1 ? "1 launch" : `${whole(n)} launches`);

/** The builder and the tour share a single moving view for the life of the book. */
export function skyBook(body: HTMLElement, life: Scope, step: (by: number) => void) {
  const { c: image, g } = makeCanvas(WIDTH, HEIGHT, true);
  const lens = el("div", "sky-lens", {}, image);
  const label = el("span", "sky-label");
  const name = el("div", "sky-name k-name", { "aria-live": "polite" });
  const desk = el("div", "sky-desk");
  const controls = el("div", "sky-controls");
  const previous = iconButton("wood", icon("back"), "Previous island", () => step(-1));
  const next = iconButton("wood", icon("play"), "Next island", () => step(1));
  const index = el("div", "sky-number k-dim");
  const title = el("div", "sky-nav", {}, previous, el("div", "", {}, name, index), next);
  body.append(el("div", "k-col sky-view", {}, title, lens), el("div", "k-col sky-plan", {}, desk, controls));
  lens.append(label);
  image.setAttribute("role", "img");
  let started = 0;
  let paint: ReturnType<typeof telescope> | undefined;
  const draw = () => {
    if (!paint) return;
    paint(g, lessMotion() ? 0 : (performance.now() - started) / 1000);
  };
  if (!lessMotion())
    life.every(
      80,
      () => {
        if (!document.hidden) draw();
      },
      "islands",
    );

  function show(owner: string, n: number, parts: readonly SkyChoice[], preview = "", arriving = false): void {
    name.textContent = islandName(n);
    index.textContent = `Island ${whole(n)}`;
    label.hidden = !preview;
    label.textContent = preview;
    image.setAttribute(
      "aria-label",
      `${preview ? "Preview of " : ""}${islandName(n)}, ${parts.map((c) => c.name).join(", ")}`,
    );
    started = performance.now();
    paint = telescope(owner, n, parts, arriving && !lessMotion());
    draw();
  }

  const looks = new Map<string, HTMLCanvasElement>();
  function portrait(cargo: SkyChoice): HTMLCanvasElement {
    const had = looks.get(cargo.id);
    if (had) return had;
    const pic = cargoPic(cargo);
    looks.set(cargo.id, pic);
    return pic;
  }
  function slots(parts: readonly SkyChoice[], built: number, picks?: HTMLButtonElement[]): void {
    const tiles = SKY_LOTS.map((lot, i) => {
      const cargo = parts[i];
      if (!cargo) return el("div", "sky-empty", {}, icon("star"), lot.name);
      const tile = [portrait(cargo), el("span", "sky-caption", { text: cargo.name })];
      const b = picks?.[i];
      if (i < built || !b) return el("div", "sky-built", {}, ...tile, i < built ? icon("check") : null);
      b.replaceChildren(...tile, icon("turn"));
      b.setAttribute("aria-label", `Change ${lot.name.toLowerCase()}, ${cargo.name}`);
      b.classList.toggle("sky-next", i === built);
      return b;
    });
    const focus = desk.querySelector<HTMLElement>(":focus")?.dataset.lot;
    desk.replaceChildren(...tiles);
    if (focus) desk.querySelector<HTMLElement>(`[data-lot="${focus}"]`)?.focus({ preventScroll: true });
  }
  return { previous, next, show, slots, controls };
}

/** Open at the newest island, or the one the owner has picked for visitors. */
export function islands(
  body: HTMLElement,
  life: Scope,
  doNow: (act: ActOf<"flyIsland"> | ActOf<"showIsland">) => Did,
): () => void {
  const visitor = S.visiting !== null;
  let n = (visitor && S.home.sky.show) || islandCount(S.home.sky) || 1;
  let planning = !S.home.sky.flights;
  const draft: SkyChoice[] = SKY_LOTS.map((l) => l.choices[0]);
  let arrival = 0;
  const { previous, next, show, slots, controls } = skyBook(body, life, (by) => go(n + by));

  function go(to: number): void {
    if (to < 1 || to > islandCount(S.home.sky) + Number(!visitor)) return;
    n = to;
    planning = !onIsland(S.home.sky, n).length;
    arrival = 0;
    unask();
    sfx.paper();
    refresh();
  }

  // A second tap cycles the same lot again. Keep each of the three buttons under its picture.
  const picks = SKY_LOTS.map((lot, i) => {
    const b = button("slate sky-pick", [], () => {
      const step = lot.choices.findIndex((c) => c.id === draft[i]?.id);
      draft[i] = lot.choices[(step + 1) % lot.choices.length] ?? lot.choices[0];
      unask();
      sfx.tap();
      refresh();
    });
    b.dataset.lot = String(i);
    return b;
  });

  const scene = when(
    () => [n, S.home.sky.flights, planning, planning ? draft.map((c) => c.mark).join("") : "", arrival].join("/"),
    () => {
      const sky = S.home.sky;
      const built = onIsland(sky, n);
      const full = built.length === FLIGHTS;
      const preview = planning && !full;
      const parts = preview ? draft.map((c, i) => built[i] ?? c) : built;
      previous.disabled = n === 1;
      next.disabled = n >= islandCount(sky) && (!full || visitor);
      const caption = visitor ? "Preview" : `Preview · Flight ${built.length + 1} of ${FLIGHTS}`;
      show(S.visiting?.id ?? member(), n, parts, preview ? caption : "", !!arrival);
      slots(parts, built.length, visitor ? undefined : picks);
    },
  );

  // The balance can change on every tick. Replace neither a control nor the scene for a Coin earned.
  const funds = el("div", "sky-funds k-dim");
  let send: HTMLButtonElement | undefined;
  function balance(): void {
    if (!send) return;
    const { price, launches } = nextFlight(S.home.sky.flights.length);
    const spare = spareLaunches(S.home.launches);
    const available = coins();
    send.disabled = spare < launches || available < price;
    const have = `${rockets(spare)} unspent · ${coinsText(available)}`;
    if (funds.textContent !== have) funds.textContent = have;
  }

  function offer(): void {
    send = undefined;
    const sky = S.home.sky;
    const built = onIsland(sky, n);
    const latest = islandCount(sky);
    const full = built.length === FLIGHTS;
    if (visitor) {
      controls.replaceChildren(
        el("div", "k-dim", {
          text: latest ? `Built by ${S.visiting?.name}` : "Launch a rocket in your yard to start an island.",
        }),
      );
      return;
    }
    if (full || !planning) {
      const pin = (which: number, caption: string) => {
        const b = button("wood sm", [caption], () => {
          const did = doNow({ do: "showIsland", island: which });
          if ("refused" in did) yardSfx.no();
          else sfx.bell();
          refresh();
        });
        b.disabled = sky.show === which;
        return b;
      };
      const on = el("div", "sky-status k-name", {
        "aria-live": "polite",
        text: full ? "Island complete" : `${built.at(-1)?.name} landed`,
      });
      const more = button(
        "",
        [full ? (n === latest ? "Start another island" : "Latest island") : "Plan next flight"],
        () => {
          if (full) go(n === latest ? n + 1 : latest);
          else {
            planning = true;
            arrival = 0;
            refresh();
          }
        },
      );
      const seen = sky.show
        ? `Visitors see ${islandName(sky.show)} first. The top 20 join the Sky tour.`
        : "Pin one for visitors. The top 20 join the Sky tour.";
      const pins = el("div", "sky-pins", {}, pin(n, "Pin this one"), pin(0, "Unpin"));
      controls.replaceChildren(more, on, el("div", "sky-hint k-dim", { text: seen }), pins);
      return;
    }
    const { lot, from, price, launches } = nextFlight(sky.flights.length);
    const choice = draft[built.length] ?? lot.choices[0];
    const spend = { on: `island-${from}-${choice.id}-${launches}`, price };
    const action = `Send ${choice.name}`;
    const ask = button("", [action], () => {
      if (asking(spend)) unask();
      else pressedTwice(life, spend, redraw);
    });
    ask.dataset.skySend = choice.id;
    const confirm = button("asking", [], () => {
      if (!asking(spend) || !pressedTwice(life, spend, redraw)) return;
      const did = doNow({ do: "flyIsland", cargo: choice.id, from, launches, price });
      if ("refused" in did) {
        yardSfx.no();
        redraw();
        return;
      }
      planning = false;
      arrival = from + 1;
      if (built.length === FLIGHTS - 1) yardSfx.order();
      else yardSfx.plan();
      refresh();
    });
    const bill = el("div", "sky-bill", {}, el("span", "", { text: rockets(launches) }), amount("coin", price));
    const guide = el("div", "sky-hint k-dim", { text: "Tap a picture to swap it. Each flight is final." });
    const note = el("div", "sky-hint k-dim", {
      text: S.home.launches.ever[ANY_ROCKET]
        ? `${SHARED_TRACK} research spends the same launches.`
        : "Build a launch pad at tier 8. Test rockets don’t count.",
    });
    // Cancel stands where Send stood. The final press costs a fortune and takes a different target.
    const all = SKY_LOTS.map((_, i) => nextFlight(from - built.length + i));
    const cost = rockets(all.reduce((sum, f) => sum + f.launches, 0));
    const total = all.reduce((sum, f) => sum + f.price, 0);
    const summary = el(
      "div",
      "sky-hint k-dim",
      {},
      "Whole island",
      el("div", "sky-bill sky-total", {}, cost, amount("coin", total)),
    );
    const slot = el("div", "sky-answer");
    function redraw(): void {
      if (!controls.contains(ask)) return;
      const checking = asking(spend);
      ask.textContent = checking ? "Cancel" : action;
      ask.classList.toggle("wood", checking);
      ask.setAttribute("aria-expanded", String(checking));
      if (checking) confirm.replaceChildren(asksAgain(spend, [action], action + "?"));
      send = checking ? confirm : ask;
      slot.replaceChildren(checking ? confirm : summary);
      balance();
    }
    const buttons = el("div", "sky-send", {}, ask);
    if (built.length) {
      const back = iconButton("wood", icon("back"), "Back to island", () => {
        planning = false;
        unask();
        refresh();
      });
      buttons.prepend(back);
    }
    controls.replaceChildren(el("div", "k-col", {}, guide, bill), buttons, slot, el("div", "k-col", {}, funds, note));
    redraw();
  }

  const actions = when(
    () =>
      [
        n,
        S.home.sky.flights,
        S.home.sky.show,
        planning,
        !!S.home.launches.ever[ANY_ROCKET],
        draft.map((c) => c.mark).join(""),
      ].join("/"),
    offer,
  );
  function refresh(): void {
    const sky = S.home.sky;
    n = Math.min(n, Math.floor(sky.flights.length / FLIGHTS) + 1);
    // A second tab may have spent the Coins first. After resync, a blank island is always a preview.
    if (sky.flights.length <= (n - 1) * FLIGHTS) planning = true;
    if (arrival && arrival !== sky.flights.length) arrival = 0;
    scene();
    actions();
    balance();
  }
  return refresh;
}
