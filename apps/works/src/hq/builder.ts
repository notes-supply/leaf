/** Draft on the actual floor. Only the final press submits a company edit. */
import {
  arrange,
  type Change,
  CONFLICTS,
  contains,
  type Door,
  DOORS,
  gap,
  type Headquarters,
  LIMITS,
  middle,
  OLD_WINGS,
  type Rect,
  ROOM_TIERS,
  roomName,
  type RoomSource,
  SHELLS,
  sourceRoom,
  stairs,
  type Wing,
} from "@sequoia-leaf/core/interiors.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { CORAL, GOLD, LEAF, PAPER, SKY } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { awayButton } from "../ui/finger.ts";
import { button } from "../ui/parts.ts";
import { pixels } from "./doors.ts";
import { DIRECTION, floorLabel, opening, reach, type Sketch, sketch, snap, suggest, union } from "./layout.ts";
import { drawingBoard, scene } from "./scene.ts";
import { storey } from "./storey.ts";
import type { Draft, Walk } from "./walk.ts";

export interface Tools {
  latest: () => Headquarters;
  follow: (change: () => Change, draw: () => void, undo?: () => void) => void;
  view: Walk;
  layout: (row: HTMLElement[], rail: HTMLElement, end: HTMLElement[], title: HTMLElement) => void;
  note: (text: string, bad?: boolean) => void;
  save: (change: Change) => void;
  cancel: () => void;
}

export function drafts(latest: () => Headquarters) {
  const board = drawingBoard();
  return (change: Change, level: number) => {
    const hq = latest();
    const plan = arrange(hq.building, change, hq.personal?.tier);
    return typeof plan === "string" ? plan : scene(storey(plan, level, hq.rev), hq.id * 37, board);
  };
}

export function outline(g: Ctx, r: Rect, colour: string, handles = false) {
  const { x, y, w, h } = pixels(r);
  for (const z of [0, h - 2]) R(g, x, y + z, w, 2, colour);
  for (const z of [0, w - 2]) R(g, x + z, y, 2, h, colour);
  if (!handles) return;
  for (let i = TILE; i < w; i += TILE) {
    R(g, x + i, y, 1, 5, colour);
    R(g, x + i, y + h - 5, 1, 5, colour);
  }
  for (let j = TILE; j < h; j += TILE) {
    R(g, x, y + j, 5, 1, colour);
    R(g, x + w - 5, y + j, 5, 1, colour);
  }
  for (const u of [x, x + w - 8])
    for (const v of [y, y + h - 8]) {
      R(g, u - 1, v - 1, 10, 10, SKY[0]);
      R(g, u, v, 8, 8, colour);
      R(g, u + 2, v + 2, 4, 4, PAPER[2]);
    }
}

export function stepper(label: string, adjust: (diff: number) => void) {
  const read = el("span", "hq-value");
  function key(d: number) {
    const b = button("wood sm", [d > 0 ? "+" : "−"], () => adjust(d));
    b.setAttribute("aria-label", (d > 0 ? "Increase " : "Decrease ") + label.toLowerCase());
    return b;
  }
  const dec = key(-1),
    inc = key(1);
  const control = el("div", "hq-step", {}, el("small", "", {}, label), dec, read, inc);
  return {
    control,
    set(value: number, min: number, max: number) {
      read.textContent = String(value);
      dec.disabled = value <= min;
      inc.disabled = value >= max;
    },
  };
}

export function wallControl(apply: (span: number) => void) {
  let full = 0,
    previous = 3,
    now = 0;
  const control = button("wood sm", ["Full"], () => apply(now === full ? Math.min(full - 1, previous) : full));
  control.title = "Open the entire shared wall";
  control.setAttribute("aria-label", "Open full wall");
  return {
    control,
    set(span: number, max: number) {
      now = span;
      full = max;
      if (span < max) previous = span;
      control.disabled = max <= 1;
      control.setAttribute("aria-pressed", String(span === max));
    },
  };
}

