import { batch, createMemo, createSignal } from "solid-js";
import * as rules from "./rules";
import { type Aim, begin, cells, type Command, type Design, type Edit, H, type Kind, type News, type No, type Range, type Report, spec, type Spot, type Story, W } from "./rules";
import type { Side, Stage } from "./scene/stage";

export type Tool = { is: "hand" } | { is: "room" } | { is: "plate" } | { is: "line" } | { is: "erase" } | { is: "part"; kind: Kind };
export type Phase = "build" | "fight" | "after";
export type Picked = { is: "part"; id: number } | { is: "room"; id: number } | { is: "crew"; who: number } | null;
export type Label = { key: number; side: Side; x: number; y: number; text: string; tone: "bad" | "good"; until: number };
export type Outcome = { rival: string; won: boolean | null; seconds: number; ship: string; story: Story };

const signature = (d: Design) => JSON.stringify([d.rooms, d.plates, d.parts, d.lines, d.crew]);

function fromAddress(): Design | null {
  const hash = location.hash.slice(1);
  if (!hash) return null;
  try {
    const text = new TextDecoder().decode(Uint8Array.from(atob(hash.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)));
    const design = JSON.parse(text) as Design;
    return "design" in rules.edit(design, []) ? design : null;
  } catch {
    return null;
  }
}

function toAddress(d: Design) {
  const bytes = new TextEncoder().encode(JSON.stringify(d));
  let raw = "";
  for (const b of bytes) raw += String.fromCharCode(b);
  history.replaceState(null, "", `#${btoa(raw).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")}`);
}

const first = rules.edit(fromAddress() ?? begin.empty, []) as rules.Checked;

export const [design, setDesign] = createSignal<Design>(first.design);
export const [report, setReport] = createSignal<Report>(first.report);
export const [past, setPast] = createSignal<Design[]>([]);
export const [future, setFuture] = createSignal<Design[]>([]);
export const [tool, setToolRaw] = createSignal<Tool>(first.design.rooms.length ? { is: "hand" } : { is: "room" });
export const [picked, setPicked] = createSignal<Picked>(null);
export const [phase, setPhase] = createSignal<Phase>("build");
export const [rival, setRivalRaw] = createSignal(0);
export const [speed, setSpeed] = createSignal(1);
export const [paused, setPaused] = createSignal(false);
export const [note, setNote] = createSignal<string | null>(null);
export const [labels, setLabels] = createSignal<Label[]>([]);
export const [silent, setSilent] = createSignal<[number, number]>([0, 0]);
export const [clock, setClock] = createSignal(0);
export const [length, setLength] = createSignal(0);
export const [distance, setDistance] = createSignal(34);
export const [last, setLast] = createSignal<Outcome | null>(null);
export const [marks, setMarks] = createSignal(true);
export const [record, setRecord] = createSignal<Record<string, Outcome>>({});
export const [aimed, setAimed] = createSignal<number | null>(null);
export const [hover, setHover] = createSignal<string | null>(null);
export const [tab, setTab] = createSignal<"build" | "crew" | "rival">("build");
export const foe = createMemo(() => begin.stock[rival()]);
export const ship = createMemo(() => signature(design()));

let stage: Stage;
let noteTimer = 0;
export function say(text: string) {
  setNote(text);
  clearTimeout(noteTimer);
  noteTimer = window.setTimeout(() => setNote(null), 2600);
}

const REFUSED: Record<No, string> = {
  off_the_board: "That is off the board.",
  no_room_here: "It must be inside one room.",
  taken: "Something is already there.",
  needs_open_right: "Guns need open space to their right.",
  needs_open_below: "Engines need open space below them.",
  needs_open_above: "Missile racks need open space above them.",
  needs_outside: "Radiators must touch the outside.",
  one_helm: "One helm is enough.",
  nothing_flows: "Nothing can flow between those two.",
  already_joined: "Those are already joined.",
  no_way: "There is no way through for a line.",
  no_beds: "No free bed. Place a cabin first.",
  already_hired: "Already aboard.",
  room_in_use: "The parts inside would not fit.",
  apart: "It must touch the ship.",
  missing: "That is gone.",
};
export const refusal = (no: No) => REFUSED[no];

function show(d: Design, r: Report) {
  batch(() => {
    setDesign(d);
    setReport(r);
  });
  stage?.setShip(0, d, r);
  toAddress(d);
}

export function apply(edits: Edit[], quiet = false): number | null {
  const before = design();
  const said = rules.edit(before, edits);
  if ("no" in said) {
    if (!quiet) say(refusal(said.no));
    return null;
  }
  batch(() => {
    setPast([...past().slice(-80), before]);
    setFuture([]);
  });
  show(said.design, said.report);
  return said.id ?? 0;
}

