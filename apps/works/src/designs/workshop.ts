/** A full-screen workshop. Its unsaved layout is a tool, like a blueprint in hand.
 * The yard keeps running behind it. Save is the only command it can send. */
import * as F from "@sequoia-leaf/factory";
import { amount, el, lessMotion, pic, replay } from "@sequoia-leaf/kit/dom.ts";
import { exact } from "@sequoia-leaf/kit/say.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { factorySmall } from "../art/factory.ts";
import { hatch } from "../art/fittings.ts";
import type { Art } from "../art/index.ts";
import { factoryHall } from "../era.ts";
import { enter, visit, walker } from "../interiors/visit.ts";
import { yardSfx } from "../sound.ts";
import { S, toolHooks } from "../state.ts";
import { historyButtons, type HistoryStep } from "../ui/history.ts";
import { button, yardIcon } from "../ui/parts.ts";
import { piecesWords } from "../undo-where.ts";
import { doNow } from "../yard.ts";
import { finish } from "./finish.ts";
import { amended, atPiece, beltRun, preview } from "./layout.ts";
import { watchBox } from "./live.ts";
import { type Cursor, painter } from "./room.ts";

type Tool = "Walk" | "Remove" | "Input" | "Output" | F.Kind;
const label = (tool: Tool) => (typeof tool === "string" ? tool : (F.KIND_INFO[tool]?.name ?? ""));
const names = ["East", "South", "West", "North"] as const;
const gear = F.item("gear");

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

/** Unchanged pieces keep their identity when a layout is amended, even through a whole belt drag. */
function floorStep(y: F.Yard, now: F.Piece[], next: F.Piece[] | undefined): HistoryStep | null {
  if (!next) return null;
  const before = new Set(now);
  const after = new Set(next);
  const gone = now.filter((p) => !after.has(p));
  const back = next.filter((p) => !before.has(p));
  const pieces = back.length ? back : gone;
  const first = pieces[0];
  if (!first) return null;
  const name =
    first.kind === F.CRATE && pieces.length === 1
      ? first.open === false
        ? "output"
        : "input"
      : piecesWords(pieces.map((p) => p.kind));
  const verb = !back.length ? "Remove" : !gone.length ? "Put back" : gone[0]?.dir !== first.dir ? "Turn" : "Change";
  return {
    name,
    action: `${verb} ${name}`,
    where: `Workshop · column ${first.x + 1}, row ${first.y + 1}`,
    tiles: F.tilesOf(y, [...gone, ...back]),
  };
}

