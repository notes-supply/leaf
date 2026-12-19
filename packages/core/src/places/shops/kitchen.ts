import * as fit from "../furniture.ts";
import { resident, store } from "../kind.ts";
import * as wall from "../walls.ts";

export const kitchen = store("kitchen", {
  order: 2,
  address: 2,
  name: "Five Seats",
  site: [-39, -9, 8, 8],
  front: {
    display: (g) => {
      const { INK, BARK, GOLD, CREAM } = g;
      g.oval(-4, -5, 8, 5, INK);
      g.oval(-4, -5, 6, 4, g.WATER[0]);
      g.rect(-14, -8, 21, 2, INK);
      g.rect(-11, -10, 15, 2, BARK[0]);
      g.rect(-10, -10, 12, 1, GOLD[0]);
      g.rect(-6, -12, 5, 2, BARK[0]);
      g.rect(-9, -6, 3, 2, GOLD[1]);
      g.rect(-7, -6, 2, 1, CREAM);
      g.rect(9, -9, 4, 8, BARK[1]);
      for (let i = 0; i < 3; i++) g.rect(8 + i, -8 + i * 2, 7 - i * 2, 2 - (i % 2), GOLD[1]);
    },
    roof: "tile",
    canopy: "counter",
    flue: 0.18,
    dome: "vents",
    ages: [0, 0, 2, 3],
  },
  sign: {
    offset: 1,
    words: "Pip serves supper until the pot is empty. The long table’s upstairs.",
    emblem: [
      "...w..w..w...",
      "..w..w..w....",
      "...w..w..w...",
      ".............",
      ".yyyyyyyyyyy.",
      "..owwwwwwwo..",
      "..oyyyyyyyo..",
      "...oyyyyyo...",
      "....ooooo....",
      "...yyyyyyy...",
    ],
  },
  mirror: true,
  guide: { trail: -7, service: "Supper" },
  services: ["supper"],
  rooms: [
    {
      title: "Five Seats",
      person: resident("Pip", { style: "cap", top: "#a35d3b", detail: "apron", trim: "#f8e6bd" }, ({ say, visit }) => {
        return say(
          visit.supper ? "There's a bit left if you're hungry." : "Five chairs, six bowls. You get the good bowl.",
          [
            [
              "What's cooking?",
              () => say("Onions, a little thyme and the first loaf from Kiln Bank. I let the crust go dark."),
            ],
            [
              "Stay for supper",
              () => {
                visit.supper = true;
                return { ...say("Scoot up. The window sticks, but you've got the best view."), rest: true };
              },
            ],
          ],
        );
      }),
      furniture: [
        [fit.stove, 11, 60, 63, 16],
        [fit.table, 10, 89, 29, 18],
      ],
      finish: "cobble",
      backdrop: [wall.copper, wall.hearth],
    },
    {
      title: "The long table",
      person: resident(
        "Mabel",
        { style: "long", top: "#7a4048", detail: "scarf", trim: "#e6cf9c" },
        "I keep this table for the night shift. The last train driver in gets the heel of the loaf.",
      ),
      furniture: [
        [fit.table, 12, 47, 35, 55],
        [fit.bread, 55, 98, 61, 15],
      ],
      backdrop: [wall.curtain, wall.box],
    },
  ],
});
