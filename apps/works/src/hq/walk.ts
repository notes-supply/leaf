/** One walker and one camera stay alive for the whole visit. A room boundary
 * only changes the name in the header. Stairs change the floor underfoot. */
import {
  absolute,
  arrange,
  type Change,
  type Colleague,
  contains,
  entrance,
  type Fitting,
  gap,
  type Headquarters,
  type Joint,
  LIMITS,
  local,
  middle,
  mouth,
  openPath,
  type Rect,
  REPAIRS,
  roomAt,
  type Seal,
  stairs,
  type Tile,
} from "@sequoia-leaf/core/interiors.ts";
import { unsound } from "@sequoia-leaf/factory";
import { surface } from "@sequoia-leaf/kit/card.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { emotePicture } from "@sequoia-leaf/kit/emotes.ts";
import { GOLD } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { sparks } from "../art/fittings.ts";
import { figures, grid } from "../interiors/floor.ts";
import { visit, walker } from "../interiors/visit.ts";
import { colleagues } from "./colleagues.ts";
import { pixels, slide } from "./doors.ts";
import { centre, paint } from "./furniture.ts";
import { union } from "./layout.ts";
import { lens } from "./lens.ts";
import { marks, scene } from "./scene.ts";
import { afterEdit, stairRoute, storey } from "./storey.ts";
import { drop, type InHand } from "./targets.ts";

export interface Draft {
  readonly preview?: ReturnType<typeof scene> | undefined;
  readonly level?: number;
  draw(g: Ctx, t: number): void;
  grab?(start: Tile): boolean;
  drag?(start: Tile, p: Tile): void;
  release?(start: Tile, end: Tile): void;
  tap?(p: Tile): void;
}

interface Actions {
  arrive(at: number): void;
  tap(tile: Tile, pixel: Tile, finger: boolean): boolean;
  hover(tile: Tile | null, pixel?: Tile): void;
  remove(tile: Tile, pixel: Tile): void;
  dismiss(): boolean;
  key(e: KeyboardEvent, point: Tile | null): void;
  follow(moved: boolean): void;
  moved(): void;
  canWalk(): boolean;
}

