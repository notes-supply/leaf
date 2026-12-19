import * as fit from "../furniture.ts";
import { resident, store } from "../kind.ts";
import * as wall from "../walls.ts";

export const books = store("books", {
  order: 3,
  address: 3,
  name: "Second Read",
  site: [-131, -44, 10, 8],
  front: {
    display: (g) => {
      let i = 0;
      for (const [h, c] of [
        [11, g.CORAL],
        [13, g.GREEN[0]],
        [9, g.WATER[1]],
        [11, g.SKY[4]],
      ] as const) {
        const x = -15 + 4 * i++;
        g.rect(x, -h, 4, h, g.INK);
        g.rect(x + 1, -h + 1, 3, h - 2, c);
        g.rect(x + 1, -h + 3, 3, 1, g.GOLD[2]);
        g.rect(x + 1, -3, 3, 1, g.PAPER[0]);
      }
      for (let n = 0; n < 3; n++) {
        const x = 3 + (n === 1 ? 1 : 0),
          y = -3 - 3 * n;
        g.rect(x, y, 11, 3, g.BARK[0]);
        g.rect(x + 2, y + 1, 9, 1, g.PAPER[2]);
      }
    },
    roof: "plum",
    masonry: true,
    ages: [0, 0, 1, 1],
  },
  sign: {
    offset: 1,
    words: "Find secondhand books downstairs and maps upstairs. Please leave the dried flowers where you find them.",
    emblem: [
      ".wwww...wwww.",
      ".wyyyw.wyyyw.",
      ".wyyywwwyyyw.",
      ".wyoywwwyoyw.",
      ".wyoywwwyoyw.",
      ".wyyywwwyyyw.",
      ".wwwwwowwwww.",
      "......o......",
    ],
  },
  mirror: true,

  rooms: [
    {
      title: "Second Read",
      person: resident("Ellis", { style: "short", top: "#5e536d", detail: "buttons", glasses: true }, ({ say }) => {
        return say("People leave things between the pages. I keep them in the top drawer.", [
          [
            "Have a look",
            () =>
              say(
                "A pressed pear blossom. There's a note on the back. ‘Meet me at the Glasshouse, up on Orchard Hill.’",
              ),
          ],
          ["I need a map", () => say("Try Finn upstairs. Mind the ink.")],
        ]);
      }),
      furniture: [
        [fit.records, 34, 60, 64, 15],
        [fit.bookcase, 10, 49, 17, 56],
      ],
      backdrop: [wall.bookcase, wall.bookcase],
    },
    {
      title: "Map room",
      person: resident(
        "Finn",
        { style: "cap", top: "#38505f", detail: "scarf" },
        "I draw maps. Every time I finish one, somebody builds another street.",
      ),
      furniture: [
        [fit.chart, 14, 50, 53, 35],
        [fit.records, 13, 96, 55, 16],
      ],
      backdrop: [wall.bookcase, wall.casement, wall.bookcase],
      rug: [-8, 63, 34, 17],
    },
  ],
});