export function undo() {
  const list = past();
  if (!list.length || phase() !== "build") return;
  const d = list[list.length - 1];
  setFuture([design(), ...future()]);
  setPast(list.slice(0, -1));
  setPicked(null);
  show(d, (rules.edit(d, []) as rules.Checked).report);
}

export function redo() {
  const [d, ...rest] = future();
  if (!d || phase() !== "build") return;
  setPast([...past(), design()]);
  setFuture(rest);
  setPicked(null);
  show(d, (rules.edit(d, []) as rules.Checked).report);
}

export function load(d: Design) {
  setPast([...past(), design()]);
  setFuture([]);
  setPicked(null);
  const said = rules.edit(structuredClone(d), []) as rules.Checked;
  show(said.design, said.report);
}

export function setTool(t: Tool) {
  const now = tool();
  const same = now.is === t.is && (now.is !== "part" || (t.is === "part" && now.kind === t.kind));
  batch(() => {
    setToolRaw(same ? { is: "hand" } : t);
    setPicked(null);
  });
  drag = null;
  ghost = null;
}

export function setRival(i: number) {
  setRivalRaw(i);
  const f = begin.stock[i];
  stage?.setShip(1, f.design, f.report);
}

export function openStage(s: Stage) {
  stage = s;
  stage.setShip(0, design(), report());
  stage.setShip(1, foe().design, foe().report);
  stage.paint = paint;
}

type Drag =
  | { is: "room"; from: Spot; to: Spot }
  | { is: "wall"; id: number; edge: "l" | "r" | "t" | "b"; box: { x: number; y: number; w: number; h: number } }
  | { is: "part"; id: number; dx: number; dy: number; moved: boolean; at: Spot | null; from: Spot }
  | { is: "plate"; cells: Spot[]; off: boolean }
  | { is: "line"; from: number; x: number; y: number }
  | { is: "erase" }
  | null;
let drag: Drag = null;
let ghost: { kind: Kind; at: Spot | null; want: Spot; fresh: boolean; why: string | null } | null = null;
let spotsFor: { key: string; inside: Spot[]; fresh: Spot[] } | null = null;
let pointer: { x: number; y: number } | null = null;

const cellOf = (x: number, y: number): Spot => [Math.floor(x), Math.floor(y)];
const inBoard = ([x, y]: Spot) => x >= 0 && y >= 0 && x < W && y < H;
export const partAt = (d: Design, [x, y]: Spot) => d.parts.find((p) => cells(p).some(([a, b]) => a === x && b === y));
export const roomAt = (d: Design, [x, y]: Spot) => d.rooms.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
const plateAt = (d: Design, [x, y]: Spot) => d.plates.some(([a, b]) => a === x && b === y);

function places(kind: Kind, ignore: number | null) {
  const key = `${kind}:${ignore}:${ship()}`;
  if (spotsFor?.key !== key) {
    const s = rules.spots(design(), kind, ignore);
    spotsFor = { key, inside: s.inside, fresh: s.new };
  }
  return spotsFor;
}

function freeRoom(from: Spot, to: Spot) {
  const d = design();
  const taken = (x: number, y: number) => roomAt(d, [x, y]) !== undefined || plateAt(d, [x, y]);
  const sx = to[0] >= from[0] ? 1 : -1;
  const sy = to[1] >= from[1] ? 1 : -1;
  const wide = Math.abs(to[0] - from[0]) + 1;
  const tall = Math.abs(to[1] - from[1]) + 1;
  let best = { x: from[0], y: from[1], w: 0, h: 0 };
  let most = wide;
  for (let h = 1; h <= tall && most > 0; h++) {
    const y = from[1] + (h - 1) * sy;
    let w = 0;
    while (w < most && !taken(from[0] + w * sx, y)) w++;
    most = w;
    if (w * h > best.w * best.h) best = { x: sx > 0 ? from[0] : from[0] - w + 1, y: sy > 0 ? from[1] : y, w, h };
  }
  return best;
}

