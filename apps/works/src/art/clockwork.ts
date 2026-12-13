/** The great drive wheel and the pinions beside it. They repeat after one spoke.
 * Draw the short cycle once, at art resolution. No scaled or rotated edges. */
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

const bronze = ["#4c2332", "#864132", "#bf673d", "#eea349", "#ffda77"] as const;
const iron = ["#221f34", "#344059", "#486177", "#689596", "#a9cebc"] as const;
const leaf = [
  ".......aa.",
  ".....aaya.",
  "...aaaywa.",
  "..aaaywya.",
  ".aaywyaa..",
  ".aywyaa...",
  ".awyaa....",
  "..a.......",
  ".w........",
];

function pinion(r: number, teeth: number, spokes: number, phase: number, metal: typeof bronze | typeof iron) {
  const size = r + 2;
  const { c, g } = makeCanvas(2 * size, 2 * size + 2);
  const [base, dark, mid, light, glint] = metal;
  const rim = r > 20 ? 4 : 2;
  const hub = Math.floor(r * 0.32);
  for (let y = -r; y < r; y++) {
    for (let x = -r; x < r; x++) {
      const d = Math.hypot(x + 0.5, y + 0.5);
      if (d > r) continue;
      const a = Math.atan2(y + 0.5, x + 0.5) + phase * Math.PI * 2;
      const edge = Math.cos(a * teeth) > 0.15 ? r : r - rim + 1;
      const beam = Math.abs(Math.sin(a * spokes * 0.5) * d * (2 / spokes));
      const outer = r - 2 * rim + 1;
      if (d > edge || (d < outer && d > hub && beam > rim * 0.55)) continue;
      const lit = y - x * 0.25 < 0;
      const raised = edge - d < 1 || (d < outer && d > hub && beam > rim * 0.25);
      const colour = d - outer >= 0 && d - outer < 1 ? base : raised ? (lit ? glint : dark) : lit ? light : mid;
      R(g, x + size, y + size + 1, 1, 2, base);
      R(g, x + size, y + size, 1, 1, colour);
    }
  }
  ell(g, size, size, hub, hub, base);
  ell(g, size, size - 1, hub - 1, hub - 1, light);
  ell(g, size, size - 1, hub - 2, hub - 2, r > 20 ? "#194849" : mid);
  if (r > 20) g.drawImage(bitmap(leaf, { a: GOLD[0], y: GOLD[2], w: CREAM }), size - 5, size - 5);
  else R(g, size - 1, size - 2, 2, 2, glint);
  return c;
}

const frames = 24;
const wheel = (r: number, teeth: number, spokes: number, reverse: boolean) =>
  Array.from({ length: frames }, (_, j) =>
    pinion(
      r,
      teeth,
      spokes,
      (reverse ? -j / frames + (0.5 * spokes) / teeth : j / frames) / spokes,
      reverse ? iron : bronze,
    ),
  );

export function clockwork() {
  const main = wheel(26, 24, 8, false);
  const small = wheel(13, 12, 4, true);
  return (g: Ctx, cx: number, t: number) => {
    const index = Math.floor(t * 12) % frames;
    const drive = main[index],
      side = small[index];
    if (!drive || !side) return;
    for (const x of [cx - 30, cx + 30]) g.drawImage(side, x - 15, -33);
    g.drawImage(drive, cx - 28, -68);
  };
}

/** A lamp hung from the rafters on a chain. */
export function pendant(g: Ctx, x: number, y: number): void {
  R(g, x - 1, -82, 2, y + 82, INK);
  for (let z = y - 5; z > -80; z -= 4) R(g, x, z, 1, 2, "#c88149");
  R(g, x - 3, y - 8, 6, 14, INK);
  R(g, x - 5, y - 5, 10, 10, INK);
  R(g, x - 4, y - 4, 8, 8, GOLD[0]);
  R(g, x - 3, y - 3, 6, 6, "#fff293");
  R(g, x - 2, y - 3, 4, 5, "#ffffd5");
  R(g, x - 7, y - 5, 14, 2, INK);
  R(g, x - 6, y - 6, 12, 2, "#2a545a");
  R(g, x - 4, y - 7, 8, 2, "#42817c");
  R(g, x - 2, y - 8, 4, 2, GOLD[0]);
  R(g, x - 5, y - 5, 10, 1, GOLD[1]);
  R(g, x - 3, y + 4, 6, 1, GOLD[2]);
  glow(g, x, y, 32, "#ffb43183");
}

export function glow(g: Ctx, x: number, y: number, r: number, colour: string): void {
  const light = g.createRadialGradient(x, y, 1, x, y, r);
  light.addColorStop(0, colour);
  light.addColorStop(1, "#ff973100");
  g.fillStyle = light;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}
