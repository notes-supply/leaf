import * as fit from "../furniture.ts";
import { resident, store } from "../kind.ts";
import * as wall from "../walls.ts";

export const foundry = store("foundry", {
  order: 9,
  address: 1,
  districts: ["hills"],
  name: "The Red Anvil",
  directions: [
    "Hear the hammer? There's a griddle over the forge. Last one up the stairs does the washing up.",
    "Tess puts enough jam on those pancakes to stick your mouth shut. Ask for one at the top of the stairs.",
    "Cole taught me to listen to the iron. So far all it's told me is that I hit my thumb.",
  ],
  site: [-17, -2, 8, 8],
  front: {
    wing: "left",
    industrial: true,
    roof: "tile",
    flue: 0.73,
    dome: "vents",
    masonry: true,
    ages: [0, 0, 1, 2],
    display(g) {
      g.rect(-10, -6, 16, 5, g.BARK[0]);
      g.rect(-4, -10, 5, 7, g.SKY[2]);
      g.rect(-10, -13, 15, 5, g.BARK[0]);
      g.rect(-9, -12, 14, 2, g.SKY[4]);
      g.line(2, -11, 11, -11, g.SKY[3], 2);
      g.oval(-12, -4, 3, 3, g.CORAL);
      g.rect(-13, -6, 3, 2, g.GOLD[1]);
    },
  },
  sign: {
    offset: 1,
    words: "The Red Anvil. Hot irons downstairs. The night shift serves breakfast upstairs.",
    emblem: [
      ".oooooooooo..",
      ".owyyyyyyyooo",
      "..orrrrrrrro.",
      "...ooorrooo..",
      ".....oyyo....",
      "...ooyyyyoo..",
      "...oooooooo..",
    ],
  },
  mirror: true,
  services: ["trails"],
  rooms: [
    {
      title: "The Red Anvil",
      person: resident(
        "Cole",
        { top: "#684147", trim: "#df8050", detail: "apron", sleeves: "short" },
        ({ say, stage }) =>
          say(
            stage < 2
              ? "We use the last of the heat for the griddle up above. You can usually get a pancake."
              : "Even with electric furnaces I still know the heat by the colour.",
            [
              [
                "What can I do with a sample?",
                () =>
                  say(
                    "The makers in Guild City can work from one. Open Gear and look under Hunts. You can take a sample to a maker from there.",
                  ),
              ],
            ],
          ),
      ),
      furniture: [
        [fit.anvil, 13, 60, 69, 16],
        [fit.coals, 12, 93, 23, 18],
      ],
      backdrop: [wall.hearth, wall.weights],
      finish: "steel",
      wash: "#8b524d88",
    },
    {
      title: "Griddle room",
      person: resident("Tess", { top: "#926640", hair: "#4e3025", detail: "scarf" }, ({ say, visit }) =>
        say(
          visit.supper ? "There's one more on the edge of the pan." : "You got here just before I turned the last one.",
          [
            [
              "Have a pancake",
              () => {
                visit.supper = true;
                return { ...say("Careful. The jam's hotter than the pan."), rest: true };
              },
            ],
          ],
        ),
      ),
      furniture: [
        [fit.table, 13, 59, 34, 28],
        [fit.pot, 93, 92, 17, 14],
        [fit.basket, 12, 99, 29, 14],
      ],
      backdrop: [wall.copper, wall.curtain],
      wash: "#8844345c",
    },
  ],
});
