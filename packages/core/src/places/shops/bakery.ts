import * as fit from "../furniture.ts";
import { resident, store } from "../kind.ts";
import * as wall from "../walls.ts";

export const bakery = store("bakery", {
  order: 7,
  address: 5,
  name: "First Loaf",
  site: [-229, 74, 8, 8],
  front: {
    display: (g) => {
      for (const x of [-13, -9, -5]) {
        g.line(x, -4, x + 2, -14, g.BARK[0], 4);
        g.line(x + 1, -4, x + 3, -13, g.GOLD[0], 2);
        for (let i = 0; i < 3; i++) g.rect(x + 2, -12 + 3 * i, 2, 1, g.PAPER[2]);
      }
      g.rect(-14, -5, 16, 5, g.BARK[1]);
      g.rect(-14, -5, 16, 1, g.GOLD[1]);
      for (const x of [3, 9]) {
        g.oval(x, -4, 5, 4, g.BARK[0]);
        g.oval(x, -4, 4, 3, g.GOLD[0]);
        g.line(x - 1, -6, x - 2, -4, g.CREAM);
      }
    },
    roof: "tile",
    wing: "right",
    flue: 0.18,
    crates: true,
    ages: [0, 0, 1, 1],
  },
  sign: {
    offset: 1,
    words: "Bread hot from the oven. Fern keeps a heel for the night shift at Five Seats.",
    emblem: [
      ".............",
      "..oyyyyyyyo..",
      ".oywoywoywyo.",
      "oyywoywoywoyo",
      "oyyyoyyoyyyyo",
      "oyyyyyyyyyyyo",
      ".ooooooooooo.",
    ],
  },

  rooms: [
    {
      title: "First Loaf",
      person: resident("Fern", { style: "cap", top: "#a35d3b", detail: "apron", trim: "#e6cf9c" }, ({ say, visit }) => {
        return say(
          visit.supper
            ? "So that's where the end of my loaf went."
            : "You know that smell just before the sun comes up? That's us.",
        );
      }),
      furniture: [
        [fit.bread, 12, 60, 64, 16],
        [fit.flour, 12, 96, 23, 12],
      ],
      finish: "cobble",
      backdrop: [wall.breads, wall.hearth],
    },
    {
      title: "Flour loft",
      person: resident(
        "Wren",
        { style: "cap", top: "#7c463f", detail: "buttons" },
        "The flour comes up in that basket. Sometimes Fern sends a warm roll up with it.",
      ),
      furniture: [
        [fit.flour, 12, 55, 33, 30],
        [fit.basket, 87, 96, 31, 16],
      ],
      backdrop: [wall.casement, wall.breads],
    },
  ],
});
