/** The page is a paper puzzle. The available kites are the town's, from the
 * board. Only a finger's path is local. Leaving the square puts it away. */
import { whole } from "@sequoia-leaf/core";
import { COLUMNS, constellation, fly } from "@sequoia-leaf/core/kites.ts";
import { el, icon, lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { forControl, typing } from "@sequoia-leaf/kit/keys.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { makeCanvas, must } from "@sequoia-leaf/kit/util.ts";
import type { Town } from "@sequoia-leaf/world";

import { flightArt, PRINT_SCALE } from "../art/flight.ts";
import { H, skyline, W } from "../art/kite-sky.ts";
import { historyButtons } from "../ui/history.ts";
import { type Kite, stowaway } from "./kites.ts";

const control = (label: string, press: () => void, colour = "wood") =>
  el("button", `k-btn sm ${colour}`, { type: "button", onclick: press }, label);

export type KitePage = ReturnType<typeof makeFlight>;

export function makeFlight(town: Town, latest: Kite) {
  let kite = latest;
  let path = constellation(kite.town, kite.n);
  const view = skyline(town);
  let sky = flightArt(town, kite, path, view);
  const presses: number[] = [];
  const redo: number[] = [];
  const life = scope();
  const { c, g } = makeCanvas(W, H, true);
  c.className = "k-px";
  const field = el("div", "c-sky", { role: "group", "aria-label": "Fly the kite" }, c);
  const title = el("strong", "k-gold");
  const tail = el("span", "k-s k-dim");
  const hint = el("div", "k-read", { role: "status" });
  const change = (step: number, label: string) =>
    el(
      "button",
      "k-btn icon sm slate",
      {
        type: "button",
        "aria-label": label,
        onclick: () => {
          turn(1 + ((kite.n - 1 + step + latest.n) % latest.n));
          sfx.paper();
        },
      },
      icon("back"),
    );
  const back = change(-1, "Previous kite");
  const next = change(1, "Next kite");
  const range = el("input", "", {
    type: "range",
    min: 1,
    "aria-label": "Kite number",
    oninput: () => turn(range.valueAsNumber),
  });
  const body = el(
    "div",
    "c-flight",
    {},
    el("div", "c-kite-number", {}, back, el("div", "k-col k-tight", {}, title, tail, range), next),
    field,
    hint,
  );
  const edits = historyButtons(
    life,
    (direction) => {
      const [from, to] = direction === "undo" ? [presses, redo] : [redo, presses];
      const star = from.pop();
      if (star === undefined) return;
      to.push(star);
      refresh();
    },
    (step) => {
      for (const [star, b] of buttons) b.classList.toggle("c-peek", step?.tiles?.includes(star) ?? false);
    },
  );
  const reset = control("Reset", () => {
    redo.length = 0;
    presses.length = 0;
    refresh();
  });
  const save = control(
    "Save picture",
    () => {
      const print = makeCanvas(W * PRINT_SCALE, H * PRINT_SCALE);
      print.g.drawImage(c, 0, 0, print.c.width, print.c.height);
      const download = `${town.name} - ${kite.cut} kite ${kite.n}.png`;
      print.c.toBlob((blob) => {
        if (life.closed) return;
        if (!blob) {
          hint.textContent = "Couldn’t save. Try again.";
          return;
        }
        // A download must never navigate the Works frame. Firefox otherwise
        // treats even a local file like a new page in Town's doorway.
        const href = URL.createObjectURL(blob);
        const release = life.hold(() => URL.revokeObjectURL(href));
        const link = (window.frameElement?.ownerDocument ?? document).createElement("a");
        link.href = href;
        link.download = download;
        link.click();
        life.after(4000, release, "travel");
        sfx.paper();
      });
    },
    "gold",
  );
  const tools = el("div", "c-tools", {}, edits.root, reset, save);
  life.on(window, "keydown", (e) => {
    if (tools.isConnected && !e.defaultPrevented && !typing(e) && !forControl(e)) edits.key(e);
  });
  const buttons = new Map<number, HTMLButtonElement>();
  let stop: (() => void) | undefined;
  let flight = must(fly(path, presses));

  function reach(p: number) {
    const here = flight.at;
    if (!flight.next.includes(p)) {
      const connected = path.lines.some(([a, b]) => (a === here && b === p) || (b === here && a === p));
      hint.textContent = flight.stuck
        ? "No way out. Undo a line."
        : connected
          ? "Gold lines are done."
          : "Follow a dotted line.";
      field.classList.add("c-hint");
      sfx.boing();
      return;
    }
    redo.length = 0;
    presses.push(p);
    sfx.pluck((p % COLUMNS) + 2 - Math.floor(p / COLUMNS));
    refresh(here);
  }
  function refresh(from?: number) {
    stop?.();
    flight = must(fly(path, presses));
    field.classList.remove("c-hint");
    reset.disabled = !presses.length;
    const line = (action: string, star: number) => ({
      name: "",
      action,
      where: `Star ${flight.at + 1} to star ${star + 1}`,
      tiles: [flight.at, star],
    });
    const again = redo.at(-1);
    edits.set("undo", presses.length ? line("Take back the line", presses.at(-2) ?? path.start) : null);
    edits.set("redo", again !== undefined ? line("Draw the line", again) : null);
    save.disabled = !flight.done;
    for (const [p, b] of buttons) {
      b.disabled = flight.done || p === flight.at;
      const reached = flight.next.includes(p);
      b.classList.toggle("c-reach", reached);
      b.tabIndex = reached ? 0 : -1;
    }
    if (flight.done) {
      sky.print(g);
      hint.textContent = stowaway(kite) ? "The cat has no ticket." : `${town.name} · ${kite.tail} tail`;
      sfx.twinkle();
      return;
    }
    hint.textContent = flight.stuck
      ? "No way out. Undo a line."
      : presses.length
        ? `${presses.length} / ${path.lines.length} lines · Tap a star.`
        : "Tap stars. Fly each line once.";
    if (from === undefined || lessMotion()) return sky.draw(g, flight, flight.at, 1);
    const start = performance.now();
    const frame = (time: number) => {
      if (!field.isConnected) return;
      const progress = Math.max(0, Math.min(1, (time - start) / 210));
      sky.draw(g, flight, from, progress * (2 - progress));
      if (progress < 1) stop = life.frame(frame);
    };
    frame(start);
  }

  function turn(n: number) {
    if (kite.n !== n) {
      kite = { ...latest, n };
      path = constellation(kite.town, n);
      sky = flightArt(town, kite, path, view);
    }
    title.textContent = `${kite.cut} kite No. ${whole(n)}`;
    const source = { Glass: "building goods", Paper: "letters", Brass: "orders" };
    tail.textContent = `${kite.tail} tail for ${source[kite.tail]}`;
    range.value = String(n);
    field.replaceChildren(c);
    buttons.clear();
    for (const p of sky.stars) {
      const { x, y } = sky.at(p);
      const b = el("button", "c-star", {
        type: "button",
        "aria-label": `Star ${p + 1}`,
        onclick: () => reach(p),
      });
      b.style.left = `${(100 * x) / W}%`;
      b.style.top = `${(100 * y) / H}%`;
      buttons.set(p, b);
      field.append(b);
    }
    presses.length = 0;
    redo.length = 0;
    refresh();
  }

  function sync(now: Kite) {
    // Let riders finish the page they chose, even if a cart brings in the next one.
    latest = now;
    if (range.max === String(now.n)) return;
    back.disabled = next.disabled = now.n === 1;
    range.hidden = now.n <= 20;
    range.max = String(now.n);
  }
  sync(latest);
  turn(kite.n);
  return { town: kite.town, body, tools, sync, close: () => life.close() };
}