function aimGhost(kind: Kind, x: number, y: number, ignore: number | null) {
  const s = spec[kind];
  const want: Spot = [Math.round(x - s.w / 2), Math.round(y - s.h / 2)];
  const { inside, fresh } = places(kind, ignore);
  const near = (list: Spot[], reach: number) => {
    let best: Spot | null = null;
    let d = reach;
    for (const p of list) {
      const k = Math.hypot(p[0] + s.w / 2 - x, p[1] + s.h / 2 - y);
      if (k < d) {
        d = k;
        best = p;
      }
    }
    return best;
  };
  const overShip = roomAt(design(), cellOf(x, y)) !== undefined;
  const exact = (list: Spot[]) => list.find((p) => p[0] === want[0] && p[1] === want[1]) ?? null;
  const a = exact(inside) ?? near(inside, overShip ? 3.2 : 1.1);
  const b = a ? null : (exact(fresh) ?? near(fresh, overShip ? 1.2 : 2.6));
  const c = a ?? b ?? near(inside, 3.2);
  let why: string | null = null;
  if (!c) {
    const said = rules.edit(design(), [ignore === null ? { do: "place", kind, x: want[0], y: want[1] } : { do: "move", id: ignore, x: want[0], y: want[1] }]);
    if ("no" in said) why = refusal(said.no);
  }
  ghost = { kind, at: c, want, fresh: !a && !!b, why };
}

function edgeAt(x: number, y: number): { id: number; edge: "l" | "r" | "t" | "b" } | null {
  const near = Math.min(0.32, 9 / stage.scale);
  for (const r of design().rooms) {
    const inX = x > r.x - near && x < r.x + r.w + near;
    const inY = y > r.y - near && y < r.y + r.h + near;
    if (inY && Math.abs(x - r.x) < near) return { id: r.id, edge: "l" };
    if (inY && Math.abs(x - r.x - r.w) < near) return { id: r.id, edge: "r" };
    if (inX && Math.abs(y - r.y) < near) return { id: r.id, edge: "t" };
    if (inX && Math.abs(y - r.y - r.h) < near) return { id: r.id, edge: "b" };
  }
  return null;
}

export function press(px: number, py: number) {
  const p = stage.at(px, py);
  pointer = p;
  if (phase() === "fight") return pressFight(p);
  if (phase() !== "build" || p.side === 1) return;
  const at = cellOf(p.x, p.y);
  const d = design();
  const t = tool();
  const part = partAt(d, at);
  const who = picked();
  if (who?.is === "crew" && t.is === "hand" && part && spec[part.kind].post) {
    apply([{ do: "post", who: who.who, part: part.id }]);
    setPicked(null);
    return;
  }
  if (t.is === "room") {
    const edge = edgeAt(p.x, p.y);
    if (roomAt(d, at)) {
      if (edge) {
        const r = d.rooms.find((q) => q.id === edge.id);
        if (r) drag = { is: "wall", ...edge, box: { ...r } };
      } else {
        const r = roomAt(d, at);
        if (r) setPicked({ is: "room", id: r.id });
      }
      return;
    }
    if (inBoard(at)) drag = { is: "room", from: at, to: at };
    setPicked(null);
    return;
  }
  if (t.is === "plate") {
    const off = plateAt(d, at);
    drag = { is: "plate", cells: inBoard(at) ? [at] : [], off };
    return;
  }
  if (t.is === "erase") {
    drag = { is: "erase" };
    wipe(at);
    return;
  }
  if (t.is === "line") {
    if (part) drag = { is: "line", from: part.id, x: p.x, y: p.y };
    return;
  }
  if (t.is === "part") {
    aimGhost(t.kind, p.x, p.y, null);
    if (part && !ghost?.at) {
      setTool({ is: "hand" });
      setPicked({ is: "part", id: part.id });
    }
    return;
  }
  if (part) {
    drag = { is: "part", id: part.id, dx: p.x - part.x, dy: p.y - part.y, moved: false, at: null, from: at };
    setPicked({ is: "part", id: part.id });
    return;
  }
  const edge = edgeAt(p.x, p.y);
  const room = roomAt(d, at);
  if (picked()?.is === "room" && edge) {
    const r = d.rooms.find((q) => q.id === edge.id);
    if (r) drag = { is: "wall", ...edge, box: { ...r } };
    return;
  }
  setPicked(room ? { is: "room", id: room.id } : null);
}

function wipe(at: Spot) {
  const d = design();
  const part = partAt(d, at);
  if (part) return apply([{ do: "remove_part", id: part.id }]);
  if (plateAt(d, at)) return apply([{ do: "remove_plate", x: at[0], y: at[1] }]);
  const room = roomAt(d, at);
  if (room && !d.parts.some((p) => roomAt(d, [p.x, p.y])?.id === room.id)) return apply([{ do: "remove_room", id: room.id }]);
  return null;
}

