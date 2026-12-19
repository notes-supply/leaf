import * as fit from "../furniture.ts";
import { hatIds, hats, resident, type Speech, store } from "../kind.ts";
import * as wall from "../walls.ts";

export const tailor = store("tailor", {
  order: 1,
  address: 1,
  name: "Thimble",
  site: [-62, -6, 8, 8],
  front: {
    display: (g) => {
      const { BARK, WATER, CORAL, PAPER, INK, GOLD } = g;
      g.rect(-7, -15, 2, 16, BARK[0]);
      g.rect(-10, -2, 8, 2, BARK[2]);
      g.rect(-12, -12, 12, 4, INK);
      g.rect(-10, -11, 8, 8, WATER[0]);
      g.rect(-11, -12, 10, 3, WATER[2]);
      g.rect(-9, -12, 6, 8, WATER[1]);
      g.rect(-8, -12, 4, 2, PAPER[2]);
      g.rect(-7, -10, 2, 6, WATER[2]);
      g.rect(-10, -6, 8, 1, GOLD[1]);
      for (const [x, h, c] of [
        [2, 9, CORAL],
        [6, 12, WATER[3]],
        [10, 10, g.SKY[4]],
      ] as const) {
        g.rect(x, -h, 5, h, BARK[0]);
        g.rect(x + 1, -h + 1, 3, h - 2, c);
        g.rect(x + 1, -h + 2, 3, 1, PAPER[1]);
        g.rect(x + 1, -4, 3, 1, PAPER[0]);
      }
    },
    roof: "moss",
    wing: "left",
    canopy: "awning",
    ages: [0, 0, 0, 2],
  },
  sign: {
    offset: 19,
    words: "Hats fitted while you wait. Try on a hood, a straw hat or a cap at Ida’s counter.",
    emblem: [
      "..ww.....ww..",
      "..ww.....ww..",
      "...ww...ww...",
      "....ww.ww....",
      ".....wyw.....",
      "....yy.yy....",
      "...y.....y...",
      "..y.y...y.y..",
      "..y.y...y.y..",
      "...y.....y...",
    ],
  },

  rooms: [
    {
      title: "Thimble",
      person: resident(
        "Ida",
        { style: "short", top: "#496353", detail: "scarf", trim: "#e6cf9c", glasses: true },
        ({ say, visit }) => {
          return say(visit.hat ? "How's the fit?" : "Go on, try one. You can wear it round town.", [
            ...hatIds.map((id): [string, () => Speech] => [
              hats[id].name,
              () => {
                visit.hat = id;
                return say("There. Give it a turn in the light.");
              },
            ]),
            [
              "Bare head",
              () => {
                visit.hat = null;
                return say("I'll keep these here for you.");
              },
            ],
          ]);
        },
      ),
      furniture: [
        [fit.cloth, 18, 60, 57, 15],
        [fit.rack, 11, 90, 22, 17],
      ],
      backdrop: [wall.rolls],
    },
    {
      title: "Cutting room",
      person: resident(
        "Rye",
        { style: "cap", top: "#524265", detail: "buttons", trim: "#b84d84" },
        "I sew a little pocket inside every sleeve. Just big enough for a house key.",
      ),
      furniture: [
        [fit.loom, 10, 48, 36, 32],
        [fit.hatStand, 91, 102, 21, 14],
        [fit.rack, 12, 97, 22, 17],
      ],
      backdrop: [wall.rolls, wall.casement],
      rug: [-16, 68, 33, 18],
      sun: true,
    },
  ],
});
