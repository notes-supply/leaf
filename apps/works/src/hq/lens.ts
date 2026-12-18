/** The lens looks out over one continuous storey. Keep only the pixels in
 * the window in the animated canvas, even when a plan takes up a whole block. */
import type { Rect } from "@sequoia-leaf/core/interiors.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { clamp, type Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";

const fit = (n: number, u: number, v: number) => (u >= v ? (u + v) / 2 : clamp(n, u, v));

/** The part of the screen the controls leave clear, from the stage's corner. On a phone the room's card
 * spans the top, a column of buttons stands at one side and the tool shelf sits well below the stage, so
 * the floor is framed between them; on a wide screen they keep to the edges and the stage is left as it is. */
function clearOf(stage: HTMLElement) {
  const s = stage.getBoundingClientRect();
  let top = s.top,
    bottom = s.bottom,
    leftEdge = s.left,
    rightEdge = s.right;
  const seen = (id: string) => {
    const r = document.getElementById(id)?.getBoundingClientRect();
    return r && r.width && r.height ? r : null;
  };
  const card = seen("visit");
  if (card && card.width > s.width / 2 && card.bottom > top && card.top < s.top + s.height / 2) top = card.bottom + 4;
  const shelf = seen("tools");
  if (shelf && shelf.top > top + s.height / 2) bottom = shelf.top - 4;
  for (const id of ["books", "corner"]) {
    const r = seen(id);
    if (!r || r.height < r.width) continue;
    const covered = Math.min(r.bottom, bottom) - Math.max(r.top, top);
    if (covered < (bottom - top) / 4 || r.width > s.width / 3) continue;
    if (r.left + r.width / 2 > s.left + s.width / 2) rightEdge = Math.min(rightEdge, r.left - 4);
    else leftEdge = Math.max(leftEdge, r.right + 4);
  }
  return { x: leftEdge - s.left, y: top - s.top, w: rightEdge - leftEdge, h: bottom - top };
}

