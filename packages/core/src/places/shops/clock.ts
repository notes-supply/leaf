import * as fit from "../furniture.ts";
import { resident, store } from "../kind.ts";
import * as wall from "../walls.ts";

export const clock = store("clock", {
  order: 4,
  services: ["chimes"],
  address: 6,
  name: "Small Hours",
  site: [63, 1, 8, 8],
  front: {
    display: (g) => {
      const { BARK, CREAM, GOLD } = g;
      for (const [x, r] of [
        [-10, 4],
        [0, 6],
        [10, 3],
      ] as const) {
        g.rect(x - r, -4, r * 2 + 1, 4, BARK[0]);
        g.oval(x, -r - 2, r, r, BARK[0]);
        g.oval(x, -r - 2, r - 1, r - 1, CREAM);
        g.line(x, -r - 2, x + 1, -2 * r, GOLD[0]);
        g.line(x, -r - 2, x - 2, -r - 3, BARK[0]);
        g.rect(x - r + 1, -2, r * 2 - 1, 1, BARK[3]);
      }
    },
    roof: "slate",
    masonry: true,
    dial: true,
    ages: [0, 1, 2, 3],
  },
  sign: {
    offset: 1,
    words: "Bells tuned and clocks mended. Ask Bram about the missing note. Mind the ropes upstairs.",
    emblem: [
      "....ooooo....",
      "...owwwwwo...",
      "..owwwywwwo..",
      "..owwwywwwo..",
      "..owwwyywwo..",
      "..owwwwwwwwo.",
      "...owwwwwo...",
      "....ooooo....",
    ],
  },

  rooms: [
    {
      title: "Small Hours",
      person: resident(
        "Bram",
        { style: "short", top: "#345562", detail: "apron", trim: "#d49045", glasses: true },
        ({ say, visit }) => {
          return say(
            visit.tune
              ? "Four notes again. I bet Bea heard that."
              : visit.met.has("Bea")
                ? "Bea sent you? I have the fourth hammer right here."
                : "There's one last hammer to hang.",
            [
              [
                "Can I try?",
                () =>
                  say(
                    "Two flights up. Start on the long rope, give the short one a tug and finish with red then long.",
                  ),
              ],
              ["Where's Bea?", () => say("The Nightjar, west of the redwood. All the way up.")],
            ],
          );
        },
      ),
      furniture: [
        [fit.watch, 16, 60, 57, 15],
        [fit.pendulum, 10, 88, 18, 18],
      ],
      finish: "steel",
      backdrop: [wall.weights, wall.clockFace, wall.weights],
    },
    {
      title: "Clockworks",
      person: resident(
        "Kit",
        { style: "cap", top: "#5e5276", detail: "buttons" },
        "If you can hear the clock from here, the gears need oil. Hold still a moment.",
      ),
      furniture: [
        [fit.gears, 10, 48, 35, 30],
        [fit.watch, 11, 96, 56, 16],
      ],
      finish: "steel",
      backdrop: [wall.clockFace, wall.weights, wall.casement],
    },
    {
      title: "Bell chamber",
      person: resident("Sol", { style: "short", top: "#3c6063", detail: "belt" }, ({ say, visit }) =>
        say(
          visit.tune
            ? "Hear that? The old well is singing it back to us."
            : "Take a rope. I'll count. Long, short, red, long. Mind the knot!",
        ),
      ),
      furniture: [
        [fit.bells, 11, 49, 32, 28],
        [fit.starMap, 86, 89, 30, 22],
      ],
      finish: "steel",
      backdrop: [wall.weights, wall.night, wall.weights],
    },
  ],
});
