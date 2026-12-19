import * as fit from "../furniture.ts";
import { resident, store } from "../kind.ts";
import * as wall from "../walls.ts";

export const garden = store("garden", {
  order: 5,
  address: 4,
  name: "The Glasshouse",
  site: [-118, -107, 10, 8],
  front: {
    display: (g) => {
      const { CORAL, GOLD, LEAF, GREEN, BARK } = g;
      for (const [x, h, c] of [
        [-10, 9, CORAL],
        [0, 13, GOLD[1]],
        [10, 10, g.SKY[4]],
      ] as const) {
        g.rect(x, -h, 1, h, GREEN[1]);
        g.line(x, -6, x - 3, -9, GREEN[2], 2);
        g.line(x, -5, x + 2, -8, GREEN[3], 2);
        g.oval(x, -h, 3, 3, GREEN[0]);
        g.rect(x - 2, -h - 1, 5, 3, c);
        g.rect(x, -h - 1, 1, 1, LEAF);
        g.rect(x - 3, -4, 7, 4, BARK[1]);
        g.rect(x - 4, -5, 9, 2, BARK[3]);
        g.rect(x - 2, -3, 3, 2, CORAL);
      }
    },
    roof: "moss",
    dome: "orchard",
    ages: [0, 0, 2, 3],
  },
  sign: {
    offset: 1,
    words: "Take cuttings from the seed loft upstairs. If the windows have misted over, ask Rue about the pears.",
    emblem: [
      "..........yy.",
      "........yyy..",
      "...www.yyy...",
      "...wywwwy....",
      "..wwwww.y....",
      "...www.y.....",
      ".yy..yy......",
      "..yyy........",
      "....y........",
      "...y.........",
    ],
  },
  mirror: true,

  rooms: [
    {
      title: "The Glasshouse",
      person: resident(
        "Rue",
        { style: "long", top: "#3b7340", detail: "apron", trim: "#e6cf9c", hair: "#542a1f" },
        ({ say, visit }) => {
          return say(
            visit.met.has("Ellis")
              ? "A pear blossom? That was the year we planted the first tree."
              : "I keep a tree for every street. The youngest one is still in a teacup.",
          );
        },
      ),
      furniture: [
        [fit.tree, 13, 52, 22, 22],
        [fit.seedlings, 48, 60, 47, 15],
        [fit.pot, 111, 97, 25, 15],
      ],
      finish: "patina",
      backdrop: [wall.box, wall.box, wall.box],
      sun: true,
    },
    {
      title: "Seed loft",
      person: resident(
        "Ash",
        { style: "short", top: "#456148", detail: "belt" },
        "When the windows fog over, I draw the old orchard on them. The pears used to reach the roof.",
      ),
      furniture: [
        [fit.seedlings, 11, 47, 46, 16],
        [fit.seedlings, 11, 81, 39, 16],
        [fit.tree, 116, 91, 23, 19],
      ],
      finish: "patina",
      backdrop: [wall.box, wall.casement, wall.box],
      sun: true,
    },
  ],
});
