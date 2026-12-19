import * as fit from "../furniture.ts";
import { resident, store } from "../kind.ts";
import * as wall from "../walls.ts";

export const inn = store("inn", {
  order: 0,
  address: 0,
  name: "The Nightjar",
  site: [-51, -13, 10, 8],
  front: {
    display: (g) => {
      const { BARK, GOLD, PAPER, GREEN, CREAM } = g;
      for (const [x, h, c] of [
        [-11, 9, GREEN[1]],
        [-5, 7, BARK[2]],
        [11, 8, GREEN[0]],
      ] as const) {
        g.rect(x - 1, -h - 3, 3, 4, c);
        g.rect(x - 2, -h, 5, h, c);
        g.rect(x - 1, -h + 2, 3, 3, PAPER[1]);
        g.rect(x - 1, -h, 1, 2, GOLD[1]);
      }
      g.rect(-1, -6, 9, 5, BARK[0]);
      g.rect(4, -5, 3, 3, GOLD[2]);
      g.rect(-2, -7, 8, 7, BARK[1]);
      g.rect(-1, -6, 5, 5, GOLD[0]);
      g.rect(0, -6, 1, 5, GOLD[2]);
      g.rect(-2, -8, 8, 3, CREAM);
      g.rect(3, -7, 2, 4, CREAM);
    },

    roof: "plum",
    wing: "right",
    dormer: true,
    flue: 0.14,
    crates: true,
    tree: true,
    dome: "orchard",
    ages: [0, 1, 2, 3],
  },
  sign: {
    offset: 43,
    words: "Rooms by the night. Ask Nell at the desk. Please take muddy boots off before climbing the stairs.",
    emblem: [
      ".............",
      "......ww.....",
      "..o..wwwk....",
      "..oo.wwwwwy..",
      "..yyooww.....",
      "...oyyyw.....",
      "...oyyw......",
      ".oooyw.......",
      "..o.kk.......",
      "...yyyyyy....",
    ],
  },

  guide: { trail: -6, service: "Rest" },
  services: ["rest", "trails"],
  rooms: [
    {
      title: "The Nightjar",
      person: resident(
        "Nell",
        { style: "long", top: "#88403d", detail: "apron", trim: "#e6cf9c", hair: "#6f3826" },
        ({ say, again, stage }) => {
          return say(again ? "Back at last. Did you find your way?" : "Come in. Mind the wet paint on the banister.", [
            [
              "What's upstairs?",
              () =>
                say(
                  "Rooms on the first flight. Another flight up and you'll find Bea in the rafters. She's listening for a bell.",
                ),
            ],
            ["Rest by the fire", () => ({ ...say("Put those boots up. I'll mind the door."), rest: true })],
            ["Where can I eat?", () => say("Turn right outside. Five Seats has room for six if Pip likes you.")],
            [
              "What's being built?",
              () =>
                say(
                  [
                    "We're bringing the road out to the wood. Each order the yards fill brings another load of stone.",
                    "The wood road is in. They're raising the frames up on the common now.",
                    "We've got houses up on the common. More roofs going up near the kilns.",
                    "Every street we planned has roofs now. I've still got paint left.",
                  ][stage] ?? "Take a look up the hill.",
                ),
            ],
          ]);
        },
      ),
      furniture: [
        [fit.reception, 29, 60, 67, 16],
        [fit.stool, 12, 88, 23, 17],
      ],
      backdrop: [wall.hearth, wall.keys, wall.casement],
      looseStep: 3,
      wash: "#54202683",
    },
    {
      title: "Guest rooms",
      person: resident(
        "Otto",
        { style: "cap", top: "#455778", detail: "apron", trim: "#b67648", hair: "#6f3826" },
        "I mend the stairs. Nell says that third board still squeaks. I left it that way. You can hear breakfast coming.",
      ),
      furniture: [
        [fit.bed, 12, 42, 45, 43],
        [fit.pot, 14, 95, 16, 12],
      ],
      backdrop: [wall.curtain, wall.bookcase, wall.curtain],
      rug: [-15, 66, 36, 19],
      sun: true,
      wash: "#54202683",
    },
    {
      title: "Belfry room",
      person: resident("Bea", { style: "long", top: "#6e4a77", detail: "scarf", trim: "#f5b95e" }, ({ visit, say }) => {
        return say(
          visit.tune
            ? "There's the fourth note! I can hear it all the way up here."
            : "The east clock used to sing four notes. Now it only sings three.",
          [
            [
              "Where's the clock?",
              () => say("Past the redwood. Stay on the road until you see the blue roof with the gold hands."),
            ],
            ["Sing it for me", () => say("Low, high, low ... and then it comes home.")],
          ],
        );
      }),
      furniture: [[fit.organ, 13, 52, 47, 19]],
      backdrop: [wall.night],
      rug: [-27, 81, 48, 18],
      sun: true,
      wash: "#54202683",
    },
  ],
});
