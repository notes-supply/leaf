/** A full-screen workshop. Its unsaved layout is a tool, like a blueprint in hand.
 * The yard keeps running behind it. Save is the only command it can send. */
import * as F from "@sequoia-leaf/factory";
import { amount, el, lessMotion, pic, replay } from "@sequoia-leaf/kit/dom.ts";
import { exact } from "@sequoia-leaf/kit/say.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { clamp, makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { factorySmall } from "../art/factory.ts";
import { hatch } from "../art/fittings.ts";
import type { Art } from "../art/index.ts";
import { Character } from "../figure/character.ts";
import { squaresOf } from "../figure/way.ts";
import { letGo } from "../input.ts";
import { yardSfx } from "../sound.ts";
import { S, toolHooks } from "../state.ts";
import { button, yardIcon } from "../ui/parts.ts";
import { doNow } from "../yard.ts";
import { camera } from "./camera.ts";
import { finish } from "./finish.ts";
import { amended, atPiece, beltRun, preview } from "./layout.ts";
import { type Cursor, painter } from "./room.ts";

type Tool = "Walk" | "Remove" | "Input" | "Output" | F.Kind;
const label = (tool: Tool) => (typeof tool === "string" ? tool : (F.KIND_INFO[tool]?.name ?? ""));
const names = ["East", "South", "West", "North"] as const;
const gear = F.item("gear");
const idle = () => undefined;

/** An optional first line, made with the same pieces the member can pick up one at a time. */
function example(x: number, y: number): F.Piece[] {
  return [
    { kind: F.CRATE, x: x - 3, y, dir: 0, span: 0 },
    { kind: F.BELT, x: x - 2, y, dir: 0, span: 0 },
    { kind: F.BELT, x: x - 1, y, dir: 0, span: 0 },
    { kind: F.CRATE, x, y: y - 2, dir: 1, span: 0 },
    { kind: F.BELT, x, y: y - 1, dir: 1, span: 0 },
    { kind: F.BENCH, x, y, dir: 0, span: 0, recipe: gear },
    { kind: F.BELT, x: x + 1, y, dir: 0, span: 0 },
    { kind: F.BELT, x: x + 2, y, dir: 0, span: 0 },
    { kind: F.CRATE, x: x + 3, y, dir: 0, span: 0, open: false },
  ];
}