export function glide(px: number, py: number, down: boolean) {
  const p = stage.at(px, py);
  pointer = p;
  if (phase() !== "build") return;
  const t = tool();
  if (t.is === "part") {
    if (p.side === 1 && !down) ghost = null;
    else aimGhost(t.kind, p.x, p.y, null);
    return;
  }
  if (!drag) return;
  const at: Spot = [Math.max(0, Math.min(W - 1, Math.floor(p.x))), Math.max(0, Math.min(H - 1, Math.floor(p.y)))];
  if (drag.is === "room") drag.to = at;
  else if (drag.is === "wall") {
    const b = drag.box;
    const [x, y] = [Math.max(0, Math.min(W, Math.round(p.x))), Math.max(0, Math.min(H, Math.round(p.y)))];
    const next = { ...b };
    if (drag.edge === "l" && x < b.x + b.w) Object.assign(next, { x, w: b.x + b.w - x });
    if (drag.edge === "r" && x > b.x) next.w = x - b.x;
    if (drag.edge === "t" && y < b.y + b.h) Object.assign(next, { y, h: b.y + b.h - y });
    if (drag.edge === "b" && y > b.y) next.h = y - b.y;
    if (next.x !== b.x || next.y !== b.y || next.w !== b.w || next.h !== b.h) {
      if (apply([{ do: "reshape", id: drag.id, x: next.x, y: next.y, w: next.w, h: next.h }], true) !== null) drag.box = next;
    }
  } else if (drag.is === "plate") {
    const [lx, ly] = drag.cells[drag.cells.length - 1] ?? at;
    const n = Math.max(Math.abs(at[0] - lx), Math.abs(at[1] - ly));
    for (let i = 1; i <= n; i++) {
      const c: Spot = [Math.round(lx + ((at[0] - lx) * i) / n), Math.round(ly + ((at[1] - ly) * i) / n)];
      if (!drag.cells.some(([a, b]) => a === c[0] && b === c[1])) drag.cells.push(c);
    }
  } else if (drag.is === "line") Object.assign(drag, { x: p.x, y: p.y });
  else if (drag.is === "erase") wipe(at);
  else if (drag.is === "part") {
    const id = drag.id;
    const part = design().parts.find((q) => q.id === id);
    if (!part) return;
    if (!drag.moved && at[0] === drag.from[0] && at[1] === drag.from[1]) return;
    drag.moved = true;
    const s = spec[part.kind];
    aimGhost(part.kind, p.x - drag.dx + s.w / 2, p.y - drag.dy + s.h / 2, part.id);
  }
}

export function lift(px: number, py: number) {
  const p = stage.at(px, py);
  const t = tool();
  if (phase() !== "build") return;
  if (t.is === "part") {
    if (ghost?.at && p.side === 0) {
      const g = ghost.at;
      const id = apply([{ do: "place", kind: t.kind, x: g[0], y: g[1] }]);
      if (id !== null) placed(t.kind);
    } else if (ghost?.why && p.side === 0) say(ghost.why);
    ghost = null;
    return;
  }
  const d = drag;
  drag = null;
  if (!d) return;
  if (d.is === "room") {
    const r = freeRoom(d.from, d.to);
    if (r.w > 0) apply([{ do: "room", x: r.x, y: r.y, w: r.w, h: r.h }]);
  } else if (d.is === "plate") {
    if (d.off) {
      const mine = d.cells.filter((c) => plateAt(design(), c));
      if (mine.length) apply(mine.map(([x, y]) => ({ do: "remove_plate", x, y })));
    } else if (d.cells.length) apply([{ do: "plate", cells: d.cells }]);
  } else if (d.is === "line") {
    const to = partAt(design(), cellOf(p.x, p.y));
    if (to && to.id !== d.from) apply([{ do: "link", a: d.from, b: to.id }]);
  } else if (d.is === "part" && d.moved) {
    if (ghost?.at) apply([{ do: "move", id: d.id, x: ghost.at[0], y: ghost.at[1] }]);
    else if (ghost?.why) say(ghost.why);
    ghost = null;
  }
}

function placed(kind: Kind) {
  if (kind === "helm") setTool({ is: "hand" });
}

export function leave() {
  if (!drag) ghost = null;
  pointer = null;
}

export function removePicked() {
  const p = picked();
  if (p?.is === "part") apply([{ do: "remove_part", id: p.id }]);
  if (p?.is === "room") apply([{ do: "remove_room", id: p.id }]);
  setPicked(null);
}

const INK = { good: "#f0b429", bad: "#e2492b", soft: "#dfe8ea", power: "#f2c230", heat: "#6fc3d8", charges: "#e07a5a" };

