import * as fit from "../furniture.ts";
import { resident, store } from "../kind.ts";
import * as wall from "../walls.ts";

export const ferry = store("ferry", {
  order: 11,
  address: 1,
  districts: ["harbour", "crossing"],
  name: "The Oarsman",
  directions: [
    "Chowder's ready when you see the steam. Cas never needs to ring the bell.",
    "Edda knows every cart on the road. She's up in the lookout with a list as long as my arm.",
    "I'm taking this bowl back to the Oarsman. Borrowed it two winters ago.",
  ],
  site: [-16, 0, 8, 8],
  front: {
    roof: "slate",
    canopy: "counter",
    flue: 0.2,
    wing: "right",
    ages: [0, 1, 1, 2],
    crates: true,
    display(g) {
      g.line(-11, -15, 8, 0, g.BARK[1], 3);
      g.line(-10, -15, 9, 0, g.GOLD[1], 1);
      g.line(-13, -16, -7, -12, g.GOLD[0], 4);
      g.line(11, -15, -8, 0, g.BARK[1], 3);
      g.line(11, -15, -8, 0, g.GOLD[2]);
      g.line(12, -16, 7, -12, g.GOLD[0], 4);
    },
  },
  sign: {
    offset: 1,
    words: "The Oarsman. Chowder for anyone off the late boat. Bring back your bowl.",
    emblem: [
      "....owo......",
      "...owwo......",
      "..owwwo......",
      ".....yo......",
      "oyyyyyyyyyyo.",
      ".orroorroro..",
      "..oooooooo...",
    ],
  },
  services: ["trails"],
  mirror: true,
  rooms: [
    {
      title: "The Oarsman",
      person: resident("Cas", { top: "#34445b", style: "cap", detail: "scarf", trim: "#ac4f45" }, ({ say, visit }) =>
        say("You'll have to eat round the bay leaf. I thought I'd scooped it out already.", [
          [
            "Have some chowder",
            () => {
              visit.supper = true;
              return { ...say("There's the leaf. You can put it on the saucer."), rest: true };
            },
          ],
        ]),
      ),
      furniture: [
        [fit.stove, 11, 60, 67, 16],
        [fit.table, 84, 86, 28, 21],
      ],
      finish: "patina",
      backdrop: [wall.copper, wall.box],
    },
    {
      title: "Lookout",
      person: resident("Edda", { top: "#335358", detail: "buttons", glasses: true }, ({ say }) =>
        say("I come up to count carts. At dusk you can tell them apart by the way the lamps swing."),
      ),
      furniture: [
        [fit.telescope, 12, 57, 38, 28],
        [fit.chart, 91, 91, 23, 18],
      ],
      backdrop: [wall.night, wall.perch],
      sun: true,
    },
  ],
});
