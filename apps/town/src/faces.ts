import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { lookFor, paintSkin, skinOf } from "@sequoia-leaf/kit/skin.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

type Sheet = HTMLImageElement | HTMLCanvasElement;

const state: {
  scratch: ReturnType<typeof makeCanvas> | null;
  faces: Map<string, { face: HTMLCanvasElement }>;
  came: number;
  deferred: (() => void)[];
  life: Scope | null;
} = {
  scratch: null,
  faces: new Map(),
  came: 0,
  deferred: [],
  life: null,
};

const doorOpen = (): boolean =>
  typeof document !== "undefined" && (document.body?.classList?.contains("inside") ?? false);

export function whenOutsideDoor(fn: () => void): void {
  if (!doorOpen()) {
    fn();
    return;
  }
  state.deferred.push(fn);
}

/** Loads a skin and hands it to `use` once the page is outside any game's door; one `use` cannot read is let go. */
export function loadSkin(src: string, use: (img: HTMLImageElement) => void): void {
  const img = new Image();
  state.life ??= scope();
  state.life.on(img, "load", () => {
    whenOutsideDoor(() => {
      try {
        use(img);
      } catch {}
    });
  });
  img.src = src;
}

export function flushOutsideDoor(): void {
  if (state.deferred.length === 0) return;
  const jobs = state.deferred.splice(0);
  for (const fn of jobs) fn();
}

export function cutFace(sheet: Sheet): HTMLCanvasElement {
  state.scratch ??= makeCanvas(64, 16);
  const { c: strip, g: sg } = state.scratch;
  sg.clearRect(0, 0, 64, 16);
  sg.drawImage(sheet, 0, 0);
  const hat = sg.getImageData(32, 0, 32, 16).data;
  let hasHat = false;
  for (let i = 3; i < hat.length; i += 4) {
    if ((hat[i] ?? 0) < 255) {
      hasHat = true;
      break;
    }
  }
  const { c, g } = makeCanvas(8, 8);
  g.drawImage(strip, 8, 8, 8, 8, 0, 0, 8, 8);
  if (hasHat) g.drawImage(strip, 40, 8, 8, 8, 0, 0, 8, 8);
  const img = g.getImageData(0, 0, 8, 8);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] ?? 0;
    if (a / 255 < 0.5) {
      d[i] = 0;
      d[i + 1] = 0;
      d[i + 2] = 0;
      d[i + 3] = 0;
    } else {
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

export function faceFor(id: string, name: string, fetch: boolean): HTMLCanvasElement {
  const had = state.faces.get(id);
  if (had) return had.face;
  const got = { face: cutFace(paintSkin(lookFor(name))) };
  state.faces.set(id, got);
  if (fetch && typeof Image !== "undefined")
    loadSkin(skinOf(id), (img) => {
      got.face = cutFace(img);
      state.came++;
    });
  return got.face;
}

export const facesCame = (): number => state.came;