export function construction(
  { latest, follow, view, layout, note, save, cancel }: Tools,
  at: number,
  kind?: Wing,
  origin?: RoomSource,
) {
  const tier = latest().personal?.tier ?? Infinity;
  const project = origin?.from === "old" && kind ? OLD_WINGS[kind] : undefined;
  const free = !project && tier >= ROOM_TIERS.custom;
  const plan = latest().building;
  const preview = drafts(latest);
  const room = plan.rooms[at];
  if (!room) return;
  const original = roomName(room);
  const source = sourceRoom(plan, origin);
  let current = sketch(plan, at, kind, origin, tier);
  const hall = current.action === "reshape" && at === 0;
  const parent = (kind ? room : (plan.rooms[room.parent] ?? room)).plot;
  let art: ReturnType<typeof scene> | undefined;
  let handle: "resize" | "shift" | "entry" = "shift";
  let before = current;
  const title = el("b", "hq-plan-name");
  const width = stepper("Width", (d) => resize(d, 0)),
    height = stepper("Depth", (d) => resize(0, d));
  const span = stepper("Gap", (d) => paint(opening(parent, current, current.entry.span + d)));
  const all = wallControl((n) => paint(opening(parent, current, n)));
  const side = el("div", "hq-sides");
  const options = new Map<Door, HTMLButtonElement>();
  for (const d of DOORS) {
    const b = button("wood sm", [DIRECTION[d]], () => paint(suggest(latest().building, parent, current, d), true));
    b.disabled =
      (d === "up" && parent.level >= LIMITS.storeys - 1) || (d === "down" && parent.level <= LIMITS.basement);
    b.hidden = stairs(d) && tier < ROOM_TIERS.floors;
    options.set(d, b);
    side.append(b);
  }
  const empty = button("wood sm hq-toggle", [el("span", "", {}, "Furnished"), el("span", "", {}, "Empty")], () => {
    if (current.action === "build") paint({ ...current, furnished: !current.furnished });
  });
  empty.hidden = !kind || !!project || origin?.from === "stored" || (!source && kind === "empty");
  const apply = button("sm", [project ? "Uncover" : kind ? "Place room" : "Save shape"], () => save(current));
  width.control.hidden = height.control.hidden = !free;
  side.hidden = hall;
  layout(
    [el("div", "acts hq-sides-row", {}, side, empty)],
    el("div", "places hq-tools", {}, width.control, height.control, span.control, all.control),
    [awayButton(false, cancel), apply],
    title,
  );

  function resize(dw: number, dh: number) {
    const p = current.plot;
    paint(snap(parent, current, { w: p.w + dw, h: p.h + dh }, current.door, middle(p), true));
  }
  const draft: Draft = {
    get preview() {
      return art;
    },
    get level() {
      return current.plot.level;
    },
    draw(g) {
      const valid = !!art;
      const colour = valid ? LEAF : CORAL;
      const { x, y, w, h } = pixels(current.plot);
      if (!valid) R(g, x, y, w, h, CORAL + "49");
      outline(g, current.plot, colour, free);
      if (!hall) {
        const door = gap(current);
        const box = pixels(door);
        R(g, box.x, box.y, box.w, box.h, GOLD[1] + "38");
        outline(g, door, GOLD[2]);
      }
    },
    grab(p) {
      before = current;
      if (!hall && contains(gap(before), p)) {
        handle = "entry";
        return true;
      }
      const r = before.plot;
      if (!contains(r, p)) return false;
      const corner = free && (p.x === r.x || p.x === r.x + r.w - 1) && (p.y === r.y || p.y === r.y + r.h - 1);
      handle = corner ? "resize" : "shift";
      return corner || !hall;
    },
    drag(start, p) {
      const dx = p.x - start.x,
        dy = p.y - start.y,
        r = before.plot;
      const centre = middle(r);
      if (handle === "entry") {
        const m = middle(gap(before));
        paint(opening(parent, before, before.entry.span, { x: m.x + dx, y: m.y + dy }));
      } else if (handle === "resize") {
        const left = start.x === r.x,
          top = start.y === r.y;
        const w = r.w + (left ? -dx : dx),
          h = r.h + (top ? -dy : dy);
        const aim = { x: r.x + (left ? dx : 0) + Math.floor(w / 2), y: r.y + (top ? dy : 0) + Math.floor(h / 2) };
        paint(snap(parent, before, { w, h }, before.door, aim, true));
      } else paint(snap(parent, before, r, before.door, { x: centre.x + dx, y: centre.y + dy }, false));
    },
    tap(p) {
      if (hall) return;
      if (stairs(current.door) || contains(gap(current), p) || contains(parent, p))
        paint(opening(parent, current, current.entry.span, p));
      else paint(snap(parent, current, current.plot, current.door, p, false));
    },
  };
  function frame() {
    view.show(draft, union(parent, current.plot));
  }
  function paint(value: Sketch, reframe = false) {
    current = value;
    const { plot, entry, door } = current;
    const result = preview(current, plot.level);
    art = typeof result === "string" ? undefined : result;
    const name =
      project?.title ?? (source ? roomName(source) : current.action === "build" ? SHELLS[current.kind].name : original);
    title.textContent = name + " · " + floorLabel(plot.level);
    for (const [d, b] of options) b.setAttribute("aria-pressed", String(d === door));
    width.set(plot.w, LIMITS.min, LIMITS.max);
    height.set(plot.h, LIMITS.min, LIMITS.max);
    all.control.hidden = span.control.hidden = hall;
    all.control.inert = span.control.inert = stairs(door);
    all.set(entry.span, reach(parent, current));
    span.set(entry.span, 1, reach(parent, current));
    empty.classList.toggle("on", current.action === "build" && !current.furnished);
    apply.disabled = !art;
    if (typeof result === "string") note(CONFLICTS[result], true);
    else if (hall) note("Drag a corner to resize the hall.");
    else if (stairs(door)) note("Drag the room. Tap where the stairs should land on both floors.");
    else
      note(
        free
          ? "Drag to slide · Stretch a corner · Move the gold opening"
          : "Choose a wall · Slide the room · Move the gold opening",
      );
    if (reframe) frame();
  }
  follow(
    () => current,
    () => paint(current),
  );
  paint(current, true);
}
