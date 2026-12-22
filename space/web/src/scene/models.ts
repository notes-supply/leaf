import type { Kind } from "../rules";
import { type Clay, FX } from "./clay";

export const C = {
  iron: "#4c5457",
  dark: "#2b3235",
  steel: "#8d979a",
  pale: "#cfd2c8",
  brass: "#c99a3c",
  cream: "#e6dfc6",
  red: "#c2432a",
  mustard: "#dfa32c",
  green: "#3f6b52",
  sea: "#3f7f88",
  blue: "#2f5f8f",
  sand: "#c8a878",
  leaf: "#5d9a45",
  leafy: "#7db555",
  cloth: "#b8553c",
  sheet: "#e8e4d6",
  wood: "#8a5a38",
  rubber: "#23282b",
  hot: "#ffb35a",
  cool: "#8fd0d6",
};

export type Side = "left" | "right" | "up" | "down";

export function model(k: Clay, kind: Kind, side: Side, floor: number) {
  const f = floor;
  switch (kind) {
    case "reactor": {
      k.tube([1, f, -0.55], [1, f + 0.14, -0.55], 0.82, 0.82, C.dark, 20);
      k.tube([1, f + 0.14, -0.55], [1, 1.5, -0.55], 0.72, 0.72, C.green, 20);
      k.tube([1, 1.5, -0.55], [1, 1.78, -0.55], 0.72, 0.4, C.green, 20);
      for (const y of [0.42, 1.38]) k.tube([1, y, -0.55], [1, y + 0.1, -0.55], 0.75, 0.75, C.cream, 20);
      k.tube([1, 0.95, 0.1], [1, 0.95, 0.24], 0.4, 0.36, C.brass, 18);
      k.with({ fx: FX.core }, () => k.tube([1, 0.95, 0.2], [1, 0.95, 0.26], 0.27, 0.27, C.hot, 16));
      k.box(1, 0.95, 0.27, 0.56, 0.05, 0.03, C.brass, 0);
      k.box(1, 0.95, 0.27, 0.05, 0.56, 0.03, C.brass, 0);
      for (const s of [-1, 1]) {
        k.tube([1 + s * 0.84, f, -0.45], [1 + s * 0.84, 1.25, -0.45], 0.08, 0.08, C.steel, 8);
        k.tube([1 + s * 0.84, 1.25, -0.45], [1 + s * 0.5, 1.62, -0.45], 0.08, 0.08, C.steel, 8);
        k.box(1 + s * 0.84, 0.55, -0.36, 0.2, 0.16, 0.16, C.red);
      }
      break;
    }
    case "battery": {
      k.box(0.5, f + 0.33, -0.55, 0.84, 0.66, 0.6, C.dark, 0.04);
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          k.with({ fx: FX.level, value: (j * 4 + i) / 16 + 0.02 }, () =>
            k.box(0.22 + i * 0.187, f + 0.12 + j * 0.14, -0.24, 0.13, 0.1, 0.03, C.mustard, 0),
          );
        }
      for (const x of [0.28, 0.72]) k.tube([x, f + 0.66, -0.5], [x, f + 0.78, -0.5], 0.07, 0.05, C.brass, 8);
      break;
    }
    case "engine": {
      k.tube([1, 1.86, -0.5], [1, 1.62, -0.5], 0.3, 0.42, C.steel, 18);
      k.tube([1, 1.62, -0.5], [1, 0.9, -0.5], 0.58, 0.58, C.pale, 20);
      k.tube([1, 0.9, -0.5], [1, 0.62, -0.5], 0.58, 0.34, C.steel, 20);
      for (const y of [1.0, 1.27, 1.52]) k.tube([1, y, -0.5], [1, y + 0.07, -0.5], 0.62, 0.62, C.red, 20);
      k.tube([1, 0.62, -0.5], [1, -0.1, -0.5], 0.34, 0.55, C.iron, 20, false);
      k.tube([1, -0.1, -0.5], [1, -0.62, -0.5], 0.55, 0.78, C.iron, 20, false);
      k.tube([1, -0.56, -0.5], [1, -0.64, -0.5], 0.8, 0.82, C.brass, 20, false);
      for (const s of [-1, 1]) {
        k.tube([1 + s * 0.78, 1.8, -0.55], [1 + s * 0.78, 0.4, -0.55], 0.07, 0.07, C.brass, 8);
        k.tube([1 + s * 0.78, 0.4, -0.55], [1 + s * 0.4, 0.2, -0.55], 0.07, 0.07, C.brass, 8);
      }
      k.with({ fx: FX.flame, value: -0.5 }, () => {
        k.tube([1, -0.5, -0.5], [1, -2.3, -0.5], 0.62, 0, "#e4572a", 14, false);
        k.tube([1, -0.45, -0.3], [1, -1.7, -0.4], 0.42, 0, "#ffb545", 12, false);
        k.tube([1, -0.4, -0.1], [1, -1.15, -0.3], 0.24, 0, "#fff0c0", 10, false);
      });
      break;
    }
    case "helm": {
      k.box(0.5, f + 0.2, -0.6, 0.3, 0.4, 0.3, C.wood, 0.03);
      k.box(0.5, f + 0.03, -0.5, 0.62, 0.06, 0.5, C.dark);
      k.ring(0.5, 0.52, -0.4, 0.27, 0.035, C.wood, 16);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        k.tube([0.5, 0.52, -0.4], [0.5 + Math.cos(a) * 0.38, 0.52 + Math.sin(a) * 0.38, -0.4], 0.028, 0.022, C.wood, 6);
      }
      k.tube([0.5, 0.52, -0.5], [0.5, 0.52, -0.33], 0.07, 0.07, C.brass, 10);
      k.with({ fx: FX.glow }, () => k.box(0.2, 0.82, -0.85, 0.22, 0.16, 0.05, C.cool));
      k.with({ fx: FX.glow }, () => k.box(0.72, 0.84, -0.85, 0.34, 0.12, 0.05, C.leafy));
      break;
    }
    case "cannon": {
      k.box(0.7, f + 0.12, -0.5, 1.0, 0.24, 0.5, C.dark, 0.03);
      k.tube([0.45, f + 0.12, -0.22], [0.45, f + 0.12, -0.14], 0.15, 0.15, C.iron, 12);
      k.tube([1.0, f + 0.12, -0.22], [1.0, f + 0.12, -0.14], 0.15, 0.15, C.iron, 12);
      k.with({ fx: FX.recoil, value: 0.42 }, () => {
        k.box(0.42, 0.5, -0.5, 0.56, 0.46, 0.48, C.sea, 0.05);
        k.tube([0.66, 0.5, -0.5], [1.7, 0.5, -0.5], 0.21, 0.18, C.sea, 16);
        k.tube([1.7, 0.5, -0.5], [2.6, 0.5, -0.5], 0.165, 0.15, C.iron, 16);
        k.tube([2.6, 0.5, -0.5], [2.86, 0.5, -0.5], 0.22, 0.22, C.iron, 16);
        k.tube([1.0, 0.5, -0.5], [1.12, 0.5, -0.5], 0.235, 0.235, C.cream, 16);
        k.box(0.16, 0.52, -0.42, 0.14, 0.18, 0.18, C.brass);
      });
      break;
    }
    case "long_gun": {
      for (const x of [0.6, 2.0, 3.3]) k.box(x, f + 0.13, -0.5, 0.22, 0.28, 0.44, C.dark, 0.03);
      k.with({ fx: FX.recoil, value: 0.7 }, () => {
        k.box(0.42, 0.5, -0.5, 0.6, 0.5, 0.5, C.blue, 0.06);
        k.tube([0.7, 0.5, -0.5], [5.3, 0.5, -0.5], 0.09, 0.075, C.steel, 12);
        for (const z of [-0.66, -0.34]) k.box(2.35, 0.5, z, 3.3, 0.12, 0.05, C.blue, 0.01);
        k.tube([5.2, 0.5, -0.5], [5.36, 0.5, -0.5], 0.12, 0.12, C.iron, 12);
      });
      for (let i = 0; i < 8; i++) {
        const x = 0.92 + i * 0.4;
        k.with({ fx: FX.recoil, value: 0.7 }, () => k.tube([x, 0.5, -0.5], [x + 0.17, 0.5, -0.5], 0.2, 0.2, C.brass, 14));
        k.with({ fx: FX.level, value: (i + 0.5) / 8 }, () => k.box(x + 0.085, 0.76, -0.4, 0.17, 0.08, 0.1, "#ffd873", 0.01));
      }
      break;
    }
    case "burner": {
      k.box(0.8, f + 0.08, -0.5, 0.8, 0.16, 0.5, C.dark, 0.03);
      k.tube([0.8, f + 0.1, -0.5], [0.8, 0.5, -0.5], 0.12, 0.12, C.iron, 10);
      k.tube([0.2, 0.52, -0.5], [1.5, 0.52, -0.5], 0.3, 0.32, C.red, 18);
      for (let i = 0; i < 5; i++) k.with({ fx: FX.fins }, () => k.tube([0.3 + i * 0.2, 0.52, -0.5], [0.37 + i * 0.2, 0.52, -0.5], 0.39, 0.39, C.cream, 18));
      k.tube([1.5, 0.52, -0.5], [2.35, 0.52, -0.5], 0.32, 0.46, C.iron, 18, false);
      k.tube([2.3, 0.52, -0.5], [2.4, 0.52, -0.5], 0.49, 0.49, C.brass, 18, false);
      k.with({ fx: FX.core }, () => k.tube([2.2, 0.52, -0.5], [2.34, 0.52, -0.5], 0.44, 0.3, "#ff8a3a", 18));
      break;
    }
    case "rack": {
      k.box(0.5, f + 0.12, -0.55, 0.86, 0.24, 0.6, C.dark, 0.03);
      for (const x of [0.29, 0.71]) {
        k.with({ fx: FX.count, value: 0.0 }, () => k.tube([x, 0.3, -0.5], [x, 0.36, -0.5], 0.17, 0.17, C.iron, 12));
        k.with({ fx: FX.level, value: 0.55 }, () => {
          k.tube([x, 0.4, -0.45], [x, 1.55, -0.45], 0.13, 0.13, C.sheet, 12);
          k.tube([x, 1.55, -0.45], [x, 1.88, -0.45], 0.13, 0, C.red, 12);
          k.box(x, 0.5, -0.45, 0.34, 0.2, 0.04, C.red, 0);
        });
        for (const s of [-1, 1]) k.box(x + s * 0.18, 1.1, -0.5, 0.05, 1.7, 0.3, C.steel, 0.01);
      }
      for (const y of [0.62, 1.3]) k.box(0.5, y, -0.28, 0.9, 0.09, 0.06, C.mustard, 0.01);
      break;
    }
    case "scatter": {
      k.tube([0.45, f, -0.5], [0.45, 0.4, -0.5], 0.2, 0.14, C.dark, 12);
      k.tube([0.45, 0.5, -0.72], [0.45, 0.5, -0.28], 0.25, 0.25, C.mustard, 16);
      k.with({ fx: FX.recoil, value: 0.16 }, () => {
        for (const [y, z] of [
          [0.42, -0.6],
          [0.42, -0.4],
          [0.58, -0.6],
          [0.58, -0.4],
        ])
          k.tube([0.6, y, z], [1.5, y, z], 0.05, 0.05, C.iron, 8);
        k.box(1.2, 0.5, -0.5, 0.1, 0.32, 0.36, C.steel, 0.02);
      });
      break;
    }
    case "dust": {
      k.box(0.42, f + 0.1, -0.5, 0.7, 0.2, 0.5, C.dark, 0.03);
      k.tube([0.36, 0.9, -0.5], [0.36, 0.45, -0.5], 0.36, 0.14, C.sand, 14);
      k.tube([0.36, 0.42, -0.5], [0.85, 0.42, -0.5], 0.15, 0.15, C.iron, 12);
      k.tube([0.85, 0.42, -0.5], [1.5, 0.42, -0.5], 0.15, 0.4, C.sand, 14, false);
      k.tube([1.44, 0.42, -0.5], [1.52, 0.42, -0.5], 0.42, 0.43, C.brass, 14, false);
      break;
    }
    case "magazine": {
      k.box(0.5, 0.5, -0.86, 0.92, 0.9, 0.1, C.dark, 0.01);
      for (const y of [f + 0.03, 0.36, 0.64]) k.box(0.5, y, -0.55, 0.92, 0.05, 0.56, C.red, 0.01);
      for (const x of [0.05, 0.95]) k.box(x, 0.48, -0.55, 0.06, 0.86, 0.56, C.red, 0.01);
      let n = 0;
      for (let row = 0; row < 3; row++)
        for (let i = 0; i < 5; i++) {
          const x = 0.16 + i * 0.17;
          const y = [f + 0.06, 0.39, 0.67][row];
          k.with({ fx: FX.count, value: n / 15 }, () => {
            k.tube([x, y, -0.38], [x, y + 0.14, -0.38], 0.065, 0.065, C.brass, 8);
            k.tube([x, y + 0.14, -0.38], [x, y + 0.24, -0.38], 0.065, 0.01, C.red, 8);
          });
          n++;
        }
      break;
    }
    case "radiator": {
      const out = side === "left" ? -1 : 1;
      if (side === "left" || side === "right") {
        const edge = side === "left" ? 0 : 1;
        k.tube([0.5, f, -0.55], [0.5, 1.75, -0.55], 0.12, 0.12, C.steel, 10);
        k.box(0.5, 1.0, -0.5, 0.36, 0.5, 0.36, C.cream, 0.04);
        for (let i = 0; i < 5; i++) {
          const y = 0.24 + i * 0.38;
          k.tube([0.5, y, -0.55], [edge + out * 0.3, y, -0.55], 0.05, 0.05, C.steel, 8);
          k.with({ fx: FX.fins }, () => k.box(edge + out * 0.78, y, -0.55, 0.98, 0.09, 1.0, C.cream, 0.02));
        }
        k.with({ fx: FX.fins }, () => k.box(edge + out * 0.34, 1.0, -0.55, 0.08, 1.8, 0.7, C.cream, 0.02));
      } else {
        const edge = side === "up" ? 2 : 0;
        const o = side === "up" ? 1 : -1;
        k.tube([0.5, f, -0.55], [0.5, 1.95, -0.55], 0.12, 0.12, C.steel, 10);
        k.box(0.5, 1.0, -0.5, 0.36, 0.5, 0.36, C.cream, 0.04);
        for (let i = 0; i < 4; i++) k.with({ fx: FX.fins }, () => k.box(0.14 + i * 0.24, edge + o * 0.72, -0.55, 0.08, 0.98, 1.0, C.cream, 0.02));
        k.with({ fx: FX.fins }, () => k.box(0.5, edge + o * 0.3, -0.55, 0.86, 0.08, 0.7, C.cream, 0.02));
      }
      break;
    }
    case "water": {
      k.tube([0.5, f, -0.52], [0.5, 0.86, -0.52], 0.38, 0.38, C.blue, 18);
      k.ball(0.5, 0.86, -0.52, 0.38, 0.1, 0.38, C.blue, 18, 4, 0, 0.5);
      for (const y of [f + 0.08, 0.76]) k.tube([0.5, y, -0.52], [0.5, y + 0.06, -0.52], 0.4, 0.4, C.cream, 18);
      k.box(0.5, 0.46, -0.13, 0.1, 0.44, 0.04, C.cool, 0.01);
      k.box(0.5, 0.46, -0.15, 0.18, 0.52, 0.03, C.brass, 0.01);
      break;
    }
    case "cabin": {
      for (const y of [f + 0.1, 0.56]) {
        k.box(0.5, y, -0.66, 0.94, 0.06, 0.52, C.wood, 0.01);
        k.box(0.5, y + 0.07, -0.66, 0.9, 0.1, 0.48, C.sheet, 0.03);
        k.box(0.62, y + 0.1, -0.64, 0.64, 0.12, 0.5, y < 0.3 ? C.cloth : C.sea, 0.04);
        k.box(0.17, y + 0.15, -0.66, 0.2, 0.1, 0.34, C.sheet, 0.04);
      }
      for (const x of [0.04, 0.96]) k.box(x, 0.45, -0.44, 0.05, 0.86, 0.05, C.wood, 0.01);
      break;
    }
    case "air": {
      k.box(0.5, f + 0.12, -0.6, 0.9, 0.24, 0.5, C.wood, 0.03);
      k.box(0.5, f + 0.25, -0.6, 0.8, 0.04, 0.42, C.rubber, 0);
      k.with({ fx: FX.glow }, () => k.box(0.5, 0.92, -0.6, 0.7, 0.05, 0.2, "#f6e9b0", 0.01));
      const spots = [
        [0.2, 0.44, 0.15],
        [0.4, 0.56, 0.18],
        [0.62, 0.48, 0.17],
        [0.82, 0.42, 0.13],
        [0.52, 0.38, 0.14],
        [0.3, 0.36, 0.12],
      ];
      spots.forEach(([x, y, r], i) => {
        k.tube([x, f + 0.25, -0.55], [x, y, -0.55], 0.015, 0.015, C.green, 5);
        k.ball(x, y, -0.5 - (i % 2) * 0.12, r, r * 0.8, r, i % 2 ? C.leaf : C.leafy, 7, 5);
      });
      break;
    }
  }
}
