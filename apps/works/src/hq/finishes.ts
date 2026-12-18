import {
  type Change,
  CONFLICTS,
  contains,
  entryAt,
  type Finish,
  fitsWall,
  type Fixture,
  FIXTURES,
  type Flooring,
  FLOORS,
  gap,
  LIMITS,
  middle,
  type Mount,
  RAIL,
  roomName,
  sharedWall,
  SHELLS,
  type Tile,
  type Wall,
  wallLength,
  WALLS,
} from "@sequoia-leaf/core/interiors.ts";
import { choices } from "@sequoia-leaf/kit/choices.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { GOLD } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";
import { clamp, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { selectSlot, toolSlot } from "../ui/dock.ts";
import { awayButton } from "../ui/finger.ts";
import { button, iconButton, yardIcon } from "../ui/parts.ts";
import { undoButton } from "../ui/undo-button.ts";
import { fixtureAt, stroke } from "./brush.ts";
import { drafts, outline, stepper, type Tools, wallControl } from "./builder.ts";
import { canopy } from "./glass.ts";
import { DIRECTION, union } from "./layout.ts";
import { fixture, loft } from "./loft.ts";
import { flooring, material, materials } from "./materials.ts";
import type { Draft } from "./walk.ts";
import { rim } from "./workfloor.ts";

const walls: Record<Wall, string> = {
  plaster: "Plaster",
  sage: "Sage",
  paper: "Wallpaper",
  atlas: "Star chart",
  timber: "Timber",
  brick: "Brick",
  tile: "Tiles",
  glass: "Glass",
};
function samples<K extends string>(
  keys: readonly K[],
  title: (key: K) => string,
  draw: (key: K) => HTMLCanvasElement,
  choose: (key: K) => void,
) {
  const row = el("div", "hq-swatches");
  const buttons = new Map<K, HTMLButtonElement>();
  for (const key of keys) {
    const swatch = toolSlot(title(key), draw(key), () => choose(key));
    tip(swatch, title(key));
    buttons.set(key, swatch);
    row.append(swatch);
  }
  return {
    row,
    select: (value: K | null) => {
      for (const [key, b] of buttons) selectSlot(b, key === value);
    },
  };
}

type Mode = "Room" | "Floor" | "Wall";
export function paintRoom({ latest, follow, view, layout, note, save, cancel }: Tools, at: number) {
  const room = latest().building.rooms[at];
  if (!room) return;
  const { plot } = room;
  const preview = drafts(latest);
  let frame = rim(latest().building, at);
  let state: Finish = { floor: room.floor, wall: room.wall, mosaic: room.mosaic ?? [], mounts: room.mounts ?? [] };
  const undo: Finish[] = [],
    redo: Finish[] = [];
  let mode: Mode = "Room",
    box = false,
    mirror = false,
    erase = false;
  let tile: Flooring = "walnut",
    fitting: Fixture = "pendant";
  let paint: ReturnType<typeof stroke> | undefined;
  let moving: Mount | undefined;
  let cursor: Mount | undefined;
  let picture: ReturnType<typeof preview>;
  const name = el("input", "k-field name", {
    type: "text",
    maxlength: LIMITS.name,
    placeholder: SHELLS[room.kind].name,
    "aria-label": "Room name",
  });
  name.value = room.name ?? "";
  const change = (): Change => ({ action: "finish", room: at, ...state, name: name.value });
  const apply = button("sm", ["Save look"], () => save(change()));
  const label = el("b", "hq-plan-name");
  function record(next: Finish) {
    if (JSON.stringify(state) === JSON.stringify(next)) return;
    undo.push(state);
    redo.length = 0;
    state = next;
    render();
  }
  function restore(from: Finish[], to: Finish[]) {
    const previous = from.pop();
    if (!previous) return;
    to.push(state);
    state = previous;
    render();
  }
  const back = undoButton(null, () => restore(undo, redo));
  const forward = iconButton("wood sm hq-redo", yardIcon("undo"), "Redo", () => restore(redo, undo));
  tip(forward, "Redo");
  const floors = samples(
    FLOORS,
    (k) => materials[k],
    (key) => {
      const { c, g } = makeCanvas(40, 40);
      flooring(g, key, 3, 3, { x: 0, y: 0 });
      return c;
    },
    (v) => {
      if (mode === "Room") record({ ...state, floor: v });
      else {
        tile = v;
        erase = false;
        controls();
      }
    },
  );
  const panels = samples(
    WALLS,
    (k) => walls[k],
    (key) => {
      const { c, g } = makeCanvas(40, 40);
      g.translate(-28, 64);
      if (key === "glass") canopy(g, 96, 64, room, 21, true);
      else loft(g, 96, key, 21);
      return c;
    },
    (v) => record({ ...state, wall: v }),
  );
  const fixtures = samples(
    FIXTURES,
    (k) => RAIL[k].name,
    (key) => {
      const { c, g } = makeCanvas(72, 88);
      g.translate(36, 88);
      fixture(g, key, 0, 21, 88, true);
      return c;
    },
    (v) => {
      fitting = v;
      erase = false;
      controls();
    },
  );
  const wiped = button("wood sm", ["Erase"], () => {
    erase = !erase;
    controls();
  });
  const fill = button("wood sm", ["Box"], () => {
    box = !box;
    controls();
  });
  const reflect = button("wood sm", ["Mirror"], () => {
    mirror = !mirror;
    controls();
  });
  const tools = el("div", "acts hq-paint", {}, fill, reflect, wiped);
  const palette = el("div", "places hq-tools hq-finish", {}, floors.row, panels.row, fixtures.row, tools);
  const tabs = choices<Mode>(
    [
      { id: "Room", name: "Room" },
      { id: "Floor", name: "Floor" },
      { id: "Wall", name: "Wall" },
    ],
    {
      kind: "tabs",
      name: "Finishes",
      look: "sm",
      page: palette,
      chosen: mode,
      choose(key) {
        mode = key;
        paint = moving = cursor = undefined;
        erase = false;
        controls();
      },
    },
  );
  const bar = el("div", "acts hq-modes", {}, tabs.el, back, forward);
  layout([bar, label], palette, [awayButton(false, cancel), apply], name);
  function controls() {
    floors.row.hidden = mode === "Wall";
    panels.row.hidden = mode !== "Room";
    fixtures.row.hidden = mode !== "Wall";
    tools.hidden = mode === "Room";
    reflect.hidden = fill.hidden = mode !== "Floor";
    back.disabled = undo.length === 0;
    forward.disabled = redo.length === 0;
    fill.setAttribute("aria-pressed", String(box));
    reflect.setAttribute("aria-pressed", String(mirror));
    wiped.setAttribute("aria-pressed", String(erase));
    floors.select(mode === "Room" ? state.floor : erase ? null : tile);
    panels.select(state.wall);
    fixtures.select(erase ? null : fitting);
    label.textContent =
      mode === "Room"
        ? materials[state.floor] + " · " + walls[state.wall]
        : erase
          ? "Erase"
          : mode === "Floor"
            ? materials[tile]
            : RAIL[fitting].name;
    note(
      mode === "Room"
        ? "Choose a base floor and wall. Name your room."
        : mode === "Wall"
          ? "Tap the back wall to hang a piece. Drag it to move."
          : box
            ? "Drag a rectangle across the floor."
            : "Draw a path or tap one tile at a time.",
    );
  }
  function render() {
    frame = rim(latest().building, at);
    picture = preview(change(), plot.level);
    apply.disabled = typeof picture === "string";
    controls();
    if (typeof picture === "string") note(CONFLICTS[picture], true);
  }
  function wall(p: Tile) {
    return p.x >= plot.x && p.x < plot.x + plot.w && p.y < plot.y && p.y >= plot.y - Math.ceil(frame.rise / TILE);
  }
  function aim(start: Tile, p: Tile) {
    const kind = moving?.kind ?? fitting;
    const w = RAIL[kind].w;
    const target = moving ? moving.x + p.x - start.x : p.x - plot.x - Math.floor(w / 2);
    return { kind, x: clamp(target, 0, Math.max(0, plot.w - w)) };
  }
  function finish(start: Tile, p: Tile) {
    if (mode === "Floor" && contains(plot, start)) {
      const line = paint ?? stroke(plot, start, box, mirror);
      line.to(p);
      const mosaic = line.apply(state.mosaic ?? [], erase ? null : tile);
      paint = undefined;
      record({ ...state, mosaic });
    } else if (mode === "Wall" && wall(start)) {
      const mounts = state.mounts ?? [];
      const next = aim(start, p);
      const old = erase ? fixtureAt(mounts, p.x - plot.x) : moving;
      cursor = moving = undefined;
      if (!erase && !wall(p)) return;
      const remain = mounts.filter((m) => m !== old);
      if (!erase) {
        if (!frame.visible(next)) return note("There’s an opening here.", true);
        remain.push(next);
      }
      const updated = { ...state, mounts: remain };
      if (!fitsWall(remain, plot.w)) return note(CONFLICTS.wall_space, true);
      record(updated);
    }
  }
  const draft: Draft = {
    get preview() {
      return typeof picture === "string" ? undefined : picture;
    },
    draw(g) {
      if (mode === "Floor") {
        outline(g, plot, GOLD[2] + "55");
        if (!paint) return;
        g.save();
        g.globalAlpha = 0.85;
        for (const p of paint.tiles.values()) {
          const u = p.x + plot.x,
            v = p.y + plot.y;
          material(g, erase ? state.floor : tile, u * TILE, v * TILE, u, v);
        }
        g.restore();
      } else if (mode === "Wall") {
        const y = plot.y * TILE - frame.rise;
        for (let i = 0; i <= plot.w; i++) R(g, (plot.x + i) * TILE, y, 1, 6, GOLD[1]);
        if (cursor) {
          g.save();
          g.translate(plot.x * TILE, plot.y * TILE);
          g.globalAlpha = 0.76;
          fixture(
            g,
            cursor.kind,
            (cursor.x + RAIL[cursor.kind].w / 2) * TILE,
            21,
            frame.rise,
            frame.rise === 88 && plot.level >= 0,
          );
          g.restore();
        }
      }
    },
    grab(p) {
      paint = cursor = moving = undefined;
      if (mode === "Floor") return contains(plot, p);
      return mode === "Wall" && wall(p);
    },
    drag(start, p) {
      if (mode === "Floor") {
        paint ??= stroke(plot, start, box, mirror);
        paint.to(p);
      } else if (!erase) {
        moving = fixtureAt(state.mounts ?? [], start.x - plot.x);
        cursor = aim(start, p);
      }
    },
    tap: (p) => finish(p, p),
    release: finish,
  };
  follow(change, render, () => back.click());
  render();
  view.show(draft, view.at === at ? undefined : plot);
}

export function shortcut({ latest, follow, view, layout, note, save, cancel }: Tools, at: number, to: number) {
  const { rooms, links } = latest().building;
  const preview = drafts(latest);
  const a = rooms[at],
    b = rooms[to];
  if (!a || !b) return;
  const door = sharedWall(a.plot, b.plot);
  if (!door) return;
  const max = wallLength(a.plot, b.plot, door);
  const old = links?.find((l) => (l.a === at && l.b === to) || (l.b === at && l.a === to));
  let entry = old?.entry ?? entryAt(a.plot, b.plot, door);
  const change = (): Change => ({ action: "connect", room: at, to, entry });
  const apply = button("sm", [old ? "Save gap" : "Join rooms"], () => save(change()));
  const seal = button("wood sm", ["Fill gap"], () => save({ action: "wall", room: at, to }));
  seal.hidden = !old;
  const span = stepper("Gap", (d) => paint(entry.span + d, middle(gap({ door, entry }))));
  const all = wallControl((n) => paint(n, middle(gap({ door, entry }))));
  let scene: ReturnType<typeof preview>;
  const move = (p: Tile) => paint(entry.span, p);
  const draft: Draft = {
    get preview() {
      return typeof scene === "string" ? undefined : scene;
    },
    draw(g) {
      outline(g, gap({ door, entry }), GOLD[2]);
    },
    grab: () => true,
    drag: (_, p) => move(p),
    tap: move,
  };
  function paint(n: number, p: Tile) {
    if (!a || !b || !door) return;
    entry = entryAt(a.plot, b.plot, door, n, p);
    scene = preview(change(), a.plot.level);
    apply.disabled = typeof scene === "string";
    note(
      typeof scene === "string" ? CONFLICTS[scene] : "Drag the gold opening along the wall.",
      typeof scene === "string",
    );
    span.set(entry.span, 1, max);
    all.set(entry.span, max);
  }
  layout(
    [],
    el("div", "places hq-tools", {}, span.control, all.control, seal),
    [awayButton(false, cancel), apply],
    el("b", "hq-plan-name", {}, DIRECTION[door] + " · " + roomName(b)),
  );
  follow(change, () => paint(entry.span, middle(gap({ door, entry }))));
  paint(entry.span, middle(gap({ door, entry })));
  view.show(draft, union(a.plot, b.plot));
}
