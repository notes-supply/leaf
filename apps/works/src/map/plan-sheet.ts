import type { Painter, Sheet } from "@sequoia-leaf/kit/painter.ts";

import type { SheetPlan } from "../plan.ts";

// At the largest plan step, 64 tiles square is 512 by 512 pixels (one MiB).
const SIDE = 64;

/** One texture and one draw per plan. Only send the parts needed by the view, and
 * keep them across pans until their tiles change or the card takes the texture back. */
export class PlanSheet {
  readonly sheet: Sheet;
  readonly #cols: number;
  readonly #sent: Uint8Array;
  #left: number;

  constructor(g: Painter, plan: SheetPlan) {
    const { width, height } = plan.c;
    this.sheet = g.sheet(width, height, () => this.empty());
    this.#cols = Math.ceil(width / (SIDE * plan.px));
    this.#left = this.#cols * Math.ceil(height / (SIDE * plan.px));
    this.#sent = new Uint8Array(this.#left);
  }

  empty(): void {
    this.#sent.fill(0);
    this.#left = this.#sent.length;
  }

  get ready(): boolean {
    return this.#left === 0;
  }

  changed(tx: number, ty: number): void {
    const i = Math.floor(ty / SIDE) * this.#cols + Math.floor(tx / SIDE);
    if (this.#sent[i]) {
      this.#sent[i] = 0;
      this.#left++;
    }
  }

  put(plan: SheetPlan, dx: number, dy: number, view?: readonly [number, number], ahead = false): void {
    if (this.ready) return;
    const { c, px } = plan;
    const { width, height } = c;
    // Keep a small, wholly visible plan to a single upload.
    const whole = !view || (dx >= 0 && dy >= 0 && dx + width <= view[0] && dy + height <= view[1]);
    if (this.#sent.length === 1 || (whole && width * height <= 512 * 512 && this.#left === this.#sent.length)) {
      this.sheet.put(c, 0, 0);
      this.#sent.fill(1);
      this.#left = 0;
      return;
    }
    // Include a pixel either side for the camera's fractional origin.
    const side = SIDE * px;
    const x0 = view ? Math.max(0, Math.floor((-dx - 1) / side)) : 0;
    const y0 = view ? Math.max(0, Math.floor((-dy - 1) / side)) : 0;
    const x1 = view ? Math.min(width, view[0] - dx + 1) : width;
    const y1 = view ? Math.min(height, view[1] - dy + 1) : height;
    for (let r = y0; r * side < y1; r++) {
      for (let col = x0; col * side < x1;) {
        const at = r * this.#cols;
        if (this.#sent[at + col]) {
          col++;
          continue;
        }
        // Join missing neighbours on a row. A spare frame prepares just one part.
        const x = col * side;
        const y = r * side;
        do {
          this.#sent[at + col++] = 1;
          this.#left--;
          if (ahead) break;
        } while (col * side < x1 && !this.#sent[at + col]);
        this.sheet.patch(c, x, y, Math.min(width, col * side) - x, Math.min(height - y, side));
        if (ahead) return;
      }
    }
  }
}

function cardFor(g: Painter, plan: SheetPlan): PlanSheet {
  if (plan.card && (plan.card.sheet.w !== plan.c.width || plan.card.sheet.h !== plan.c.height)) {
    g.drop(plan.card.sheet);
    plan.card = null;
  }
  return (plan.card ??= new PlanSheet(g, plan));
}

export function prepareSheet(g: Painter, plan: SheetPlan): void {
  cardFor(g, plan).put(plan, 0, 0, undefined, true);
}

export function onSheet(g: Painter, plan: SheetPlan, dx: number, dy: number, view?: readonly [number, number]): Sheet {
  const card = cardFor(g, plan);
  card.put(plan, dx, dy, view);
  return card.sheet;
}