export function lens(life: Scope, stage: HTMLElement, c: HTMLCanvasElement, box: Rect, home: Rect) {
  let changed = true;
  let world = box,
    focus = home;
  let sw = 0,
    sh = 0,
    vx = 0,
    vy = 0,
    zoom = 1,
    mode: "room" | "floor" | "free" | "plan" = "room";
  let left = 0,
    top = 0,
    x = 0,
    y = 0,
    aimX = 0,
    aimY = 0;
  const still = lessMotion();
  function whole(r: Rect) {
    return Math.min(sw / ((r.w + 3) * TILE), sh / ((r.h + 8) * TILE));
  }
  function position() {
    changed = true;
    const width = Math.min(Math.ceil(sw / zoom) + 2, (world.w + 14) * TILE),
      height = Math.min(Math.ceil(sh / zoom) + 2, (world.h + 15) * TILE);
    const a = world.x * TILE,
      b = world.y * TILE;
    const w = world.w * TILE,
      h = world.h * TILE;
    x = fit(x, a + width / 2 - 7 * TILE, a + w - width / 2 + 7 * TILE);
    y = fit(y, b + height / 2 - 10 * TILE, b + h - height / 2 + 5 * TILE);
    const u = Math.round(x - width / 2),
      v = Math.round(y - height / 2);
    if (c.width !== width || c.height !== height) {
      c.width = width;
      c.height = height;
    }
    const wpx = width * zoom,
      hpx = height * zoom;
    // The canvas can be smaller than its viewport. Keep it centred even
    // when a resize leaves the count of visible world pixels unchanged.
    if (c.style.width !== wpx + "px") c.style.width = wpx + "px";
    if (c.style.height !== hpx + "px") c.style.height = hpx + "px";
    const l = vx + Math.floor((sw - wpx) / 2) + "px",
      t = vy + Math.floor((sh - hpx) / 2) + "px";
    if (c.style.left !== l) c.style.left = l;
    if (c.style.top !== t) c.style.top = t;
    if (left !== u || !c.dataset.left) c.dataset.left = String(u);
    if (top !== v || !c.dataset.top) c.dataset.top = String(v);
    left = u;
    top = v;
  }
  function setZoom(z: number) {
    zoom = z;
    c.width = 1;
  }
  function frame(r: Rect, view: "room" | "floor" | "plan") {
    mode = view;
    focus = r;
    // Leave enough of the neighbouring wings visible to read the openings.
    const near = Math.min(4, sw / (Math.max(22, r.w + 9) * TILE), sh / (Math.max(18, r.h + 8) * TILE));
    // Whole screen pixels to an art pixel, as in the yard. Only a floor too big for the screen goes below one.
    const all = whole(r);
    setZoom(view !== "room" ? (all >= 1 ? Math.floor(all) : all) : Math.max(1, Math.floor(near)));
    aimX = x = (r.x + r.w / 2) * TILE;
    aimY = y = (r.y + r.h / 2 - 1.9) * TILE;
    position();
  }
  function resize() {
    if (!stage.clientWidth || !stage.clientHeight) return;
    const clear = clearOf(stage);
    const resized = sw !== clear.w || sh !== clear.h || vx !== clear.x || vy !== clear.y;
    sw = clear.w;
    sh = clear.h;
    vx = clear.x;
    vy = clear.y;
    if (!sw || !sh) return;
    if (mode === "floor" || mode === "plan" || (resized && mode === "room")) frame(focus, mode);
    else position();
  }
  resize();
  life.observe(stage, "size", resize);
  function point(e: Pick<MouseEvent, "clientX" | "clientY">) {
    const r = c.getBoundingClientRect();
    return {
      x: left + ((e.clientX - r.left) * c.width) / r.width,
      y: top + ((e.clientY - r.top) * c.height) / r.height,
    };
  }
  return {
    point,
    moved() {
      const was = changed;
      changed = false;
      return was;
    },
    box(r: Rect) {
      const area = c.getBoundingClientRect();
      const sx = area.width / c.width,
        sy = area.height / c.height;
      return {
        x: area.left + (r.x * TILE - left) * sx,
        y: area.top + (r.y * TILE - top) * sy,
        w: r.w * TILE * sx,
        h: r.h * TILE * sy,
      };
    },
    save() {
      const saved = { mode, focus, zoom, aimX, aimY, x, y, sw, sh };
      return () => {
        mode = saved.mode;
        if (mode === "floor") return frame(world, mode);
        focus = saved.focus;
        if ((sw !== saved.sw || sh !== saved.sh) && mode !== "free") return frame(focus, mode);
        setZoom(saved.zoom);
        x = saved.x;
        y = saved.y;
        aimX = saved.aimX;
        aimY = saved.aimY;
        position();
      };
    },
    get fitting() {
      return mode === "floor";
    },
    tile(e: MouseEvent) {
      const p = point(e);
      return { x: Math.floor(p.x / TILE), y: Math.floor(p.y / TILE) };
    },
    bounds(r: Rect) {
      if (world.x === r.x && world.y === r.y && world.w === r.w && world.h === r.h) return;
      world = r;
      if (mode === "floor") frame(r, "floor");
      else position();
    },
    frame,
    arrive(r: Rect) {
      if (mode !== "room") return;
      focus = r;
      aimX = (r.x + r.w / 2) * TILE;
      aimY = (r.y + r.h / 2 - 1.9) * TILE;
    },
    sees(p: Pt) {
      const u = (p.x + 0.5) * TILE - left,
        v = (p.y + 0.5) * TILE - top;
      return u >= 0 && u < c.width && v >= 0 && v < c.height;
    },
    viewport(dt: number): Rect {
      const k = still ? 1 : 1 - Math.exp(-dt / 92);
      if (x !== aimX || y !== aimY) {
        const previousX = x,
          previousY = y;
        x = Math.abs(aimX - x) < 0.4 ? aimX : x + (aimX - x) * k;
        y = Math.abs(aimY - y) < 0.4 ? aimY : y + (aimY - y) * k;
        position();
        if (x === previousX) aimX = x;
        if (y === previousY) aimY = y;
      }
      return { x: left, y: top, w: c.width, h: c.height };
    },
    toggle(near?: Pt) {
      if (mode !== "floor") {
        frame(world, "floor");
        return true;
      } else {
        mode = "free";
        setZoom(Math.min(6, Math.max(2, Math.ceil(Math.max(whole(world) * 1.5, Math.min(sw / 240, sh / 176))))));
        aimX = x = near?.x ?? x;
        aimY = y = near?.y ?? y;
        position();
      }
      return false;
    },
    zoomBy(n: number, anchor?: Pt) {
      const low = Math.min(1, whole(world));
      const step = n > 0 ? Math.floor(zoom) + n : Math.ceil(zoom) + n;
      const z = clamp(step >= 1 ? step : low, low, 6);
      if (anchor) {
        x += (anchor.x - x) * (1 - zoom / z);
        y += (anchor.y - y) * (1 - zoom / z);
      }
      mode = "free";
      aimX = x;
      aimY = y;
      setZoom(z);
      position();
    },
    pan(dx: number, dy: number) {
      mode = "free";
      x -= dx / zoom;
      y -= dy / zoom;
      position();
      aimX = x;
      aimY = y;
    },
    follow(u: number, v: number) {
      if (mode === "floor" || mode === "plan") return;
      if (mode === "room") {
        const a = (focus.x + focus.w / 2) * TILE,
          b = (focus.y + focus.h / 2 - 1.9) * TILE;
        const marginX = sw / zoom / 2 - 32,
          marginY = sh / zoom / 2 - 40;
        aimX = clamp(a, u - marginX, u + marginX);
        aimY = clamp(b, v - marginY, v + marginY);
        return;
      }
      const mx = sw / (zoom * 6),
        my = sh / (zoom * 5);
      aimX = clamp(aimX, u - mx, u + mx);
      aimY = clamp(aimY, v - my, v + my);
    },
  };
}