export function workshop(art: Art, original: F.Design | null, returnToYard: (place?: number) => void, from?: Pt): void {
  const { open } = S.world;
  const room = open.designs;
  if (!room || S.inInterior) return;
  const tall = !!original && original.h > room.h;
  const size = F.interiorSize(open, tall);
  if (!size) return;
  const { w, h } = size;
  const normalised = original?.pieces.some(F.boosted);
  // Set short designs below the gantry. The rest of the floor extends south.
  const bay = Math.min(h, Math.max(14, (original?.h ?? 0) + 2));
  let pieces = original ? F.inside(original, w, bay) : [];
  let initial = pieces;
  let kept = original;
  const firstTrial = F.testInterior(open, pieces, tall);
  if (typeof firstTrial === "string") return toolHooks.said(firstTrial);
  let trial = firstTrial;
  let solid = F.yardSolid(trial.yard);
  const history: F.Piece[][] = [];
  const redo: F.Piece[][] = [];
  const life = scope();
  const controls = life.turns();
  const person = walker(w * 8 - 52, Math.min(h - 0.5, 11) * TILE);
  const hall = factoryHall(open.tier);
  const view = painter(art, w, h, hall, S.world.seed ?? 43);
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
  let focus: Cursor | null = null;
  function showTiles(step: HistoryStep | null) {
    const tiles = step?.tiles ?? (inspect && F.tilesOf(trial.yard, [inspect]));
    focus = tiles ? { tiles } : null;
  }
  let confirm = false;
  let paused = false;
  let greeted = false;
  let counted = "";
  let lag = 0;
  let finishing = false;
  function watchPlaced() {
    return from && original && kept === original && !normalised && initial === pieces
      ? watchBox(from, original.id)
      : null;
  }
  let live = watchPlaced();
  let tick = -1;

  const leave = button("wood sm", ["Leave"], () => {
    if (!finishing && pieces !== initial && !confirm) {
      confirm = true;
      leave.classList.add("ws-discard");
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
        redo.length = 0;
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
    el("b", "ws-name", {
      text: original
        ? goods.charAt(0).toUpperCase() + goods.slice(1) || "Modular Machine " + original.id
        : "New Modular Machine",
    }),
    el("span", "ws-size", { text: w - 2 + " × " + (h - 2) }),
  );
  function switchRun() {
    live = live ? null : watchPlaced();
    paused = false;
    counted = "";
    tick = -1;
    tally.replaceChildren();
    // A test never takes its deliveries or motion back into the real Factory.
    const demo = F.testInterior(open, pieces, tall);
    if (typeof demo !== "string") {
      trial = demo;
      solid = F.yardSolid(trial.yard);
      lag = 0;
    }
    refresh();
    yardSfx.turn();
  }
  const mode = button("wood sm", [], switchRun);
  const pause = button("wood sm ws-pause", [], () => {
    if (live) return switchRun();
    paused = !paused;
    yardSfx.turn();
    showRun();
  });
  function showRun() {
    if (live) {
      pause.replaceChildren(el("i", "ws-live"), "Live");
      pause.title = "Watch the yard’s clock and goods waiting to leave. Press to try the line with full supplies.";
      pause.setAttribute("aria-label", "Test with full supplies");
      pause.removeAttribute("aria-pressed");
      return;
    }
    pause.replaceChildren(
      el("i", paused ? "ws-play" : "ws-stop"),
      paused ? "Resume" : "Test",
      el("span", "ws-run", { text: paused ? "" : "run" }),
    );
    pause.title = paused ? "Resume with test supplies" : "Pause the test. Supplies are unlimited.";
    pause.setAttribute("aria-label", paused ? "Resume test" : "Pause test");
    pause.setAttribute("aria-pressed", String(paused));
  }
  showRun();
  const readout = el("div", "ws-read", {}, pause, tally);
  const edits = historyButtons(
    life,
    (direction) => {
      const [source, to] = direction === "undo" ? [history, redo] : [redo, history];
      const next = source.pop();
      if (!next) return;
      inspect = undefined;
      to.push(pieces);
      if (change(next, false)) yardSfx.undo();
      else {
        to.pop();
        source.push(next);
      }
    },
    showTiles,
  );
  const fit = button("wood sm", ["Fit"], () => {
    fit.textContent = lens.toggle() ? "Line" : "Fit";
    hover = { tiles: [] };
  });
  fit.title = "Switch between the whole floor and the line";
  const zooms = el(
    "div",
    "ws-zoom",
    {},
    button("wood sm", ["−"], () => lens.zoomBy(-1)),
    fit,
    button("wood sm", ["+"], () => lens.zoomBy(1)),
  );
  const header = el("div", "ws-head", {}, leave, edits.root, title, readout, price, zooms, save);
  const drawer = button("wood sm", [yardIcon("projects"), "More"], () => {
    more.hidden = !more.hidden;
    drawer.setAttribute("aria-expanded", String(!more.hidden));
    yardSfx.pick();
  });
  more.hidden = true;
  drawer.setAttribute("aria-expanded", "false");
  const dock = el("div", "ws-dock k-shelf", {}, tools, drawer);
  const root = el(
    "section",
    "workshop",
    { role: "dialog", "aria-label": "Modular Machine workshop", "aria-modal": "true", tabindex: -1 },
    header,
    stage,
    el("div", "ws-context", {}, hint, options),
    dock,
    more,
  );
  view.c.setAttribute("aria-label", "Modular Machine floor");
  enter(life, root);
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
      redo.length = 0;
      history.push(pieces);
      if (history.length > w * h) history.shift();
    }
    pieces = next;
    live = watchPlaced();
    if (live) paused = false;
    tick = -1;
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
    buttons.get(F.LEAPFROG)?.firstElementChild?.replaceWith(pic(art.icon(F.LEAPFROG, 1, undefined, dir)));
    yardSfx.turn();
    refresh();
  }
  function outsideStatus() {
    if (!live || !original) return "";
    const y = S.world;
    const i = live.tile(y);
    if (F.boxDesignAt(y, i) !== original.id) return "The Modular Machine has moved.";
    const clock = F.clockAt(y.holders, F.holderOf(y, i));
    const status = F.status(y, i);
    const speed = clock ? exact((clock.n * 100) / clock.d) : "100";
    return "Outside · " + speed + "% · " + (status?.state === "working" ? "Running" : (status?.line ?? "Idle"));
  }
  if (from)
    life.every(
      500,
      () => {
        if (finishing || confirm || inspect || tool !== "Walk" || normalised) return;
        const line = outsideStatus();
        if (line && hint.textContent !== line) hint.textContent = line;
      },
      "workshop",
    );
  /** The test is disposable. Editing the plan always starts a fresh count with full supplies. */
  function refresh(): void {
    confirm = false;
    showRun();
    leave.classList.remove("ws-discard");
    leave.textContent = "Leave";
    const place = kept && F.boxWhy(kept) === null && pieces === initial;
    save.textContent = place ? "Place" : kept ? "Save copy" : "Save design";
    save.disabled = !pieces.length || (pieces === initial && !place && !(normalised && kept === original));
    showTiles(null);
    edits.set("undo", floorStep(trial.yard, pieces, history.at(-1)));
    edits.set("redo", floorStep(trial.yard, pieces, redo.at(-1)));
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
      if (live || watchPlaced()) {
        mode.textContent = live ? "Test line" : "Back to live";
        options.append(mode);
      }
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
      lens.walk(x, y);
      return;
    }
    if (tool === "Walk") {
      inspect = was;
      refresh();
      if (was) yardSfx.pick();
      else lens.walk(x, y);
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
  const lens = visit(life, {
    w,
    h,
    stage,
    canvas: view.c,
    person,
    focus: original ?? { w: 5, h: 4 },
    solid: () => solid,
    dismiss() {
      if (more.hidden) return false;
      closeDrawer();
      return true;
    },
    moved() {
      fit.textContent = "Fit";
    },
    drag(start) {
      const i = F.at(trial.yard, start.x, start.y);
      return tool === F.BELT && i >= 0 && trial.yard.kind[i] === F.NONE;
    },
    hover(tile, start) {
      if (!tile) {
        hover = { tiles: [] };
        return;
      }
      const { x, y } = tile;
      const yard = trial.yard;
      const i = F.at(yard, x, y);
      const p = piece(x, y);
      const was = atPiece(yard, pieces, i);
      if (start) hover = preview(yard, beltRun(yard, start, tile, grade));
      else if (p) hover = preview(yard, [p], was?.kind === p.kind ? was : undefined);
      else hover = { tiles: was ? F.tilesOf(yard, [was]) : [], blocked: tool === "Remove" };
    },
    run(start, tile) {
      const run = beltRun(trial.yard, start, tile, grade);
      if (!run.length) refuse("There is no clear way for a belt.");
      else if (change([...pieces, ...run], true, run)) yardSfx.belt(run.length);
    },
    tap(tile, pos) {
      if (view.cat.at(pos.x, pos.y)) {
        view.cat.pet(performance.now() / 1000);
        yardSfx.arrive(2);
      } else if (Math.hypot(pos.x - w * 8, pos.y + 51) <= 20) pause.click();
      else use(tile);
    },
    key(key, e, last) {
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
      edits.key(e);
    },
    draw(now, dt) {
      if (live) {
        lag += live.elapsed(S.world, dt);
        if (tick !== S.world.tick) {
          tick = S.world.tick;
          const outs = live.waiting(S.world);
          const key = outs.map((o) => o.count).join();
          if (key !== counted) {
            counted = key;
            tally.replaceChildren(
              ...outs.map(({ item, count }) =>
                el(
                  "span",
                  "ws-yield",
                  { title: "Waiting to leave · " + F.ITEM_INFO[item]?.many },
                  pic(art.item(item)),
                  String(count),
                ),
              ),
            );
          }
        }
      } else if (!paused) lag += dt;
      if (lag >= F.TICK_MS) {
        trial.step();
        lag -= F.TICK_MS;
        if (!live) {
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
      }
      view.draw(
        trial,
        person,
        now / 1000,
        lag / F.TICK_MS,
        focus ?? hover,
        tool !== "Walk",
        !!live,
        live?.state(S.world) ?? (paused ? "idle" : "working"),
      );
    },
  });
}