export function walk(life: Scope, stage: HTMLElement, initial: Headquarters, act: Actions) {
  let hq = initial,
    at = 0;
  const hall = initial.building.rooms[0];
  if (!hall) throw Error("Missing hall");
  const seed = hq.id * 37;
  let floor = storey(hq.building, 0, hq.rev);
  let art = scene(floor, seed);
  const { c, g } = makeCanvas(1, 1, true);
  c.className = "hq-canvas";
  stage.replaceChildren(c);
  surface(stage, true);
  const eye = lens(life, stage, c, floor.box, hall.plot);
  const canvas = figures(g);
  const initialStep = entrance(hall);
  const person = walker(initialStep.x * TILE + 8, initialStep.y * TILE + 10);
  const peers = colleagues(canvas, {
    get y() {
      return person.drawY;
    },
    draw: () => canvas.figure(person),
  });
  const still = lessMotion();
  const feet = () => ({ x: Math.floor(person.x / TILE), y: Math.floor(person.y / TILE) });
  const location = () => floor.location(feet(), at);
  let hand: InHand | null = null,
    selected = -1,
    subject = 0;
  let mesh: HTMLCanvasElement | undefined;
  let draft: Draft | null = null;
  let ghost: { piece: Fitting; blocked: boolean } | null = null;
  let shutter: { at: number; r: Rect; seal: Seal | undefined } | null = null;
  let shine: { at: number; x: number; y: number; big: boolean; heart: boolean } | null = null;
  let route: { edge: Joint; to: number }[] = [],
    goal: Tile | null = null;

  let restore: (() => void) | null = null;
  function point(tile: Tile | null) {
    ghost = null;
    const room = hq.building.rooms[subject];
    if (!hand || !tile || !room) return;
    const target = roomAt(hq.building, floor.level, tile);
    const dest = hq.building.rooms[target];
    if (!dest) return;
    const p = local(dest.plot, tile);
    const piece = { kind: hand.kind, turned: hand.turned, on: room.items[hand.index]?.on ?? false, ...tile };
    const blocked = typeof arrange(hq.building, drop(subject, hand, p, target)) === "string";
    ghost = { piece, blocked };
  }

  function changeFloor(level: number) {
    if (level !== floor.level) {
      peers.clear();
      shutter = shine = null;
    }
    floor = storey(hq.building, level, hq.rev);
    art = scene(floor, seed);
    eye.bounds(floor.box);
  }
  function stop() {
    route = [];
    goal = null;
    person.halt();
  }
  function nextStep() {
    const first = route[0];
    const p = first ? middle(gap(first.edge)) : goal;
    if (p) camera.walk(p.x, p.y);
  }
  // Only stairs change the scene. The old floor falls away under the new
  // landing. Keep the live canvas and all its pointer targets in place.
  function climb(up: boolean) {
    if (still) return;
    const { c: from, g: picture } = makeCanvas(c.width, c.height, true);
    picture.drawImage(c, 0, 0);
    from.style.cssText = c.style.cssText;
    from.style.pointerEvents = "none";
    stage.append(from);
    const direction = up ? 1 : -1;
    const timing = { duration: 280, easing: "ease-out" };
    const away = from.animate(
      [
        { translate: "0 0", opacity: 1 },
        { translate: "0 " + direction * 56 + "px", opacity: 0 },
      ],
      timing,
    );
    const clear = () => from.remove();
    void away.finished.then(clear, clear);
    c.animate([{ translate: "0 " + direction * -36 + "px" }, { translate: "0 0" }], timing);
  }
  function step() {
    if (!act.canWalk() || person.steered) {
      route = [];
      goal = null;
    }
    const p = feet();
    const here = roomAt(hq.building, floor.level, p);
    if (here >= 0 && here !== at) {
      at = here;
      const plot = hq.building.rooms[here]?.plot;
      if (plot) eye.arrive(plot);
      act.arrive(at);
    }
    const first = route[0];
    const dest = first && hq.building.rooms[first.to];
    if (first && dest && contains(gap(first.edge), p)) {
      route.shift();
      const foot = middle(gap(first.edge));
      person.put(foot.x * TILE + 8, foot.y * TILE + 10);
      climb(dest.plot.level > floor.level);
      changeFloor(dest.plot.level);
      eye.frame(dest.plot, "room");
      at = first.to;
      act.arrive(at);
      act.moved();
      nextStep();
    }
  }

  const camera = visit(life, {
    w: LIMITS.across,
    h: LIMITS.across,
    stage,
    canvas: c,
    focus: hall.plot,
    lens: eye,
    person,
    solid: () => floor.solid,
    canWalk: () => act.canWalk(),
    key: (_, e, last) => act.key(e, last),
    hover: (tile, _, pixel) => act.hover(tile, pixel),
    dismiss: () => act.dismiss(),
    remove: (tile, pixel) => act.remove(tile, pixel),
    drag: (p) => draft?.grab?.(p) ?? false,
    dragTo: (start, p) => draft?.drag?.(start, p),
    run: (start, p) => draft?.release?.(start, p),
    tap(tile, pixel, finger) {
      if (draft) {
        draft.tap?.(tile);
        return;
      }
      if (act.tap(tile, pixel, finger)) return;
      if (floor.solid.at(tile.x * TILE + 8, tile.y * TILE + 10) === "wall") return;
      const destination = floor.cross(tile, at);
      const to = roomAt(hq.building, floor.level, destination);
      route = to >= 0 ? (stairRoute(hq.building, at, to) ?? []) : [];
      goal = destination;
      nextStep();
    },
    moved: () => act.moved(),
    draw(now, dt) {
      step();
      const t = still ? 0 : now / 1000;
      const rect = eye.viewport(dt);
      (draft?.preview ?? art).draw(
        g,
        rect,
        t,
        draft?.level !== undefined && draft.level !== floor.level ? [] : peers.step(dt, floor.solid),
      );
      if (person.bound && !person.steered) {
        const { x, y } = person.bound;
        for (const s of [-1, 1]) {
          R(g, Math.round(x) + s * 6, Math.round(y) - 2, 1, 4, GOLD[1]);
          R(g, Math.round(x) - 2, Math.round(y) + s * 4, 4, 1, GOLD[2]);
        }
      }
      const room = hq.building.rooms[subject];
      if (room && (hand || selected >= 0)) {
        const { x, y } = pixels(room.plot);
        if (mesh) g.drawImage(mesh, x, y);
        const piece = room.items[selected];
        if (piece) marks(g, { ...piece, ...absolute(room.plot, piece) });
      }
      if (ghost) {
        const { piece, blocked } = ghost;
        const { x, y } = centre(piece);
        g.globalAlpha = blocked ? 0.52 : 0.87;
        paint(g, piece, x, y, t);
        g.globalAlpha = 1;
        marks(g, piece, blocked);
      }
      if (shutter) {
        const age = Math.max(0, now - shutter.at) / 430;
        if (age >= 1) shutter = null;
        else slide(g, shutter.r, shutter.seal, age);
      }
      if (shine) {
        const age = (now - shine.at) / 800;
        if (age > 1) shine = null;
        else if (shine.heart) g.drawImage(emotePicture("heart"), shine.x - 6, shine.y - 30 - Math.round(age * 8));
        else sparks(g, shine.x, shine.y, age, shine.big);
      }
      draft?.draw(g, t);
      act.follow(eye.moved());
    },
  });
  function focus(index: number) {
    const room = hq.building.rooms[index];
    if (!room || room.plot.level !== floor.level) return;
    eye.frame(room.plot, "room");
    act.moved();
  }
  function go(to: number) {
    const target = hq.building.rooms[to];
    const steps = stairRoute(hq.building, at, to);
    if (!target || !steps) return;
    const back = floor.paths.find((e) => e.a === to && e.b === at && !e.extra);
    route = steps;
    goal = back ? middle(mouth(hq.building, back, to)) : entrance(target);
    nextStep();
    if (to === at) focus(at);
  }
  return {
    ...camera,
    reveal(index: number) {
      const room = hq.building.rooms[index];
      const parent = room && hq.building.rooms[room.parent];
      if (!room || !parent) return;
      if (floor.level !== parent.plot.level) {
        go(room.parent);
        return;
      }
      const r = gap(room);
      if (eye.sees(middle(r))) return;
      eye.frame(r, "room");
      act.moved();
    },
    location,
    point,
    box: (r: Rect) => eye.box(r),
    get fitting() {
      return eye.fitting;
    },
    stop,
    focus,
    get at() {
      return at;
    },
    get floor() {
      return floor;
    },
    toggle: () => camera.toggle({ x: person.drawX, y: person.drawY }),
    show(d: Draft | null, bounds?: Rect) {
      draft = d;
      if (bounds) {
        stop();
        restore ??= eye.save();
        eye.bounds(union(floor.box, bounds));
        eye.frame(bounds, "plan");
        act.moved();
      } else if (!d && restore) {
        eye.bounds(floor.box);
        restore();
        restore = null;
        act.moved();
      }
    },
    go,
    climb(edge: Joint) {
      if (!stairs(edge.door) || !openPath(hq.building, edge)) return;
      const to = floor.otherEnd(edge);
      const near = to === edge.a ? edge.b : edge.a;
      const before = stairRoute(hq.building, at, near);
      if (!before) return;
      route = [...before, { edge, to }];
      goal = null;
      nextStep();
    },
    here(people: readonly Colleague[], name: (id: string) => string) {
      peers.here(hq.building, floor.level, people, floor.solid, name);
    },
    update(next: Headquarters) {
      const origin = hq.building.rooms[at]?.plot;
      const previous = location();
      const dest = afterEdit(hq.building, next.building, at);
      hq = next;
      const room = next.building.rooms[dest];
      if (!room) return;
      const changed =
        floor.level !== room.plot.level || (dest !== at && (origin?.x !== room.plot.x || origin.y !== room.plot.y));
      const renumbered = at !== dest;
      at = dest;
      changeFloor(room.plot.level);
      const p = absolute(room.plot, previous);
      const shifted = origin && (origin.x !== room.plot.x || origin.y !== room.plot.y);
      if (changed || shifted || unsound(floor.solid, person.x, person.y)) {
        const free = contains(room.plot, p) && !floor.solid.at(p.x * TILE + 8, p.y * TILE + 10);
        const place = changed || !free ? entrance(room) : p;
        stop();
        person.put(place.x * TILE + 8, place.y * TILE + 10);
        if (changed || shifted) focus(at);
        act.arrive(at);
      }
      if (route.length || renumbered) stop();
      ghost = null;
    },
    tool(index: number, tool: InHand | null, choose = -1) {
      subject = index;
      hand = tool;
      selected = choose;
      const plot = hq.building.rooms[index]?.plot;
      mesh = plot && hand ? grid(plot.w, plot.h) : undefined;
      ghost = null;
    },
    celebrate(change: Change) {
      if (still) return;
      const { action } = change;
      const room = action === "build" ? hq.building.rooms.at(-1) : hq.building.rooms[change.room];
      if (!room) return;
      if (action === "discover" || (action === "door" && !change.shut)) {
        const seal = action === "door" ? undefined : room.shut ? "hidden" : "boarded";
        shutter = { at: performance.now(), r: gap(room), seal };
      }
      const big = action === "repair" || action === "build" || action === "discover";
      const item = room.items[action === "place" ? room.items.length - 1 : "index" in change ? change.index : -1];
      const p =
        action === "repair"
          ? absolute(room.plot, REPAIRS[change.fault])
          : action === "build" || action === "discover" || action === "door"
            ? middle(gap(room))
            : null;
      const pos = p
        ? { x: p.x * TILE + 8, y: p.y * TILE + 8 }
        : item && action !== "remove"
          ? centre({ ...item, ...absolute(room.plot, item) })
          : null;
      const heart = action === "use" && item?.kind === "cat" && item.on;
      if (pos) shine = { at: performance.now(), ...pos, big, heart };
    },
  };
}

export type Walk = ReturnType<typeof walk>;