export function workshop(art: Art, original: F.Design | null, returnToYard: (place?: number) => void, from?: Pt): void {
  const { open } = S.world;
  const room = open.designs;
  if (!room || S.inWorkshop) return;
  const tall = !!original && original.h > room.h;
  const size = F.interiorSize(open, tall);
  if (!size) return;
  const { w, h } = size;
  const normalised = original?.pieces.some(F.boosted);
  // Set short designs under the wheel. The rest of the floor extends south.
  const bay = Math.min(h, Math.max(14, (original?.h ?? 0) + 2));
  let pieces = original ? F.inside(original, w, bay) : [];
  let initial = pieces;
  let kept = original;
  const firstTrial = F.testInterior(open, pieces, tall);
  if (typeof firstTrial === "string") return toolHooks.said(firstTrial);
  let trial = firstTrial;
  let solid = F.yardSolid(trial.yard);
  const history: F.Piece[][] = [];
  const life = scope();
  const controls = life.turns();
  letGo();
  const person = new Character(w * 8 - 52, Math.min(h - 0.5, 11) * TILE, idle, {
    step: idle,
    pullUp: idle,
    bump: idle,
    aside: idle,
  });
  const view = painter(art, w, h, original ? F.designMark(original) : 43);
  const stage = el("div", "ws-stage", {}, view.c);
  const tally = el("div", "ws-count");
  const hint = el("div", "ws-hint", { role: "status" });
  const tools = el("div", "ws-tools");
  const more = el("div", "ws-more k-shelf");
  const options = el("div", "ws-options");
  let tool: Tool = "Walk";
  let dir: F.Dir = 0;
  let grade = 1;
  let recipe: F.Item | undefined;
  let span = 1;
  let hover: Cursor = { tiles: [] };
  let inspect: F.Piece | undefined;
  let confirm = false;
  let paused = false;
  let greeted = false;
  let counted = "";
  let lag = 0;
  let finishing = false;

  const leave = button("wood sm", ["Leave"], () => {
    if (!finishing && pieces !== initial && !confirm) {
      confirm = true;
      leave.textContent = "Discard?";
      hint.textContent = "Leave without saving? Press Discard or keep building.";
      yardSfx.no();
      return;
    }
    life.close();
  });
  function exit(place?: number) {
    life.close();
    returnToYard(place);
  }
  const save = button("sm", [], () => {
    if (kept && !F.boxWhy(kept) && pieces === initial) return exit(kept.id);
    const did = doNow({ do: "saveInterior", layout: pieces, tall });
    if ("refused" in did) return refuse(did.why);
    yardSfx.plan();
    const plan = F.designOf(S.home, S.home.designsMade);
    if (!plan || S.alone) return exit();
    pick("Walk");
    finishing = true;
    root.classList.add("ws-saved");
    const run = life.child();
    const panel = finish(run, art, plan, exit, (d) => {
      run.close();
      root.classList.remove("ws-saved");
      finishing = false;
      if (d) {
        kept = d;
        initial = pieces;
        history.length = 0;
      }
      refresh();
      root.focus();
    });
    run.hold(() => panel.remove());
    root.append(panel);
    root.focus();
  });
  const price = el("span", "ws-price");
  const goods = original
    ? F.designReading(original)
        .outs.map(({ item }) => F.ITEM_INFO[item]?.many)
        .join(" & ")
    : "";
  const title = el(
    "div",
    "ws-title",
    {},
    pic(factorySmall()),
    el("b", "", {
      text: original ? goods.charAt(0).toUpperCase() + goods.slice(1) || "Factory " + original.id : "New factory",
    }),
    el("span", "ws-size", { text: w - 2 + " × " + (h - 2) }),
  );
  const pause = button("wood sm ws-pause", [], () => {
    paused = !paused;
    yardSfx.turn();
    showRun();
  });
  function showRun() {
    pause.replaceChildren(el("i", paused ? "ws-play" : "ws-stop"), paused ? "Resume" : "Test run");
    pause.title = paused ? "Resume with test supplies" : "Pause the test. Supplies are unlimited.";
    pause.setAttribute("aria-label", paused ? "Resume test" : "Pause test");
    pause.setAttribute("aria-pressed", String(paused));
  }
  showRun();
  const readout = el("div", "ws-read", {}, pause, tally);
  const undo = button("wood sm", [yardIcon("undo"), "Undo"], () => {
    const previous = history.pop();
    if (previous) {
      inspect = undefined;
      change(previous, false);
      yardSfx.undo();
    }
  });
  const zoomBy = (delta: number, anchor?: Pt) => {
    lens.zoomBy(delta, anchor);
    fit.textContent = "Fit";
    hover = { tiles: [] };
  };
  const fit = button("wood sm", ["Fit"], () => {
    fit.textContent = lens.toggle() ? "Line" : "Fit";
    hover = { tiles: [] };
  });
  fit.title = "Switch between the whole floor and the line";
  const zooms = el(
    "div",
    "ws-zoom",
    {},
    button("wood sm", ["−"], () => zoomBy(-1)),
    fit,
    button("wood sm", ["+"], () => zoomBy(1)),
  );
  const header = el("div", "ws-head", {}, leave, title, readout, price, zooms, save);
  const drawer = button("wood sm", [yardIcon("projects"), "More"], () => {
    more.hidden = !more.hidden;
    drawer.setAttribute("aria-expanded", String(!more.hidden));
    yardSfx.pick();
  });
  more.hidden = true;
  drawer.setAttribute("aria-expanded", "false");
  const dock = el("div", "ws-dock k-shelf", {}, tools, drawer, undo);
  const root = el(
    "section",
    "workshop",
    { role: "dialog", "aria-label": "Factory workshop", "aria-modal": "true", tabindex: -1 },
    header,
    stage,
    el("div", "ws-context", {}, hint, options),
    dock,
    more,
  );
  view.c.setAttribute("aria-label", "Factory floor");
  // Keep the outside simulation in step, but give its camera, shortcuts and buttons a rest.
  S.inWorkshop = true;
  const outside = [...document.body.children].filter((n): n is HTMLElement => n instanceof HTMLElement && !n.inert);
  for (const n of outside) n.inert = true;
  life.hold(() => {
    S.inWorkshop = false;
    for (const n of outside) n.inert = false;
  });
  document.body.append(root);
  root.focus();
  life.hold(() => root.remove());
  function refuse(why: string) {
    hint.textContent = why;
    if (!lessMotion()) replay(hint, "ws-no");
    yardSfx.no();
  }
  function change(next: F.Piece[], keep = true, placed: readonly F.Piece[] = []): boolean {
    const made = F.testInterior(open, next, tall);
    if (typeof made === "string") {
      refuse(made);
      return false;
    }
    if (keep) {
      history.push(pieces);
      if (history.length > w * h) history.shift();
    }
    pieces = next;
    trial = made;
    solid = F.yardSolid(trial.yard);
    counted = "";
    lag = 0;
    tally.replaceChildren();
    hover = { tiles: [] };
    view.placed(trial.yard, placed, performance.now() / 1000);
    refresh();
    return true;
  }
  function piece(x: number, y: number): F.Piece | null {
    if (tool === "Walk" || tool === "Remove") return null;
    if (tool === "Input" || tool === "Output")
      return { kind: F.CRATE, x, y, dir, span: 0, ...(tool === "Output" ? { open: false } : {}) };
    return {
      kind: tool,
      x,
      y,
      dir,
      span: tool === F.TUNNEL ? span : 0,
      ...(grade > 1 ? { grade } : {}),
      ...(recipe !== undefined ? { recipe } : {}),
    };
  }
  function closeDrawer() {
    more.hidden = true;
    drawer.setAttribute("aria-expanded", "false");
  }
  function pick(which: Tool) {
    closeDrawer();
    inspect = undefined;
    tool = which;
    hover = { tiles: [] };
    grade = 1;
    recipe = which === F.BENCH ? gear : typeof which === "number" ? recipes(which)[0] : undefined;
    refresh();
    yardSfx.pick();
  }
  function recipes(kind: F.Kind): F.Item[] {
    if (kind === F.SORTER) return [...F.ALL_ITEMS];
    return F.recipesFor(open, kind).flatMap(({ out }) =>
      F.pieceWhy(open, { kind, recipe: out, x: 1, y: 1, span: 0, dir: 0 }, room?.upTo ?? 0) === null ? [out] : [],
    );
  }
  const buttons = new Map<Tool, HTMLButtonElement>();
  function add(which: Tool, shelf: HTMLElement): void {
    let image: HTMLCanvasElement;
    if (typeof which === "number") image = pic(art.icon(which));
    else if (which === "Walk" || which === "Remove") image = yardIcon(which === "Walk" ? "lookAt" : "spade");
    else {
      const { g, c } = makeCanvas(16, 16);
      hatch(g, 0, 0, 0, which === "Input");
      image = pic(c);
    }
    const b = button("wood sm", [image, el("span", "", { text: label(which) })], () => pick(which));
    b.title = label(which);
    b.setAttribute("aria-label", label(which));
    buttons.set(which, b);
    shelf.append(b);
  }
  for (const k of ["Walk", "Input", F.BELT, F.BENCH, "Output", "Remove"] as const) add(k, tools);
  for (const name of F.DESIGN_KINDS) {
    const k = F.kind(name);
    if (buttons.has(k) || k === F.PYLON || !F.highest(open, k)) continue;
    const first = recipes(k)[0];
    const p = { kind: k, x: 1, y: 1, span: 0, dir: 0, ...(first !== undefined ? { recipe: first } : {}) } as const;
    if (F.pieceWhy(open, p, room.upTo) === null) add(k, more);
  }

  function alter(p: F.Piece) {
    if (!inspect) return;
    const was = inspect;
    inspect = p;
    if (change(amended(pieces, was, [p]), true, [p])) yardSfx.turn();
    else inspect = was;
  }
  function turn(): void {
    if (inspect) return alter({ ...inspect, dir: F.right(inspect.dir) });
    dir = F.right(dir);
    yardSfx.turn();
    refresh();
  }
  function outsideStatus() {
    if (!from || !original || kept !== original || pieces !== initial) return "";
    const y = S.world;
    const i = F.pieceOf(y, F.at(y, from.x, from.y));
    if (F.boxDesignAt(y, i) !== original.id) return "The Factory has moved.";
    const clock = F.clockAt(y.holders, F.holderOf(y, i));
    const status = F.status(y, i);
    const speed = clock ? exact((clock.n * 100) / clock.d) : "100";
    return "Outside · " + speed + "% · " + (status?.state === "working" ? "Running" : (status?.line ?? "Idle"));
  }
  if (from)
    life.every(500, () => {
      if (finishing || confirm || inspect || tool !== "Walk" || normalised) return;
      const line = outsideStatus();
      if (line && hint.textContent !== line) hint.textContent = line;
    });
  /** The test is disposable. Editing the plan always starts a fresh count with full supplies. */
  function refresh(): void {
    confirm = false;
    leave.textContent = "Leave";
    const place = kept && F.boxWhy(kept) === null && pieces === initial;
    save.textContent = place ? "Place" : kept ? "Save copy" : "Save design";
    save.disabled = !pieces.length || (pieces === initial && !place && !(normalised && kept === original));
    undo.disabled = !history.length;
    const cost = F.piecesPrice({ pieces: pieces.filter((p) => p.kind !== F.CRATE) });
    price.replaceChildren(el("span", "ws-cost", { text: "To place" }), amount("coin", cost));
    for (const [which, b] of buttons) {
      b.classList.toggle("wood", which !== tool);
      b.setAttribute("aria-pressed", String(which === tool));
    }
    drawer.classList.toggle("wood", buttons.get(tool)?.parentNode !== more);
    const choices = controls({});
    options.replaceChildren();
    const p = inspect;
    const kind = p?.kind ?? tool;
    if (p) {
      const y = trial.yard,
        i = F.at(y, p.x, p.y);
      if (p.kind === F.CRATE) {
        const r = F.holderOf(y, i);
        const feed = trial.inputs.get(r);
        const delivery = trial.outputs.get(r);
        hint.textContent = feed
          ? "Input · " + (feed.map((n) => F.ITEM_INFO[n]?.name).join(", ") || "No line to feed")
          : "Output · " + (delivery ? F.ITEM_INFO[delivery.item]?.name : "Waiting for a delivery");
      } else hint.textContent = label(p.kind) + " · " + (F.status(y, i)?.line ?? "");
    } else if (tool === "Walk") {
      hint.textContent =
        normalised && kept === original && !history.length
          ? "Boosted machines run at 100% in this copy. Your original is unchanged."
          : pieces.length
            ? outsideStatus() || "Tap to walk or inspect. Drag to pan."
            : "Start with a working line or build your own.";
      if (!pieces.length)
        options.append(
          button("sm", [pic(art.item(gear)), "Try a gear line"], () => {
            const line = example(Math.floor(w / 2) - 1, 7);
            if (change(line, true, line)) {
              paused = false;
              showRun();
              yardSfx.place();
            }
          }),
        );
      return;
    } else if (tool === "Remove") {
      hint.textContent = "Tap a piece or hatch to take it up.";
      return;
    } else {
      hint.textContent =
        tool === "Input"
          ? "Input · Point into the line. It gets what it needs."
          : tool === "Output"
            ? "Output · Feed a belt or machine into this hatch."
            : tool === F.BELT
              ? "Belt · Tap for one or drag a whole run"
              : label(tool) + " · Tap to build";
    }
    const face = p?.dir ?? dir;
    const arrow = art.m.pointerLit[face];
    const rotate = button("wood sm", [arrow ? pic(arrow) : null, "Rotate"], turn);
    rotate.title = names[face] + " · R";
    options.append(rotate);
    if (typeof kind !== "number") return;
    const top = F.highest(open, kind);
    const level = p ? (p.grade ?? 1) : grade;
    if (top > 1 && kind !== F.CRATE)
      options.append(
        button("wood sm", ["Grade " + level], () => {
          const next = (level % top) + 1;
          if (p) return alter({ ...p, grade: next });
          grade = next;
          refresh();
        }),
      );
    if (kind === F.TUNNEL)
      options.append(
        button("wood sm", ["Span " + (p?.span ?? span)], () => {
          const next = ((p?.span ?? span) % F.SPAN_MOST) + 1;
          if (p) return alter({ ...p, span: next });
          span = next;
          refresh();
        }),
      );
    const current = p ? p.recipe : recipe;
    if (current !== undefined || kind === F.SORTER) {
      const select = el("select", "", { "aria-label": "Recipe" });
      for (const n of recipes(kind)) {
        const o = el("option", "", { text: F.ITEM_INFO[n]?.name ?? "", value: String(n) });
        o.selected = current === n;
        select.append(o);
      }
      choices.on(select, "change", () => {
        const n = Number(select.value);
        if (!F.isItem(n)) return;
        if (p) return alter({ ...p, recipe: n });
        recipe = n;
        refresh();
      });
      if (current !== undefined) options.append(pic(art.item(current)));
      options.append(select);
    }
    if (!p) return;
    if (F.hasClock(p.kind) && open.underclock) {
      const percent = p.clock ? (p.clock.n * 100) / p.clock.d : 100;
      const clock = button("wood sm", [yardIcon("dial"), exact(percent) + "%"], () => {
        const n = [75, 50, 25].find((slower) => slower < percent) ?? 100;
        alter({ ...p, clock: { n, d: 100 } });
      });
      clock.title = "Slow this machine down or return to 100%";
      options.append(clock);
    }
    options.append(button("sm", ["Done"], () => pick("Walk")));
  }
  refresh();
  const lens = camera(life, stage, view.c, original ?? { w: 5, h: 4 });

  function use({ x, y }: Pt) {
    const yard = trial.yard;
    const i = F.at(yard, x, y);
    if (
      tool === "Walk" &&
      y >= h - 2 &&
      y <= h + 1 &&
      (x === w / 2 || x === w / 2 - 1) &&
      (i < 0 || yard.kind[i] === F.NONE)
    ) {
      leave.click();
      return;
    }
    if (i < 0) return;
    const was = atPiece(yard, pieces, i);
    if (finishing) {
      person.goTo(solid, x * TILE + 8, y * TILE + 10, squaresOf(w, h));
      return;
    }
    if (tool === "Walk") {
      inspect = was;
      refresh();
      if (was) yardSfx.pick();
      else person.goTo(solid, x * TILE + 8, y * TILE + 10, squaresOf(w, h));
      return;
    }
    const p = piece(x, y);
    if (!p && !was) return;
    if (p && was && was.kind !== p.kind) return refuse("Remove the piece here first.");
    const added = p ? [p] : [];
    if (change(amended(pieces, was, added), true, added)) {
      if (!p) yardSfx.take();
      else if (p.kind === F.BELT) yardSfx.belt();
      else yardSfx.place();
    }
  }
  let down: { x: number; y: number; start: Pt; id: number; drag: boolean; belt: boolean } | null = null;
  let last: Pt | null = null;
  life.on(stage, "pointerdown", (e) => {
    if (down || e.button !== 0) return;
    if (!more.hidden) {
      closeDrawer();
      return;
    }
    const start = lens.tile(e);
    const i = F.at(trial.yard, start.x, start.y);
    const belt = tool === F.BELT && i >= 0 && trial.yard.kind[i] === F.NONE;
    down = { x: e.clientX, y: e.clientY, start, id: e.pointerId, drag: false, belt };
    stage.setPointerCapture(e.pointerId);
    last = null;
  });
  const pointAt = (e: PointerEvent) => {
    const { x, y } = lens.tile(e);
    if (last && last.x === x && last.y === y) return;
    last = { x, y };
    const yard = trial.yard;
    const i = F.at(yard, x, y);
    const p = piece(x, y);
    const was = atPiece(yard, pieces, i);
    if (down?.drag && down.belt) hover = preview(yard, beltRun(yard, down.start, { x, y }, grade));
    else if (p) hover = preview(yard, [p], was?.kind === p.kind ? was : undefined);
    else hover = { tiles: was ? F.tilesOf(yard, [was]) : [], blocked: tool === "Remove" };
  };
  life.on(stage, "pointermove", (e) => {
    if (down && e.pointerId === down.id) {
      const dx = e.clientX - down.x,
        dy = e.clientY - down.y;
      if (Math.hypot(dx, dy) > 6) down.drag = true;
      if (down.drag && !down.belt) {
        lens.pan(dx, dy);
        down.x = e.clientX;
        down.y = e.clientY;
        fit.textContent = "Fit";
        hover = { tiles: [] };
        return;
      }
    }
    pointAt(e);
  });
  function clearPointer() {
    down = last = null;
    hover = { tiles: [] };
  }
  life.on(stage, "pointerup", (e) => {
    if (e.pointerId !== down?.id) return;
    const pos = lens.point(e);
    const tile = lens.tile(e);
    if (down.drag && down.belt && (down.start.x !== tile.x || down.start.y !== tile.y)) {
      const run = beltRun(trial.yard, down.start, tile, grade);
      if (!run.length) refuse("There is no clear way for a belt.");
      else if (change([...pieces, ...run], true, run)) yardSfx.belt(run.length);
    } else if (!down.drag || down.belt) {
      if (view.cat.at(pos.x, pos.y)) {
        view.cat.pet(performance.now() / 1000);
        yardSfx.arrive(2);
      } else if (Math.hypot(pos.x - w * 8, pos.y + 40) <= 27) pause.click();
      else use(tile);
    }
    clearPointer();
  });
  life.on(stage, "pointercancel", clearPointer);
  life.on(stage, "pointerleave", () => {
    if (!down) clearPointer();
  });
  life.on(
    stage,
    "wheel",
    (e) => {
      e.preventDefault();
      zoomBy(-Math.sign(e.deltaY), lens.point(e));
    },
    { passive: false },
  );
  const keys = new Set<string>();
  const on = (a: string, b: string) => Number(keys.has(a) || keys.has(b));
  const steering = () =>
    person.steer(on("d", "arrowright") - on("a", "arrowleft"), on("s", "arrowdown") - on("w", "arrowup"));
  life.on(
    window,
    "keydown",
    (e) => {
      e.stopImmediatePropagation();
      if (e.target instanceof HTMLSelectElement) return;
      const key = e.key.toLowerCase();
      keys.add(key);
      steering();
      if (e.repeat) return;
      if (finishing) {
        if (key === "escape") leave.click();
        return;
      }
      if (key === "escape") {
        e.preventDefault();
        if (!more.hidden) closeDrawer();
        else if (tool !== "Walk" || inspect) pick("Walk");
        else leave.click();
      }
      if (key === "r" && (inspect || (tool !== "Walk" && tool !== "Remove"))) {
        turn();
        if (last) {
          const p = piece(last.x, last.y);
          if (p) hover = preview(trial.yard, [p]);
        }
      }
      if (key === "z" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        undo.click();
      }
    },
    { capture: true },
  );
  life.on(window, "keyup", (e) => {
    keys.delete(e.key.toLowerCase());
    steering();
  });
  life.on(window, "blur", () => {
    clearPointer();
    keys.clear();
    steering();
  });

  let previous = performance.now();
  function frame(now: number): void {
    const dt = clamp(now - previous, 0, 100);
    previous = now;
    if (!paused) lag += dt;
    if (lag >= F.TICK_MS) {
      trial.step();
      lag -= F.TICK_MS;
      const out = F.ALL_ITEMS.filter((n) => (trial.outs[n] ?? 0) > 0);
      const key = out.map((n) => [n, trial.outs[n]]).join();
      if (key !== counted) {
        counted = key;
        tally.replaceChildren(
          ...out.map((n) =>
            el("span", "ws-yield", { title: F.ITEM_INFO[n]?.name }, pic(art.item(n)), String(trial.outs[n])),
          ),
        );
        if (!greeted) {
          greeted = true;
          if (!original) yardSfx.arrive(3);
          if (!lessMotion()) replay(tally, "ws-first");
        }
      }
    }
    person.step(dt / 1000, solid);
    if (person.moving) lens.follow(person.drawX, person.drawY);
    view.draw(
      trial,
      person,
      now / 1000,
      lag / F.TICK_MS,
      inspect ? { tiles: F.tilesOf(trial.yard, [inspect]) } : hover,
      tool !== "Walk",
    );
    life.frame(frame);
  }
  life.frame(frame);
}
