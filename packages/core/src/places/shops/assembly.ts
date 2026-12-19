import type { Brush } from "../../craft.ts";
import * as fit from "../furniture.ts";
import { resident, store } from "../kind.ts";
import * as wall from "../walls.ts";

function redwood(g: Brush, x: number, y: number) {
  g.rect(x - 1, y - 6, 3, 7, g.BARK[0]);
  for (let i = 0; i < 3; i++) {
    g.rect(x + i - 4, y - i * 3 - 5, 9 - i * 2, 3, g.GREEN[0]);
    g.rect(x + i - 3, y - i * 3 - 6, 6 - i * 2, 2, g.GREEN[2]);
    g.rect(x + i - 3, y - i * 3 - 6, 2, 1, g.GREEN[3]);
  }
  g.rect(x, y - 3, 1, 3, g.BARK[3]);
}

function terrace(g: Brush, x: number, y: number) {
  const { INK, BARK, GOLD, CREAM } = g;
  g.rect(x - 5, y - 7, 10, 7, INK);
  g.rect(x - 4, y - 5, 8, 5, BARK[3]);
  g.rect(x - 3, y - 4, 2, 2, CREAM);
  g.rect(x + 1, y - 4, 2, 2, GOLD[1]);
  for (let i = 0; i < 4; i++) g.rect(x - 3 - i, y - 9 + i, 6 + i * 2, 1, i % 2 ? BARK[1] : g.CORAL);
}

function skyline(facing: number) {
  return wall.bay(5, (g) => {
    const { w, mid, BARK, SKY, GOLD, INK } = g;
    g.window();
    g.save();
    if (facing < 0) {
      g.translate(w, 0);
      g.scale(-1, 1);
    }
    g.rect(2, -3, w - 4, 29, BARK[0]);
    for (let x = 4; x < w - 4; x++) {
      const d = Math.abs(2 * x - w + 1) / (w - 8);
      const rise = Math.floor(10 * (1 - Math.sqrt(1 - d * d))) - 1;
      g.rect(x, rise - 2, 1, 25 - rise, BARK[3]);
      g.rect(x, rise - 1, 1, 24 - rise, INK);
      for (let y = rise; y < 23; y++) {
        const colour = SKY[y < 2 ? 2 : y < 6 ? 3 : y < 10 ? 4 : y < 13 ? 5 : 6];
        g.rect(x, y, 1, 1, colour);
      }
      const hill = 15 + Math.round(1.7 * Math.sin(x * 0.31) + 0.75 * Math.sin(x * 0.6));
      const bank = 19 + Math.round(Math.sin(x * 0.44 + 1));
      g.rect(x, hill, 1, 23 - hill, SKY[2]);
      g.rect(x, bank, 1, 23 - bank, SKY[1]);
    }
    for (const [x, y, len] of [
      [6, 9, 6],
      [9, 10, 5],
      [w - 13, 6, 6],
      [w - 15, 7, 5],
    ] as const)
      g.rect(x, y, len, 1, SKY[5]);
    const stack = facing === 1 ? mid + 5 : mid - 6;
    g.rect(stack - 4, 18, 8, 5, SKY[0]);
    for (let i = 0; i < 4; i++) g.rect(stack - i - 1, 15 + i, 2 + i * 2, 1, SKY[0]);
    if (facing === 1) g.rect(stack + 1, 13, 2, 4, SKY[0]);
    else {
      g.rect(stack - 1, 11, 3, 7, SKY[0]);
      g.rect(stack, 9, 1, 9, SKY[0]);
      g.rect(stack, 13, 1, 1, GOLD[1]);
    }
    g.rect(stack - 2, 19, 1, 2, GOLD[1]);
    g.rect(stack + 1, 19, 2, 2, SKY[5]);
    for (const x of facing === 1 ? [6, 9, 12, w - 7] : [5, mid + 3, mid + 6, w - 6]) {
      const top = 14 + (x % 4);
      for (let i = 0; i < 4; i++) g.rect(x - Math.floor(i / 2), top + i * 2, 1 + 2 * Math.floor(i / 2), 2, SKY[0]);
    }
    g.rect(mid - 1, -1, 2, 25, BARK[0]);
    g.rect(mid, -1, 1, 24, BARK[3]);
    g.rect(4, 11, w - 8, 1, BARK[1]);
    g.rect(4, 12, w - 8, 1, "#ffcf712f");
    g.rect(mid - 6, facing === 1 ? 3 : 6, 1, 1, GOLD[2]);
    g.rect(mid + 3, 4, 1, 1, GOLD[2]);
    g.rect(3, 23, w - 6, 1, BARK[4]);
    g.restore();
  });
}

