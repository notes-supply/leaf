import * as fit from "../furniture.ts";
import { resident, store } from "../kind.ts";
import * as wall from "../walls.ts";

export const loft = store("loft", {
  order: 6,
  address: 7,
  name: "The Roost",
  site: [-224, -281, 10, 8],
  front: {
    display: (g) => {
      const { INK, PAPER, CREAM, GOLD, WATER } = g;
      for (const x of [-7, 6]) {
        g.line(x - 6, -3, x, -6, INK, 2);
        g.oval(x, -4, 5, 4, INK);
        g.oval(x, -4, 4, 3, x < 0 ? PAPER[1] : WATER[2]);
        g.rect(x, -11, 5, 8, INK);
        g.rect(x + 1, -10, 4, 6, CREAM);
        g.rect(x + 3, -9, 1, 1, INK);
        g.rect(x + 5, -8, 2, 1, GOLD[0]);
        g.rect(x - 3, -6, 4, 2, PAPER[2]);
      }
    },
    roof: "slate",
    wing: "left",
    dormer: true,
    antenna: true,
    ages: [0, 0, 2, 3],
  },
  sign: {
    offset: 19,
    words: "Ask Dove to see the homing pigeons. Close the loft door behind you.",
    emblem: [
      "...wwww......",
      "..wwwwww.....",
      ".ywwkwwww....",
      "...wwwwww....",
      "...wyywwww...",
      "...wwyywwww..",
      "....wwyywwww.",
      ".....wwww....",
      ".....o..o....",
    ],
  },

  rooms: [
    {
      title: "The Roost",
      person: resident("Dove", { style: "long", top: "#455778", detail: "buttons" }, ({ say }) => {
        return say("Those specks above the High Common are ours. By dusk they'll be back on the sill.");
      }),
      furniture: [
        [fit.records, 38, 60, 57, 15],
        [fit.parcels, 12, 61, 23, 37],
      ],
      backdrop: [wall.perch, wall.casement, wall.perch],
      sun: true,
    },
    {
      title: "Pigeon loft",
      person: resident(
        "Tess",
        { style: "hood", top: "#613d52", detail: "belt" },
        "That grey hen could find this loft in a snowstorm. Took her three days to find her own nest.",
      ),
      furniture: [
        [fit.roost, 13, 51, 50, 35],
        [fit.basket, 108, 95, 32, 14],
      ],
      backdrop: [wall.perch, wall.perch],
      sun: true,
    },
    {
      title: "Observatory",
      person: resident(
        "Una",
        { style: "short", top: "#3e3650", detail: "scarf" },
        "From up here the hedges look like seams in a quilt.",
      ),
      furniture: [
        [fit.telescope, 18, 59, 39, 26],
        [fit.starMap, 109, 89, 34, 25],
      ],
      backdrop: [wall.perch, wall.night],
      wash: "#272146ad",
      rug: [-16, 73, 36, 18],
    },
  ],
});