function paint(s: Stage) {
  s.pick = [-9, -9];
  const mine = s.hulls[0];
  if (!mine) return;
  const ink = mine.ink;
  const d = design();
  if (phase() !== "build") {
    const at = foe().design.parts.findIndex((p) => p.id === aimed());
    if (phase() === "fight" && at >= 0) s.pick[1] = at;
    return;
  }
  const up = (y: number, h = 0) => H - y - h;
  const t = tool();
  const px = 1 / s.scale;
  const drawing = t.is === "room" || t.is === "plate";
  for (let y = 0; y <= H; y++)
    for (let x = 0; x <= W; x++) {
      const r = (drawing ? 1.6 : 1.1) * px;
      mine.under.rect(x - r, y - r, r * 2, r * 2, "#a9bcc6", drawing ? 0.75 : 0.35, -1.2);
    }
  mine.under.frame(0, 0, W, H, 1 * px, "#a9bcc6", 0.35, -1.2);
  const pick = picked();
  const box = (p: { kind: Kind; x: number; y: number }, hex: string, a = 1, t2 = 2) => {
    const q = spec[p.kind];
    ink.frame(p.x, up(p.y, q.h), q.w, q.h, t2 * px, hex, a, 0.12);
  };
  const showLines = t.is === "line" || pick?.is === "part";
  if (showLines) {
    for (const r of report().routes) {
      const near = pick?.is === "part" ? r.a === pick.id || r.b === pick.id : true;
      if (!near) continue;
      const pts = r.path.map((c) => [(c % W) + 0.5, up(Math.floor(c / W)) - 0.28] as Spot);
      const off = { power: 0, heat: -0.14, charges: 0.14 }[r.flow];
      for (let i = 0; i + 1 < pts.length; i++) ink.line(pts[i][0] + off, pts[i][1] + off, pts[i + 1][0] + off, pts[i + 1][1] + off, 3.2 * px, INK[r.flow], 0.95, 0.13);
      for (const e of [pts[0], pts[pts.length - 1]]) ink.disc(e[0] + off, e[1] + off, 4.2 * px, INK[r.flow], 1, 0.14, 12);
    }
  }
  if (pick?.is === "part") {
    const p = d.parts.find((q) => q.id === pick.id);
    if (p) box(p, INK.good);
  }
  if (pick?.is === "room") {
    const r = d.rooms.find((q) => q.id === pick.id);
    if (r) {
      ink.frame(r.x, up(r.y, r.h), r.w, r.h, 2.5 * px, INK.good, 1, 0.12);
      for (const [hx, hy] of [
        [r.x + r.w / 2, up(r.y)],
        [r.x + r.w / 2, up(r.y, r.h)],
        [r.x, up(r.y, r.h / 2)],
        [r.x + r.w, up(r.y, r.h / 2)],
      ])
        ink.disc(hx, hy, 6 * px, INK.good, 1, 0.13, 14);
    }
  }
  if (pick?.is === "crew") for (const p of d.parts) if (spec[p.kind].post) box(p, INK.good, 0.65 + 0.35 * Math.sin(performance.now() / 180));
  for (const w of report().problems) {
    if (!w.stops) continue;
    const p = w.part === null ? undefined : d.parts.find((q) => q.id === w.part);
    if (p) box(p, INK.bad, 0.9);
    const r = w.room === null ? undefined : d.rooms.find((q) => q.id === w.room);
    if (r) ink.frame(r.x, up(r.y, r.h), r.w, r.h, 2.5 * px, INK.bad, 0.9, 0.12);
  }
  if (t.is === "part" || (drag?.is === "part" && drag.moved)) {
    const kind = t.is === "part" ? t.kind : ghost?.kind;
    if (kind) {
      const { inside } = places(kind, drag?.is === "part" ? drag.id : null);
      const lit = new Set<string>();
      for (const [x, y] of inside) for (const [a, b] of cells({ kind, x, y })) lit.add(`${a},${b}`);
      for (const c of lit) {
        const [x, y] = c.split(",").map(Number);
        ink.rect(x + 0.04, up(y, 1) + 0.04, 0.92, 0.92, INK.good, 0.2, 0.09);
      }
    }
  }
  if (ghost) {
    const g = ghost;
    const q = spec[g.kind];
    const [x, y] = g.at ?? g.want;
    const hex = g.at ? INK.good : INK.bad;
    ink.rect(x, up(y, q.h), q.w, q.h, hex, 0.42, 0.11);
    ink.frame(x, up(y, q.h), q.w, q.h, 2.5 * px, hex, 1, 0.12);
    if (g.fresh) ink.frame(x - 0.12, up(y, q.h) - 0.12, q.w + 0.24, q.h + 0.24, 1.5 * px, INK.soft, 0.9, 0.12);
    if (q.mount === "facing_enemy") for (let k = 0; k < 3; k++) ink.line(x + q.w + 0.25 + k * 0.5, up(y, q.h) + q.h / 2, x + q.w + 0.5 + k * 0.5, up(y, q.h) + q.h / 2, 3 * px, hex, 0.9 - k * 0.25, 0.12);
    if (q.mount === "open_below") for (let k = 0; k < 3; k++) ink.line(x + q.w / 2, up(y, q.h) - 0.25 - k * 0.5, x + q.w / 2, up(y, q.h) - 0.5 - k * 0.5, 3 * px, hex, 0.9 - k * 0.25, 0.12);
    if (q.mount === "open_above") for (let k = 0; k < 3; k++) ink.line(x + q.w / 2, up(y) + 0.25 + k * 0.5, x + q.w / 2, up(y) + 0.5 + k * 0.5, 3 * px, hex, 0.9 - k * 0.25, 0.12);
  }
  if (drag?.is === "room") {
    const r = freeRoom(drag.from, drag.to);
    if (r.w) {
      ink.rect(r.x, up(r.y, r.h), r.w, r.h, INK.soft, 0.3, 0.1);
      ink.frame(r.x, up(r.y, r.h), r.w, r.h, 2.5 * px, INK.soft, 1, 0.11);
      for (let x = 1; x < r.w; x++) ink.line(r.x + x, up(r.y, r.h), r.x + x, up(r.y), 1 * px, INK.soft, 0.4, 0.1);
      for (let y = 1; y < r.h; y++) ink.line(r.x, up(r.y + y), r.x + r.w, up(r.y + y), 1 * px, INK.soft, 0.4, 0.1);
    }
  }
  if (drag?.is === "plate") for (const [x, y] of drag.cells) if (drag.off || (!roomAt(d, [x, y]) && !plateAt(d, [x, y]))) ink.rect(x + 0.05, up(y, 1) + 0.05, 0.9, 0.9, drag.off ? INK.bad : INK.soft, 0.55, 0.1);
  if (drag?.is === "line") {
    const from = d.parts.find((p) => p.id === (drag as { from: number }).from);
    if (from) {
      const s2 = spec[from.kind];
      const over = partAt(d, cellOf(drag.x, drag.y));
      const flow = over && over.id !== from.id ? flowOf(from.kind, over.kind) : null;
      const hex = flow ? INK[flow] : INK.soft;
      box(from, hex);
      if (over && over.id !== from.id) box(over, flow ? hex : INK.bad);
      ink.line(from.x + s2.w / 2, up(from.y, s2.h / 2), drag.x, up(drag.y), 4 * px, hex, 1, 0.14);
      ink.disc(drag.x, up(drag.y), 6 * px, hex, 1, 0.14, 14);
    }
  } else if (t.is === "line" && pointer) {
    const over = partAt(d, cellOf(pointer.x, pointer.y));
    if (over) box(over, INK.good);
  }
  const m = last();
  if (m && marks()) {
    const now = performance.now() / 1000;
    for (const k of m.story.tracks) {
      const hex = k.kind === "bolt" ? "#ffe3a0" : k.kind === "beam" ? "#ff8a4a" : "#e2492b";
      if (k.kind === "bolt") {
        ink.line(k.x0, up(k.y0), k.x1, up(k.y1), 2 * px, hex, 0.55, 0.15);
        ink.disc(k.x1, up(k.y1), 2.6 * px, hex, 0.8, 0.15, 8);
      } else if (k.kind === "beam") ink.disc(k.x1, up(k.y1), 5 * px, hex, 0.35, 0.15, 10);
      else {
        ink.line(k.x0, up(k.y0), k.x1, up(k.y1), 1.4 * px, hex, 0.4, 0.15);
        for (let i = 0; i < 4; i++) {
          const a = i * 0.785 + 0.4;
          const l = 6 * px;
          ink.line(k.x1 - Math.cos(a) * l, up(k.y1) - Math.sin(a) * l, k.x1 + Math.cos(a) * l, up(k.y1) + Math.sin(a) * l, 1.8 * px, hex, 0.75, 0.15);
        }
      }
    }
    const e = m.story.causes[0]?.[0];
    if (e) ink.ring(e.x, up(e.y), 0.72 + 0.06 * Math.sin(now * 4), 3 * px, "#ffffff", 0.95, 0.16);
  }
}