const standard = wall.bay(3, (g) => {
  const { mid, BARK, clay, GOLD, INK } = g;
  g.mantle(0, -3, g.w, 4);
  for (const x of [1, g.w - 3]) g.rect(x, -2, 2, 2, GOLD[1]);
  for (let i = -8; i <= 8; i++) {
    const len = 26 + Math.floor(Math.abs(i) * 0.7);
    g.rect(mid + i, 0, 1, len + 1, INK);
    g.rect(mid + i, 0, 1, len, Math.abs(i) === 7 ? GOLD[0] : clay[Math.abs(i) > 5 ? 0 : i < 0 ? 2 : 1]);
    g.rect(mid + i, len - 3, 1, 1, GOLD[1]);
  }
  g.rect(mid - 7, 1, 15, 2, BARK[1]);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 4; j++) {
      const half = i + Math.floor(j / 2) + 1;
      g.rect(mid - half, 5 + i * 3 + j, half * 2 + 1, 1, GOLD[1]);
      g.rect(mid - half, 5 + i * 3 + j, half, 1, GOLD[2]);
    }
  }
  g.rect(mid - 1, 15, 3, 4, GOLD[1]);
  g.rect(mid - 3, 19, 7, 1, GOLD[2]);
});

const settle = fit.furnish((g, x, y, w, h) => {
  const { BARK, clay, GOLD } = g;
  g.rail(x, y - 8, w, 13);
  g.rect(x + 3, y - 6, w - 6, 8, clay[0]);
  g.rect(x + 4, y - 5, w - 8, 6, clay[1]);
  for (let u = 6; u < w - 5; u += 6) g.rect(x + u, y - 3, 1, 1, GOLD[1]);
  g.rail(x, y + 3, w, 6);
  g.rect(x + 3, y + 1, w - 6, 5, clay[0]);
  g.rect(x + 3, y + 1, w - 6, 4, clay[2]);
  g.rect(x + 3, y + 2, w - 6, 1, clay[3]);
  g.rect(x + 3, y + 6, w - 6, 1, GOLD[0]);
  for (const u of [x, x + w - 4]) {
    g.rail(u, y - 1, 4, h + 1);
    g.rect(u, y - 2, 4, 3, BARK[0]);
    g.rect(u + 1, y - 2, 2, 2, GOLD[0]);
    g.rect(u + 1, y - 2, 1, 1, GOLD[2]);
  }
});

const chart = fit.desk((g, x, y, w) => {
  const { INK, metal, WATER, PAPER, GOLD } = g;
  g.rect(x - 1, y - 5, w + 2, 10, INK);
  g.rect(x, y - 5, w, 9, WATER[1]);
  g.rect(x + 2, y - 3, 7, 5, WATER[2]);
  g.rect(x + 3, y - 2, 5, 3, WATER[1]);
  g.rect(x + 6, y - 2, 1, 3, WATER[3]);
  g.rect(x + 11, y - 3, 4, 1, WATER[3]);
  g.rect(x + 11, y, 3, 1, WATER[2]);
  g.rect(x + 11, y + 2, 5, 1, WATER[2]);
  for (const u of [x - 2, x + w - 1]) {
    g.rect(u, y - 6, 3, 11, PAPER[0]);
    g.rect(u, y - 6, 2, 10, PAPER[2]);
    g.rect(u + 1, y + 4, 1, 1, g.BARK[0]);
  }
  const u = x + w - 5;
  g.line(u, y - 6, u - 4, y + 2, metal[0], 2);
  g.line(u, y - 6, u + 2, y + 2, GOLD[0], 2);
  g.line(u, y - 6, u - 4, y + 2, GOLD[2]);
  g.rect(u - 1, y - 7, 3, 3, INK);
  g.rect(u - 1, y - 7, 2, 2, GOLD[1]);
});

