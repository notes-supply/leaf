import * as fit from "../furniture.ts";
import { resident, store } from "../kind.ts";
import * as wall from "../walls.ts";

export const resin = store("resin", {
  order: 10,
  address: 1,
  districts: ["wood-edge", "open"],
  name: "Amber & Wax",
  directions: [
    "Follow your nose to the candle shop. Bess has been boiling pine resin since breakfast.",
    "Flint keeps a spare bed upstairs. If you've just come in from the trails you'll want it.",
    "I found a candle with a bee still stuck in it. Bess swears it'll fly away when the wax melts.",
  ],
  site: [16, 0, 8, 8],
  front: {
    roof: "moss",
    canopy: "awning",
    tree: true,
    wing: "right",
    ages: [0, 0, 1, 2],
    dormer: true,
    display(g) {
      for (const [x, h] of [
        [-11, 6],
        [-4, 12],
        [4, 7],
        [9, 9],
      ] as const) {
        g.rect(x - 1, -h - 2, 6, h + 2, g.BARK[1]);
        g.rect(x, -h - 1, 4, h, g.GOLD[1]);
        g.rect(x, -h - 1, 2, h - 2, g.CREAM);
        g.oval(x + 1, -h - 4, 2, 3, g.CORAL);
        g.rect(x + 1, -h - 5, 1, 3, g.GOLD[3]);
      }
    },
  },
  sign: {
    offset: -1,
    words: "Amber & Wax. Beeswax, lamp oil and a warm room over the shop.",
    emblem: [
      ".....oo......",
      "....oyyo.....",
      "....owyo.....",
      ".....oo......",
      "....owwo.....",
      "....owyo.....",
      "..ooyyyyoo...",
    ],
  },
  services: ["trails"],
  rooms: [
    {
      title: "Dipping room",
      person: resident("Bess", { top: "#605f40", hair: "#9e5334", style: "long", detail: "apron" }, ({ say, again }) =>
        say(
          again
            ? "You still smell a little of pine."
            : "Smell that? A pinch of resin keeps the wick burning when the wind blows in between the trees.",
          [
            [
              "How do I find my way back?",
              () =>
                say(
                  "Open the map and touch your own sign. You'll see a route back to your gate. You can take the road straight down from here.",
                ),
            ],
          ],
        ),
      ),
      furniture: [
        [fit.candleBench, 13, 60, 65, 16],
        [fit.pot, 14, 88, 20, 16],
        [fit.seedlings, 85, 95, 29, 13],
      ],
      backdrop: [wall.box, wall.bookcase],
      wash: "#f8d896",
    },
    {
      title: "Waxed linen",
      person: resident("Flint", { top: "#484568", detail: "belt", style: "short" }, ({ say }) =>
        say("I aired this quilt by the stove. There's a dry spot for your boots too.", [
          ["Lie down a while", () => ({ ...say("You wake up to the sound of the shutters tapping."), rest: true })],
        ]),
      ),
      furniture: [
        [fit.bed, 12, 53, 35, 46],
        [fit.pot, 88, 88, 21, 19],
      ],
      backdrop: [wall.curtain, wall.casement, wall.curtain],
      sun: true,
      rug: [-14, 78, 36, 15],
    },
  ],
});