export function flowOf(a: Kind, b: Kind): rules.Flow | null {
  const [p, q] = [spec[a], spec[b]];
  const feeds = (x: rules.Spec, y: rules.Spec) => x.charges > 0 && (y.burns > 0 || y.charges > 0);
  if (feeds(p, q) || feeds(q, p)) return "charges";
  const cooler = (k: Kind) => k === "radiator" || k === "water";
  if (cooler(a) || cooler(b)) return "heat";
  const electric = (x: rules.Spec) => x.makes > 0 || x.draws > 0 || x.stores > 0;
  return electric(p) && electric(q) ? "power" : null;
}

let seed = 1;
let owed = 0;
let seen = 0;
let ending = 0;
let orders: { t: number; c: Command }[] = [];
let labelKey = 0;
let replay = false;
let fought = "";

function read() {
  [stage.was, stage.now] = [stage.now, stage.was];
  rules.view(stage.now.data);
  stage.now.index();
}

export function fight(again = false) {
  if (!report().flies && !again) return;
  if (!again) seed = 1 + Math.floor(Math.random() * 1e6);
  orders = [];
  replay = false;
  fought = ship();
  begun();
  batch(() => {
    setPhase("fight");
    setPicked(null);
    setPaused(false);
    setAimed(null);
    setLast(null);
    setLength(0);
  });
  setToolRaw({ is: "hand" });
}

