import * as fit from "../furniture.ts";
import { resident, store } from "../kind.ts";
import * as wall from "../walls.ts";

export const exchange = store("exchange", {
  order: 8,
  address: 0,
  districts: [],
  name: "Parcel House",
  directions: [
    "We all know the sound of the scales next door. A clink for a letter, a thud for a load of bricks.",
    "If you're sending a cart, Ludo at Parcel House can tell you what we need most.",
    "They still have the map from when this was just a stop on the road. It's upstairs in Parcel House.",
  ],
  site: [4, -7, 8, 8],
  front: {
    masonry: true,
    wing: "right",
    roof: "plum",
    dormer: true,
    crates: true,
    dial: true,
    ages: [0, 1, 2, 3],
    antenna: true,
    display(g) {
      for (const [x, y] of [
        [-13, -8],
        [-1, -10],
        [3, -7],
        [-8, -15],
      ] as const) {
        g.rect(x - 1, y - 1, 12, 9, g.BARK[0]);
        g.rect(x, y, 10, 7, g.PAPER[0]);
        g.rect(x, y, 10, 2, g.PAPER[1]);
        g.rect(x + 3, y, 2, 7, g.BARK[2]);
        g.rect(x, y + 3, 10, 1, g.BARK[2]);
        g.rect(x + 6, y + 1, 3, 2, g.CREAM);
      }
    },
  },
  sign: {
    offset: -1,
    words: "Parcel House. Deliveries and town orders below. Routes and road conditions upstairs.",
    emblem: [
      ".ooooooooooo.",
      ".owwwwwwwwwo.",
      ".oywwwwwwwyo.",
      ".owyywwwyywo.",
      ".owwwrrrwwwo.",
      ".owwwwrwwwwo.",
      ".ooooooooooo.",
    ],
  },
  services: ["dispatch"],
  rooms: [
    {
      title: "Weigh room",
      person: resident(
        "Ludo",
        { top: "#435866", detail: "buttons", trim: "#f5b750", style: "cap" },
        ({ say, stage, town, again }) =>
          say(
            again
              ? "Did you bring that cart round to the side?"
              : stage === 0
                ? "Welcome to " + town + ". Mind the scales. I weighed a whole shoe yesterday."
                : "I used to sort all the deliveries for " + town + " on this one table.",
          ),
      ),
      furniture: [
        [fit.records, 15, 60, 65, 16],
        [fit.parcels, 87, 88, 26, 23],
        [fit.parcels, 10, 95, 24, 16],
      ],
      finish: "cobble",
      backdrop: [wall.bookcase, wall.casement],
    },
    {
      title: "Route office",
      person: resident("Uma", { top: "#79464a", glasses: true, style: "long" }, ({ say }) =>
        say(
          "You can see the trail posts from up here. Mind the ones with red flags. Other travellers can fight you there.",
        ),
      ),
      furniture: [
        [fit.chart, 11, 55, 34, 32],
        [fit.parcels, 84, 94, 27, 15],
      ],
      backdrop: [wall.night, wall.casement],
      sun: true,
      wash: "#7a817975",
    },
  ],
});