const model = fit.furnish((g, x, y, w, h) => {
  g.rail(x, y, w, h);
  g.rect(x + 2, y + 2, w - 4, h - 7, g.GREEN[1]);
  for (let i = 1; i < 6; i++) {
    g.oval(x + Math.floor((w * i) / 6), y + 9 + 2 * (i % 3), 5, 4, g.GREEN[2]);
  }
  g.line(x + 4, y + h - 10, x + w - 5, y + 5, g.WATER[1], 3);
  g.line(x + 4, y + h - 11, x + w - 5, y + 4, g.WATER[2]);
  g.rect(x + 2, y + 17, w - 4, 3, g.PAPER[0]);
  g.rect(x + 31, y + 16, 10, 5, g.BARK[2]);
  for (const u of [31, 36, 39]) g.rect(x + u, y + 16, 1, 5, g.BARK[4]);
  for (const [u, v] of [
    [11, 10],
    [21, 11],
    [47, 12],
    [39, 28],
    [53, 27],
  ] as const)
    terrace(g, x + u, y + v);
  redwood(g, x + 31, y + 12);
  for (const u of [9, 15, 23]) redwood(g, x + u, y + 27 - (u % 3));
  if (g.stage >= 1) terrace(g, x + 27, y + 28);
  if (g.stage >= 2) {
    for (const u of [6, 19, 43, 55]) {
      g.rect(x + u, y + 10, 1, 6, g.INK);
      g.light(x + u, y + 9, 6);
      g.rect(x + u - 1, y + 8, 3, 3, g.GOLD[0]);
      g.rect(x + u, y + 8, 1, 2, g.CREAM);
    }
  }
  if (g.stage >= 3)
    for (const [u, height] of [
      [15, 18],
      [49, 23],
      [56, 17],
    ] as const) {
      const base = y + 12;
      g.rect(x + u - 4, base - height, 8, height, g.INK);
      g.rect(x + u - 3, base - height + 1, 6, height - 2, g.WATER[1]);
      g.rect(x + u - 3, base - height + 1, 3, height - 2, g.WATER[2]);
      for (let n = 4; n < height; n += 3) g.rect(x + u - 3, base - n, 6, 1, g.WATER[3]);
    }
  g.rect(x + w - 4, y + h - 5, 3, 3, g.INK);
  g.rect(x + w - 3, y + h - 5, 4, 1, g.GOLD[1]);
  g.rect(x + w, y + h - 7, 1, 3, g.GOLD[1]);
  g.rect(x + w, y + h - 8, 3, 2, g.CORAL);
  g.animation(x + 2, y + 13, w - 4, 7, 48, 7, (a, i) => {
    const dx = Math.round((Math.min(i, 47 - i) * (w - 11)) / 23);
    a.rect(dx, 1, 7, 4, a.INK);
    a.rect(dx + 1, 1, 5, 3, a.BARK[3]);
    a.rect(dx + 2, 0, 3, 2, a.GOLD[1]);
    for (const n of [1, 4]) a.rect(dx + n, 5, 2, 1, a.INK);
  });
}, "model");

const notice: fit.Fitting = {
  print: { id: "thanks", resource: "/v1/game/world/thanks", title: "Guild hall", label: "Read the sign" },
  draw(g, x, y, w, h) {
    const { BARK, INK, PAPER, CREAM, GOLD } = g;
    const top = y - 26,
      mid = x + Math.floor(w / 2);
    for (const u of [x + 3, x + w - 9]) {
      g.rail(u, y, 6, h);
      g.rail(u - 1, y + h - 3, 8, 3);
      g.rect(u + 1, y + 1, 1, h - 4, GOLD[0]);
    }
    g.rect(x - 1, top, w + 2, 31, INK);
    g.rect(x, top + 1, w, 29, BARK[2]);
    g.rect(x + 1, top + 2, w - 2, 26, BARK[0]);
    g.rect(x + 3, top + 4, w - 6, 22, PAPER[1]);
    g.rect(x + 4, top + 5, w - 8, 20, PAPER[2]);
    g.rail(x - 2, top - 2, w + 4, 5);
    for (const u of [x + 5, x + w - 7]) {
      g.rect(u, top + 6, 3, 3, BARK[1]);
      g.rect(u, top + 6, 2, 2, GOLD[1]);
      g.rect(u, top + 6, 1, 1, CREAM);
    }
    for (const u of [x + 7, mid + 1]) {
      g.rect(u, top + 11, 8, 1, g.clay[1]);
      for (let i = 0; i < 4; i++) g.rect(u, top + 14 + i * 2, 13 - (i % 3) * 2, 1, PAPER[0]);
    }
    g.rect(mid - 1, top + 8, 1, 16, PAPER[1]);
    g.oval(mid, top + 6, 4, 4, g.clay[0]);
    g.oval(mid, top + 5, 3, 3, g.clay[2]);
    g.rect(mid - 1, top + 4, 3, 2, GOLD[2]);
    g.rect(mid, top + 6, 1, 2, GOLD[1]);
    g.light(mid, top + 12, 26);
  },
};