function begun() {
  rules.startFight(design(), foe().design, seed);
  stage.setShip(0, design(), report());
  stage.setShip(1, foe().design, foe().report);
  stage.smoke.clear();
  read();
  read();
  stage.live = true;
  stage.mode = "fight";
  owed = 0;
  seen = 0;
  ending = 0;
  setLabels([]);
  setSilent([0, 0]);
}

export function order(c: Command) {
  rules.command(c);
  orders.push({ t: stage.now.t, c });
}

export function setRange(range: Range) {
  const o = { ...design().orders, range };
  if (phase() === "fight") order({ do: "orders", side: 0, orders: o });
  apply([{ do: "orders", orders: o }], true);
  fought = ship();
}

export function setAim(aim: Aim) {
  const o = { ...design().orders, aim };
  setAimed(null);
  if (phase() === "fight") order({ do: "orders", side: 0, orders: o });
  apply([{ do: "orders", orders: o }], true);
  fought = ship();
}

function pressFight(p: { side: Side; x: number; y: number }) {
  const at = cellOf(p.x, p.y);
  if (p.side === 1) {
    const part = partAt(foe().design, at);
    if (part) {
      setAimed(part.id);
      order({ do: "target", side: 0, part: part.id });
    }
    return;
  }
  const part = partAt(design(), at);
  const who = picked();
  if (who?.is === "crew" && part && spec[part.kind].post) {
    order({ do: "post", side: 0, who: who.who, part: part.id });
    setPicked(null);
  }
}

export function seek(t: number) {
  begun();
  replay = true;
  let i = 0;
  while (stage.now.t < t && stage.now.end === 0) {
    while (i < orders.length && orders[i].t <= stage.now.t) rules.command(orders[i++].c);
    rules.step(1);
    read();
  }
  rules.news(0);
  seen = rules.news(0).length;
  setClock(stage.now.t / 20);
}

export function watch(t: number) {
  seek(Math.max(0, t));
  setPaused(false);
  setSpeed(1);
}

const TELL: Partial<Record<rules.What, (n: News, d: Design) => string | null>> = {
  broken: (n, d) => `${nameOf(d, n.part)} broken`,
  gone: (n, d) => `${nameOf(d, n.part)} lost`,
  too_hot: (n, d) => `${nameOf(d, n.part)} too hot`,
  line_cut: (n) => `${{ power: "Power", heat: "Cooling", charges: "Charge" }[n.flow ?? "power"]} line cut`,
  blew_up: (n, d) => `${nameOf(d, n.part)} blew up`,
  down: (n) => `${n.who === null ? "Crew" : begin.people[n.who].name} is down`,
  broke_off: () => "Broke off",
  quiet: (n, d) => (n.state === "no_power" ? `${nameOf(d, n.part)} has no power` : n.state === "no_charges" ? `${nameOf(d, n.part)} has no charges` : null),
  flat: (n, d) => `${nameOf(d, n.part)} empty`,
};
export const nameOf = (d: Design, id: number | null) => {
  const p = d.parts.find((q) => q.id === id);
  return p ? spec[p.kind].name : "Part";
};

function hear() {
  const list = rules.news(seen);
  seen += list.length;
  if (!list.length) return;
  const now = performance.now();
  const fresh: Label[] = [];
  for (const n of list) {
    const d = n.side === 0 ? design() : foe().design;
    const good = n.what === "fixed" || n.what === "speaks";
    const text = n.what === "fixed" ? `${nameOf(d, n.part)} fixed` : (TELL[n.what]?.(n, d) ?? null);
    if (text) fresh.push({ key: labelKey++, side: n.side, x: n.x, y: n.y, text, tone: good ? "good" : "bad", until: now + 2100 });
  }
  const all = [...labels(), ...fresh];
  const keep = (side: Side) => all.filter((l) => l.side === side).slice(side === 0 ? -5 : -3);
  setLabels([...keep(0), ...keep(1)]);
}

