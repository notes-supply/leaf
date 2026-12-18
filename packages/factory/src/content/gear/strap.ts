import { fact, type Fit, type Protection, type Step, supply } from "./kind.ts";
import { belt } from "./slots/belt.ts";
type Change = Partial<Protection & Step>;
const units: Record<keyof Change, [string, string]> = {
  life: ["Health", ""],
  recovery: ["Recovery", "/s"],
  cost: ["Dodge cost", ""],
  distance: ["Step", " px"],
  cooldown: ["Dodge delay", " ms"],
};
export function strap(dye: string, buckle: "twin" | "dial" | "flask", change: Change) {
  const keys = Object.keys(change) as (keyof Change)[];
  const fit: Fit = {
    adjust(stats) {
      for (const k of keys) stats[k] += change[k] ?? 0;
    },
    layer(g, { y, side, back }) {
      const dark = g.ink(dye.charAt(0)),
        seam = g.ink(dye.charAt(2));
      g.rect(-2, y + 4, 4, 2, dark);
      if (!back) g.rect(-1, y + 4, 2, 1, seam);
      if (side || back || buckle !== "dial") g.rect(-3, y + 4, 2, 3, g.ink(dye.charAt(1)));
      if (buckle === "twin") g.rect(1, y + 4, 2, 3, g.ink(dye.charAt(1)));
      if (!side) g.rect(-2, y + 4, 1, 1, g.ink(dye.charAt(3)));
    },
    icon(g) {
      const dark = g.ink(dye.charAt(0)),
        strap = g.ink(dye.charAt(1)),
        edge = g.ink(dye.charAt(2)),
        light = g.ink(dye.charAt(3));
      g.oval(0, -2, 11, 6, dark);
      g.oval(0, -2, 9, 4, strap);
      g.oval(0, -1, 8, 2, g.INK);
      g.rect(-10, 0, 21, 6, dark);
      g.rect(-9, 1, 19, 3, strap);
      if (buckle === "dial") {
        g.oval(0, 2, 6, 6, dark);
        g.oval(0, 2, 5, 5, edge);
        g.oval(0, 2, 4, 4, strap);
        g.line(0, 2, 3, -1, light, 2);
        g.rect(-1, 1, 2, 2, g.CREAM);
      } else {
        for (const x of buckle === "twin" ? [-8, 2] : [-3]) {
          g.rect(x, -2, 7, 10, dark);
          g.rect(x + 1, -1, 5, 8, strap);
          g.rect(x, -1, 7, 4, edge);
          g.rect(x + 3, 1, 2, 2, light);
          if (buckle === "flask") {
            g.rect(x + 2, -5, 3, 4, dark);
            g.rect(x + 1, -5, 5, 2, light);
            g.rect(x + 1, 4, 5, 2, edge);
          }
        }
      }
    },
  };
  const image = {
    twin: [".acccca.", "abababca", "ccbabbcc", "bdbaabdb", "aaa..aaa"],
    dial: [".acccca.", "abbddbaa", "abcaacba", "aacdcbba", "...cca.."],
    flask: ["...dd...", "..abca..", "aacccaaa", "bbadabbb", "..bcb...", "..aaa..."],
  };
  const rows = image[buckle].map((s) => s.replace(/[abcd]/g, (k) => dye.charAt(k.charCodeAt(0) - 97)));
  return supply(belt.id, fit, {
    hue: dye.charAt(2),
    rows,
    facts: keys.map((k) => {
      const n = change[k] ?? 0,
        [label, unit] = units[k];
      return fact(label, (n > 0 ? "+" : "") + n + unit);
    }),
  });
}
