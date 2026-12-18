import { fact, type Fit, type Inks, type Protection, seconds, type Step, supply, tiles } from "./kind.ts";
import { boots } from "./slots/boots.ts";
import { coat } from "./slots/coat.ts";
const coats = {
  jacket: ["..c..c..", ".cbccbc.", "bbbdbbbb", "acbabaca", "adbdcada", "c.abaa.c", "..cccb.."],
  cloak: ["..cddc..", ".cbccbc.", ".abaabb.", ".acddca.", "abacbaba", "abcabbba", "acaaacba", ".d....d."],
  plate: ["..dccd..", ".cbaabc.", "ccbcdbcc", "abbaabba", "acccccca", "c.abba.c", "..addb.."],
};
const shoes = {
  boots: ["....ccc.", ".ccc.ab.", ".adb.abb", ".acb.abc", ".adb.aaa", ".abbb...", "..accb..", "..aaaa.."],
  skates: ["....ccc.", "ccb..ab.", "adb..abb", "acb.dada", "abbb.ccc", "aaaa....", ".d.d....", "cccc...."],
  power: ["....ccb.", "cccbadb.", "adb.acbc", "acb.aaaa", "adb..d..", "acbb....", "aaca....", ".d......"],
};

function tint(rows: string[], dye: string) {
  return rows.map((row) => row.replace(/[abcd]/g, (key) => dye.charAt(key.charCodeAt(0) - 97)));
}
function fabric(g: Inks, dye: string) {
  return [g.ink(dye[0] ?? ""), g.ink(dye[1] ?? ""), g.ink(dye[2] ?? ""), g.ink(dye[3] ?? "")] as const;
}

interface Cut {
  shape: keyof typeof coats;
  scarf?: boolean;
  quilting?: boolean;
  studs?: boolean;
  tubing?: boolean;
  tails?: boolean;
}
export function jacket(dye: string, lining: Protection, cut: Cut) {
  const fit: Fit = {
    lining,
    layer(g, { dir, y, side, back, left }) {
      const [dark, cloth, seam, stud] = fabric(g, dye);
      g.rect(-2, y, 4, 6, cloth);
      g.rect(-2, y, 4, 1, seam);
      g.rect(-2, y + 5, 4, 1, dark);
      if (!side) {
        g.rect(-4, y, 2, 2, cloth);
        g.rect(2, y, 2, 2, cloth);
        g.rect(-4, y, 2, 1, seam);
        g.rect(2, y, 2, 1, seam);
      }
      if (back) {
        g.rect(-2, y + 2, 4, 1, seam);
        g.rect(-1, y + 1, 2, 3, stud);
        g.rect(-2, y + 6, 4, 1, seam);
      } else {
        const at = dir === 1 ? -2 : dir === 2 ? 1 : 0;
        g.rect(at, y + 1, 1, 4, dark);
        g.rect(at, y + 1, 1, 1, stud);
        g.rect(at, y + 3, 1, 1, stud);
      }
      if (cut.studs) {
        for (const x of [-4, 2]) g.rect(x, y + 1, 2, 1, stud);
        for (let i = 0; i < 2; i++) g.rect(-2, y + 2 + i * 2, 4, 1, seam);
      }
      if (cut.tubing) {
        g.rect(-3, y + 1, 1, 4, stud);
        g.rect(2, y + 1, 1, 4, stud);
        g.rect(-1, y + 2, 2, 1, stud);
      }
      if (cut.shape === "cloak" && side) {
        const dist = dir === 1 ? 2 : -5;
        g.rect(dist, y + (left ? 0 : 1), 3, 1, stud);
        g.rect(dist + (dir === 1 ? 2 : -1), y + (left ? -1 : 2), 2, 1, seam);
      }
    },
    icon(g) {
      const [dark, cloth, seam, stud] = fabric(g, dye);
      const wide = cut.shape === "plate";
      const { BARK, GOLD } = g;
      g.rect(-6, -7, 12, 4, cloth);
      g.rect(-5, -5, 10, 13, cloth);
      g.rect(-5, 6, 10, 2, dark);
      for (const s of [-1, 1]) {
        g.save();
        g.scale(s, 1);
        g.rect(5, -5, 4, 8, dark);
        g.rect(6, -5, 3, 7, cloth);
        g.rect(6, 2, 3, 2, seam);
        g.rect(6, 3, 2, 1, stud);
        g.rect(3, -7, wide ? 7 : 5, 3, seam);
        g.rect(4, -7, 3, 1, stud);
        g.rect(4, -4, 1, 10, dark);
        if (wide) {
          g.rect(5, -4, 4, 1, dark);
          g.rect(6, -3, 4, 1, seam);
        }
        if (cut.tails) {
          g.rect(2, 4, 1, 3, stud);
          g.rect(5, 4, 3, 5, cloth);
          g.rect(5, 8, 3, 1, stud);
        }
        if (cut.tubing) {
          g.rect(3, -4, 1, 7, stud);
          g.rect(6, -3, 3, 1, stud);
        }
        if (cut.quilting) for (let i = 0; i < 3; i++) g.rect(1, -4 + i * 2, 3, 1, seam);
        g.rect(0, -6, 3, 2, dark);
        g.line(1, -4, 3, -7, seam);
        g.restore();
      }
      g.rect(-3, -8, 6, 2, dark);
      g.rect(-1, -5, 2, 12, dark);
      if (cut.scarf) {
        g.rect(-4, -7, 8, 2, stud);
        g.rect(-4, -6, 2, 6, stud);
      }
      g.rect(-5, 2, 10, 2, BARK[1]);
      g.rect(-1, 2, 3, 2, GOLD[0]);
      g.rect(0, -3, 1, 1, stud);
      g.rect(0, 0, 1, 1, stud);
      g.rect(-4, 6, 3, 1, seam);
    },
  };
  return supply(coat.id, fit, {
    rows: tint(coats[cut.shape], dye),
    hue: dye.charAt(2),
    facts: [fact("Health", lining.life), fact("Recovery", lining.recovery + "/s")],
  });
}