function cupola(g: Brush, lift: number) {
  const { INK, GOLD, GREEN, PAPER, BARK } = g;
  const base = lift - 30;
  g.oval(0, base, 5, 4, BARK[0]);
  g.oval(0, base, 4, 3, PAPER[0]);
  g.rect(-2, base - 1, 4, 3, GREEN[1]);
  g.rect(0, base - 2, 3, 2, GREEN[2]);
  g.line(-3, base + 2, 1, base - 1, GREEN[3]);
  g.rect(1, base - 2, 1, 1, g.LEAF);
  g.rect(-1, -46, 3, 14, INK);
  g.rect(0, -46, 1, 11, GOLD[1]);
  g.rect(1, -45, 10, 5, BARK[1]);
  g.rect(1, -45, 8, 4, g.CORAL);
  g.rect(3, -44, 3, 1, GOLD[2]);
  g.rect(-13, -21, 27, 22, INK);
  g.rect(-12, -20, 25, 20, PAPER[0]);
  for (const u of [-12, 9]) {
    g.rect(u, -21, 4, 21, BARK[1]);
    g.rect(u, -20, 1, 19, BARK[4]);
  }
  g.oval(0, -10, 8, 8, INK);
  g.oval(0, -10, 7, 7, GOLD[0]);
  g.oval(0, -10, 6, 6, PAPER[2]);
  g.line(-3, -8, 0, -10, BARK[0], 2);
  g.line(0, -10, 1, -15, INK);
  g.rect(0, -10, 1, 1, GOLD[0]);
  g.rect(-16, -23, 33, 3, INK);
  g.rect(-15, -23, 31, 1, GOLD[1]);
  for (let i = 0; i < 16; i++) {
    const r = 1 + Math.round(13 * (i / 15) ** 1.5);
    g.rect(-r - 1, i - 39, r * 2 + 3, 1, INK);
    g.rect(-r, i - 39, r * 2, 1, GREEN[i % 4 === 3 ? 0 : 1]);
    g.rect(-r, i - 39, r, 1, GREEN[i % 4 === 3 ? 1 : 2]);
    g.rect(-r, i - 39, 1, 1, GREEN[3]);
  }
  g.oval(0, -39, 2, 2, GOLD[1]);
  for (const d of [-1, 1]) {
    const x = d * 29;
    g.rect(x - 6, 0, 13, 26, BARK[0]);
    g.rect(x - 5, 1, 11, 24, g.CORAL);
    g.rect(x - 4, 1, 9, 23, BARK[2]);
    for (let i = 0; i < 3; i++) g.rect(x - 1 - i, 6 + i * 3, 3 + 2 * i, 3, GOLD[1]);
    g.rect(x, 15, 1, 4, GOLD[2]);
    g.rect(x - 5, 21, 11, 1, GOLD[1]);
  }
}

export const assembly = store("assembly", {
  name: "Guild hall",
  order: 12,
  address: 8,
  green: true,
  site: [0, -11, 10, 8],
  front: {
    display(g) {
      terrace(g, -9, -2);
      redwood(g, 0, -2);
      terrace(g, 10, -1);
    },
    crest: cupola,
    roof: "slate",
    masonry: true,
    ages: [0, 0, 0, 0],
  },
  sign: {
    offset: 19,
    words: "Letters on the left as you come in. Take the stairs for city orders and the model of the green.",
    emblem: [
      "......y......",
      ".....yyy.....",
      "....yyyyy....",
      ".....yyy.....",
      "...yyyyyyy...",
      "..yyyyyyyyy..",
      "......o......",
      "....wwwww....",
    ],
  },
  rooms: [
    {
      title: "Guild hall",
      host: 87,
      person: resident(
        "Ivo",
        { style: "short", top: "#445959", detail: "buttons", trim: "#e6ad58", glasses: true },
        ({ say, again }) =>
          say(
            again
              ? "Did you spot the little cart upstairs? It’s on its third set of wheels."
              : "The letters are just there on the oak stand. I keep a light on for anyone coming in late.",
            [
              [
                "Who built this place?",
                () => say("Half the yards in the country had a hand in it. The stone for the arch came up on a raft."),
              ],
              [
                "What’s upstairs?",
                () => say("Lenora keeps the city orders. Turn the crank on her model for a tour of the city."),
              ],
            ],
          ),
      ),
      furniture: [
        [notice, 13, 60, 45, 9],
        [fit.records, 67, 61, 44, 15],
        [fit.pot, 12, 95, 16, 14],
        [settle, 108, 95, 37, 11],
      ],
      backdrop: [skyline(1), standard, skyline(-1)],
      sun: true,
      rug: [-20, 81, 40, 12],
    },
    {
      title: "Survey room",
      person: resident(
        "Lenora",
        { style: "long", top: "#5b4169", detail: "scarf", trim: "#7dbca9" },
        ({ say, stage }) =>
          say(
            [
              "I can still lift the whole green off this table with one hand.",
              "I make each house out of the brick dust the carts leave behind.",
              "Those little lamps on the model? Every single one lights up.",
              "I need another table. The glass towers have reached the edge.",
            ][stage] ?? "Come and see the model.",
          ),
      ),
      services: ["orders"],
      furniture: [
        [model, 12, 60, 62, 35],
        [chart, 78, 61, 34, 16],
      ],
      backdrop: [wall.bookcase, skyline(1), wall.keys],
      rug: [-2, 84, 38, 19],
      sun: true,
    },
  ],
});
