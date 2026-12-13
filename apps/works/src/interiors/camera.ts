/** Rooms open on the activity under the windows. The full floor is always
 * one press away. All positions are in the same pixels as the player's feet. */
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { clamp, type Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { FOOT, SIDE, TOP } from "./floor.ts";

const roundDown = (n: number) => Math.floor(n * 4) / 4;

/** Leave space for the signs beyond the outer hatches. A larger line can extend
 * past a phone's edges, where Fit still shows the whole floor at once. */
export function openingZoom(w: number, h: number, line: { w: number; h: number }) {
  const across = Math.max(10, line.w + 5) * TILE;
  const visible = Math.max(12, line.h + 4) * TILE;
  return clamp(roundDown(Math.min(h / (visible + 85), w / across)), 1.5, 5);
}

export function camera(life: Scope, stage: HTMLElement, canvas: HTMLCanvasElement, line: { w: number; h: number }) {
  const width = canvas.width - SIDE * 2;
  const height = canvas.height - TOP - FOOT;
  let sw = 0,
    sh = 0;
  let zoom = 1,
    all = false;
  let x = width / 2,
    y = 0;

  function position(): void {
    const half = sw / zoom / 2,
      high = sh / zoom / 2;
    x = half * 2 > width + 48 ? width / 2 : clamp(x, half - 24, width + 24 - half);
    y = high * 2 > canvas.height ? (height + FOOT - TOP) / 2 : clamp(y, high - TOP, height + FOOT - high);
    canvas.style.width = canvas.width * zoom + "px";
    canvas.style.height = canvas.height * zoom + "px";
    canvas.style.left = Math.round(sw / 2 - (x + SIDE) * zoom) + "px";
    canvas.style.top = Math.round(sh / 2 - (y + TOP) * zoom) + "px";
  }
  const whole = () => Math.min(sw / (width + 24), sh / (height + TOP + 28));
  function fit(everything: boolean): void {
    all = everything;
    zoom = all ? whole() : openingZoom(sw, sh, line);
    x = width / 2;
    y = all ? (height + 28 - TOP) / 2 : sh / zoom / 2 - 85;
    position();
  }
  function resize(): void {
    const fitAgain = all || sw !== stage.clientWidth;
    sw = stage.clientWidth;
    sh = stage.clientHeight;
    if (fitAgain) fit(all);
    else position();
  }
  life.observe(stage, "size", resize);
  resize();

  function point(e: Pick<MouseEvent, "clientX" | "clientY">): Pt {
    const bounds = canvas.getBoundingClientRect();
    return { x: (e.clientX - bounds.left) / zoom - SIDE, y: (e.clientY - bounds.top) / zoom - TOP };
  }
  return {
    point,
    tile(e: MouseEvent): Pt {
      const p = point(e);
      return { x: Math.floor(p.x / TILE), y: Math.floor(p.y / TILE) };
    },
    toggle(near?: Pt) {
      if (all && near) {
        // A close-up of a person must always be closer than the room overview.
        all = false;
        zoom = Math.max(whole() * 1.5, 2);
        x = near.x;
        y = near.y;
        position();
      } else fit(!all);
      return all;
    },
    zoomBy(n: number, anchor?: Pt) {
      const next = clamp(zoom + n * (zoom < 2 ? 0.5 : 1), Math.min(1, whole()), 6);
      if (anchor) {
        x += (anchor.x - x) * (1 - zoom / next);
        y += (anchor.y - y) * (1 - zoom / next);
      }
      zoom = next;
      all = false;
      position();
    },
    pan(dx: number, dy: number) {
      x -= dx / zoom;
      y -= dy / zoom;
      all = false;
      position();
    },
    follow(u: number, v: number) {
      const mx = sw / (4 * zoom),
        my = sh / (3 * zoom);
      const cx = clamp(x, u - mx, u + mx),
        cy = clamp(y, v - my, v + my);
      if (cx === x && cy === y) return;
      x = cx;
      y = cy;
      position();
    },
  };
}
