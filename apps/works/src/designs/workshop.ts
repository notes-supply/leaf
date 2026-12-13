/** A full-screen workshop. Its unsaved layout is a tool, like a blueprint in hand.
 * The yard keeps running behind it. Save is the only command it can send. */
import * as F from "@sequoia-leaf/factory";
import { amount, el, pic } from "@sequoia-leaf/kit/dom.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { clamp, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { factorySmall } from "../art/factory.ts";
import type { Art } from "../art/index.ts";
import { Character } from "../figure/character.ts";
import { squaresOf } from "../figure/way.ts";
import { letGo } from "../input.ts";
import { S, toolHooks } from "../state.ts";
import { button } from "../ui/parts.ts";
import { doNow } from "../yard.ts";
import { hatch, painter } from "./room.ts";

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

export function workshop(art: Art, original: F.Design | null, saved: () => void): void {
  const { open } = S.world;
  const room = open.designs;
  if (!room || S.inWorkshop) return;
  const tall = !!original && original.h > room.h;
  const size = F.interiorSize(open, tall);
  if (!size) return;
  const { w, h } = size;
  const normalised = original?.pieces.some(F.boosted);
  let pieces = original ? F.inside(original, w, h) : [];
  const start = F.testInterior(open, pieces, tall);
  if (typeof start === "string") return toolHooks.said(start);
  let trial = start;
  let solid = F.yardSolid(trial.yard);
  const history: F.Piece[][] = [];
  const life = scope();
  const controls = life.turns();
  letGo();
  const person = new Character(
    w * 8,
    Math.min(h - 0.5, h / 2 + Math.max(3, (original?.h ?? 0) / 2 + 1.5)) * TILE,
    idle,
    { step: idle, pullUp: idle, bump: idle, aside: idle },
  );
  const view = painter(art, w, h);
  const stage = el("div", "ws-stage", {}, view.c);
  const tally = el("div", "ws-count");
  const hint = el("div", "ws-hint k-plaque");
  const tools = el("div", "ws-tools");
  const options = el("div", "ws-options");
  let tool: Tool = "Walk";
  let dir: F.Dir = 0;
  let grade = 1;
  let recipe: F.Item | undefined;
  let span = 1;
  let hover: number[] = [];
  let zoom = 2;
  let panX = 0,
    panY = 0;
  let confirm = false;
  const leave = button("wood sm", ["Leave"], () => {
    if (history.length && !confirm) {
      confirm = true;
      leave.textContent = "Discard?";
      hint.textContent = "Leave without saving? Press Discard or keep building.";
      return;
    }
    life.close();
  });
  const save = button("sm", [original ? "Save copy" : "Save design"], () => {
    const did = doNow({ do: "saveInterior", layout: pieces, tall });
    if ("refused" in did) {
      hint.textContent = did.why;
      return;
    }
    life.close();
    saved();
  });
  const price = el("span", "ws-price");
  const title = el(
    "div",
    "ws-title",
    {},
    pic(factorySmall()),
    el("b", "", { text: original ? "Factory " + original.id : "New factory" }),
    el("span", "ws-size", { text: w - 2 + " × " + (h - 2) }),
  );
  const readout = el("div", "ws-read k-plaque", {}, el("span", "k-gold", { text: "Test run" }), tally);
  const header = el("div", "ws-head", {}, leave, title, save);
  const undo = button("wood sm", ["Undo"], () => {
    const previous = history.pop();
    if (previous) change(previous, false);
  });
  const zoomBy = (delta: number) => {
    zoom = clamp(zoom + delta, 1, 5);
    position();
  };
  const zooms = el(
    "div",
    "ws-zoom",
    {},
    button("wood sm", ["−"], () => zoomBy(-1)),
    button("wood sm", ["+"], () => zoomBy(1)),
  );
  const dock = el("div", "ws-dock k-shelf", {}, tools, undo);
  const root = el(
    "section",
    "workshop",
    { role: "dialog", "aria-label": "Factory workshop", "aria-modal": "true", tabindex: -1 },
    header,
    el("div", "ws-bar", {}, readout, price, zooms),
    stage,
    hint,
    options,
    dock,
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

  function position(): void {
    const limitX = Math.max(0, (view.c.width * zoom - stage.clientWidth) / 2);
    const limitY = Math.max(0, (view.c.height * zoom - stage.clientHeight) / 2);
    panX = clamp(panX, -limitX, limitX);
    panY = clamp(panY, -limitY, limitY);
    view.c.style.width = view.c.width * zoom + "px";
    view.c.style.height = view.c.height * zoom + "px";
    view.c.style.left = Math.round((stage.clientWidth - view.c.width * zoom) / 2 + panX) + "px";
    view.c.style.top = Math.round((stage.clientHeight - view.c.height * zoom) / 2 + panY) + "px";
  }
  // Fit the height on a phone, keeping a tile wide enough for a finger. Keep the chosen
  // magnification when a tool adds a row above the shelf.
  let fittedWidth = 0;
  function fit(): void {
    if (fittedWidth !== stage.clientWidth) {
      fittedWidth = stage.clientWidth;
      const fitHeight = stage.clientHeight / (h * TILE + 60);
      const fitWidth = stage.clientWidth / (w * TILE + 24);
      zoom = clamp(Math.floor(Math.min(fitWidth, fitHeight) * 4) / 4, fittedWidth < 660 ? 2 : 1.25, 4);
    }
    position();
  }
  life.observe(stage, "size", fit);
  fit();
  function change(next: F.Piece[], keep = true): void {
    const made = F.testInterior(open, next, tall);
    if (typeof made === "string") {
      hint.textContent = made;
      return;
    }
    if (keep) {
      history.push(pieces);
      if (history.length > w * h) history.shift();
    }
    pieces = next;
    trial = made;
    solid = F.yardSolid(trial.yard);
    counted = "";
    tally.replaceChildren();
    refresh();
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
  function use(x: number, y: number): void {
    const yard = trial.yard;
    const i = F.at(yard, x, y);
    if (tool === "Walk" && y === h && (x === w / 2 || x === w / 2 - 1)) {
      leave.click();
      return;
    }
    if (i < 0) return;
    const was = pieces.find((p) => F.tilesOf(yard, [p]).includes(i));
    if (tool === "Walk") {
      if (was?.kind === F.CRATE) {
        const feed = trial.inputs.get(F.holderOf(yard, i));
        hint.textContent = feed
          ? "Input · " + (feed.map((n) => F.ITEM_INFO[n]?.name).join(", ") || "No line to feed")
          : "Output hatch";
      } else if (was) hint.textContent = label(was.kind) + " · " + (F.status(yard, i)?.line ?? "");
      else person.goTo(solid, x * TILE + 8, y * TILE + 10, squaresOf(w, h));
      return;
    }
    const p = piece(x, y);
    if (!p && !was) return;
    if (p && was && was.kind !== p.kind) {
      hint.textContent = "Remove the piece here first.";
      return;
    }
    const rest = pieces.filter((o) => o !== was);
    change(p ? [...rest, p] : rest);
  }
  const pick = (which: Tool) => {
    tool = which;
    hover = [];
    grade = 1;
    recipe = which === F.BENCH ? gear : typeof which === "number" ? recipes(which)[0] : undefined;
    refresh();
  };
  function recipes(kind: F.Kind): F.Item[] {
    if (kind === F.SORTER) return [...F.ALL_ITEMS];
    return F.recipesFor(open, kind).flatMap(({ out }) =>
      F.pieceWhy(open, { kind, recipe: out, x: 1, y: 1, span: 0, dir: 0 }, room?.upTo ?? 0) === null ? [out] : [],
    );
  }
  const buttons = new Map<Tool, HTMLButtonElement>();
  function add(which: Tool): void {
    const kids: (string | Node)[] = [];
    if (typeof which === "number") kids.push(pic(art.icon(which)));
    if (which === "Input" || which === "Output") {
      const { g, c } = makeCanvas(16, 16);
      hatch(g, 0, 0, 0, which === "Input");
      kids.push(pic(c));
    }
    kids.push(label(which));
    const b = button("wood sm", kids, () => pick(which));
    buttons.set(which, b);
    tools.append(b);
  }
  add("Walk");
  add("Input");
  add(F.BELT);
  add(F.BENCH);
  add("Output");
  add("Remove");
  for (const name of F.DESIGN_KINDS) {
    const k = F.kind(name);
    if (buttons.has(k) || k === F.PYLON || !F.highest(open, k)) continue;
    const first = recipes(k)[0];
    if (
      F.pieceWhy(
        open,
        { kind: k, x: 1, y: 1, span: 0, dir: 0, ...(first !== undefined ? { recipe: first } : {}) },
        room.upTo,
      ) === null
    )
      add(k);
  }
  function turn(): void {
    dir = F.right(dir);
    refresh();
  }
  function refresh(): void {
    confirm = false;
    leave.textContent = "Leave";
    save.disabled = !pieces.length || (!!original && !history.length && !normalised);
    undo.disabled = !history.length;
    const cost = F.piecesPrice({ pieces: pieces.filter((p) => p.kind !== F.CRATE) });
    price.replaceChildren("Cost to place ", amount("coin", cost));
    for (const [which, b] of buttons) {
      b.classList.toggle("wood", which !== tool);
      b.setAttribute("aria-pressed", String(which === tool));
    }
    const choices = controls({});
    options.replaceChildren();
    if (tool === "Walk") {
      hint.textContent =
        normalised && !history.length
          ? "This copy runs overclocked machines at 100%. Your original is unchanged."
          : pieces.length
            ? "Tap to walk or inspect. Drag to look around."
            : "Join an input to a machine and an output.";
      if (!pieces.length)
        options.append(button("sm", ["Try a gear line"], () => change(example(Math.floor(w / 2), Math.floor(h / 2)))));
      return;
    }
    if (tool === "Remove") {
      hint.textContent = "Tap a piece or hatch to take it up.";
      return;
    }
    const arrow = art.m.pointerLit[dir];
    options.append(button("wood sm", [arrow ? pic(arrow) : null, "Rotate", names[dir]], turn));
    hint.textContent =
      tool === "Input"
        ? "Point into the line. It gets the things it needs."
        : tool === "Output"
          ? "Point a belt or machine into this hatch."
          : label(tool) + " · Tap to build. Rotate with R.";
    if (typeof tool !== "number") return;
    const top = F.highest(open, tool);
    if (top > 1)
      options.append(
        button("wood sm", ["Grade " + grade], () => {
          grade = (grade % top) + 1;
          refresh();
        }),
      );
    if (tool === F.TUNNEL)
      options.append(
        button("wood sm", ["Span " + span], () => {
          span = (span % F.SPAN_MOST) + 1;
          refresh();
        }),
      );
    if (recipe !== undefined) {
      const select = el("select", "", { "aria-label": "Recipe" });
      for (const n of recipes(tool)) {
        const o = el("option", "", { text: F.ITEM_INFO[n]?.name ?? "", value: String(n) });
        o.selected = recipe === n;
        select.append(o);
      }
      choices.on(select, "change", () => {
        const n = Number(select.value);
        if (F.isItem(n)) recipe = n;
        refresh();
      });
      options.append(pic(art.item(recipe)), select);
    }
  }
  refresh();

  function tile(e: PointerEvent) {
    const bounds = view.c.getBoundingClientRect();
    return {
      x: Math.floor(((e.clientX - bounds.left) / zoom - view.wall) / TILE),
      y: Math.floor(((e.clientY - bounds.top) / zoom - view.wall) / TILE),
    };
  }
  let down: { x: number; y: number; px: number; py: number; id: number; drag: boolean } | null = null;
  life.on(stage, "pointerdown", (e) => {
    if (down || e.button !== 0) return;
    down = { x: e.clientX, y: e.clientY, px: panX, py: panY, id: e.pointerId, drag: false };
    stage.setPointerCapture(e.pointerId);
  });
  life.on(stage, "pointermove", (e) => {
    if (down && e.pointerId === down.id) {
      const dx = e.clientX - down.x,
        dy = e.clientY - down.y;
      if (Math.hypot(dx, dy) > 6) down.drag = true;
      if (down.drag) {
        panX = down.px + dx;
        panY = down.py + dy;
        position();
        hover = [];
        return;
      }
    }
    const { x, y } = tile(e);
    const p = piece(x, y);
    hover = p ? F.tilesOf(trial.yard, [p]) : [F.at(trial.yard, x, y)];
  });
  life.on(stage, "pointerup", (e) => {
    if (e.pointerId !== down?.id) return;
    const { x, y } = tile(e);
    if (!down.drag) use(x, y);
    down = null;
  });
  life.on(stage, "pointercancel", () => {
    down = null;
  });
  life.on(stage, "pointerleave", () => {
    hover = [];
  });
  life.on(
    stage,
    "wheel",
    (e) => {
      e.preventDefault();
      zoomBy(-Math.sign(e.deltaY));
    },
    { passive: false },
  );
  const keys = new Set<string>();
  const on = (a: string, b: string) => Number(keys.has(a) || keys.has(b));
  const steering = () => {
    person.steer(on("d", "arrowright") - on("a", "arrowleft"), on("s", "arrowdown") - on("w", "arrowup"));
  };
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
      if (key === "escape") {
        e.preventDefault();
        if (tool !== "Walk") pick("Walk");
        else leave.click();
      }
      if (key === "r" && tool !== "Walk" && tool !== "Remove") turn();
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
    keys.clear();
    steering();
  });
  let previous = performance.now(),
    lag = 0,
    counted = "";
  function frame(now: number): void {
    const dt = clamp(now - previous, 0, 100);
    previous = now;
    lag += dt;
    if (lag >= F.TICK_MS) {
      trial.step();
      lag -= F.TICK_MS;
      const out = F.ALL_ITEMS.filter((n) => (trial.outs[n] ?? 0) > 0);
      const key = out.map((n) => [n, trial.outs[n]]).join();
      if (key !== counted) {
        counted = key;
        tally.replaceChildren(...out.flatMap((n) => [pic(art.item(n)), String(trial.outs[n])]));
      }
    }
    person.step(dt / 1000, solid);
    if (person.moving) {
      const dx = (w * 8 - person.drawX) * zoom,
        dy = (h * 8 - person.drawY) * zoom;
      const marginX = stage.clientWidth / 4,
        marginY = stage.clientHeight / 4;
      panX = clamp(panX, dx - marginX, dx + marginX);
      panY = clamp(panY, dy - marginY, dy + marginY);
      position();
    }
    view.draw(trial.yard, trial.inputs, person, now / 1000, lag / F.TICK_MS, hover);
    life.frame(frame);
  }
  life.frame(frame);
}