interface Sole {
  shape: keyof typeof shoes;
  exhaust?: boolean;
  blade?: boolean;
  bindings?: boolean;
  feather?: boolean;
  rowel?: boolean;
}
export function footwear(dye: string, step: Step, sole: Sole) {
  const fit: Fit = {
    step,
    layer(g, { dir, sitting, air, side, left, right }) {
      if (sitting) return;
      const [dark, cloth, seam, stud] = fabric(g, dye);
      const split = side && !air && !!(left || right);
      for (const [x, up] of [
        [-2 - (split ? 1 : 0), dir === 2 ? right : left],
        [split ? 1 : 0, dir === 2 ? left : right],
      ] as const) {
        g.rect(x, -3 - up, 2, 1, seam);
        g.rect(x, -2 - up, 2, 2, cloth);
        g.rect(x, -1 - up, 2, 1, dark);
        g.rect(x, -2 - up, 1, 1, stud);
      }
    },
    icon(g) {
      const [dark, cloth, seam, stud] = fabric(g, dye);
      for (let i = 0; i < 2; i++) {
        const x = i ? -8 : -1,
          y = i ? -3 : -7;
        g.rect(x - 1, y, 8, 3, dark);
        g.rect(x, y, 6, 2, seam);
        g.rect(x, y + 3, 6, 8, cloth);
        g.rect(x, y + 3, 2, 8, dark);
        g.rect(x, y + 9, 10, 4, cloth);
        g.rect(x, y + 12, 10, 2, dark);
        g.rect(x + 6, y + 9, 3, 1, seam);
        g.rect(x + 4, y + 4, 2, 1, stud);
        g.rect(x + 3, y + 6, 3, 1, stud);
        if (sole.exhaust) {
          g.rect(x - 2, y + 5, 3, 5, dark);
          g.rect(x - 2, y + 6, 3, 2, stud);
          g.rect(x - 2, y + 10, 2, 2, stud);
        }
        if (sole.blade) g.rect(x + 1, y + 14, 9, 1, stud);
        if (sole.bindings) for (let j = 0; j < 3; j++) g.rect(x, y + 3 + 2 * j, 5, 1, stud);
        if (sole.feather) g.line(x + 1, y + 5, x - 2, y - 2, stud, 2);
        if (sole.rowel) {
          g.rect(x - 2, y + 9, 4, 1, stud);
          g.rect(x - 1, y + 8, 1, 3, stud);
        }
      }
    },
  };
  return supply(boots.id, fit, {
    rows: tint(shoes[sole.shape], dye),
    hue: dye.charAt(2),
    facts: [fact("Dodge", tiles(step.distance)), fact("Delay", seconds(step.cooldown)), fact("Stamina", step.cost)],
  });
}