export function tick(dt: number) {
  if (labels().some((l) => l.until < performance.now())) setLabels(labels().filter((l) => l.until >= performance.now()));
  if (!stage.live) return;
  if (paused()) {
    owed = 0;
    return;
  }
  if (stage.now.end !== 0) {
    stage.alpha = 1;
    ending += dt;
    if (ending > 1.5 && phase() === "fight") finish();
    return;
  }
  owed += Math.min(dt, 0.1) * 20 * speed();
  let i = 0;
  while (owed >= 1 && stage.now.end === 0) {
    if (replay) while (i < orders.length) {
      if (orders[i].t === stage.now.t) rules.command(orders[i].c);
      i++;
    }
    i = 0;
    rules.step(1);
    read();
    stage.bangs(stage.now);
    owed--;
  }
  stage.alpha = Math.min(1, owed);
  hear();
  const [a, b] = [stage.now.ship(0).silent, stage.now.ship(1).silent];
  batch(() => {
    setSilent([a, b]);
    setClock(stage.now.t / 20);
    setDistance(Math.round(stage.now.gap));
  });
}

function finish() {
  const won = stage.now.end === 1 ? true : stage.now.end === 2 ? false : null;
  const told = rules.story(won ? 1 : 0);
  const mine = rules.story(0);
  const o: Outcome = { rival: foe().design.name, won, seconds: stage.now.t / 20, ship: fought, story: won ? { ...told, tracks: mine.tracks } : mine };
  batch(() => {
    setLast(o);
    setLength(stage.now.t);
    setRecord({ ...record(), [o.rival]: o });
    setPhase("after");
    setLabels([]);
  });
}

export function change() {
  stage.calm();
  stage.mode = "build";
  stage.setShip(0, design(), report());
  stage.setShip(1, foe().design, foe().report);
  batch(() => {
    setPhase("build");
    setMarks(true);
    setSilent([0, 0]);
    setLabels([]);
    setTab("build");
    setPaused(false);
  });
}

export function reason(e: News, d: Design, before: News | undefined): string {
  const part = nameOf(d, e.part);
  const by = e.by && { bolt: "A bolt", shell: "A shell", missile: "A missile", beam: "A burner", pellet: "Scatter shot", blast: "The blast", heat: "Heat", fire: "Fire", broke: "" }[e.by];
  switch (e.what) {
    case "broken":
      return by ? `${by} broke the ${part.toLowerCase()}` : `${part} broke`;
    case "gone":
      return e.by === "broke" ? `The ${part.toLowerCase()} went with it` : by ? `${by} destroyed the ${part.toLowerCase()}` : `${part} destroyed`;
    case "too_hot":
      return e.by === "beam" ? `A burner made the ${part.toLowerCase()} too hot` : before ? `${part} got too hot` : `${part} made more heat than it could lose`;
    case "line_cut":
      return `${by || "A hit"} cut the ${{ power: "power", heat: "cooling", charges: "charge" }[e.flow ?? "power"]} line from the ${part.toLowerCase()} to the ${nameOf(d, e.other).toLowerCase()}`;
    case "blew_up":
      return `The ${part.toLowerCase()} blew up`;
    case "broke_off":
      return "Part of the ship broke off";
    case "flat":
      return `The ${part.toLowerCase()} ran empty`;
    case "quiet":
      return { works: "", broken: `${part} could not shoot`, gone: `No ${part.toLowerCase()} left there`, hot: `${part} could not shoot`, no_power: `${part} had no power`, no_charges: `${part} had no charges` }[e.state ?? "broken"];
    default:
      return part;
  }
}

export function chain(c: News[], d: Design): string[] {
  const out: { text: string; name: string; n: number }[] = [];
  for (const [i, e] of c.entries()) {
    const text = reason(e, d, c[i - 1]);
    const same = out.find((o) => o.text === text);
    if (same) same.n++;
    else out.push({ text, name: nameOf(d, e.part).toLowerCase(), n: 1 });
  }
  return out.map((o) => {
    if (o.n === 1) return o.text;
    const many = `${o.n === 2 ? "both" : `all ${o.n}`} ${o.name === "battery" ? "batteries" : `${o.name}s`}`;
    const text = o.text.replace(`the ${o.name}`, many);
    return text === o.text ? `${many[0].toUpperCase()}${many.slice(1)}${o.text.slice(o.name.length)}` : text;
  });
}
