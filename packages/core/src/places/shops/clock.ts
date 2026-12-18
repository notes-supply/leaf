import { resident, store } from "../kind.ts";

export const clock = store("clock", {
  order: 4,
  services: ["chimes"],
  address: 6,
  name: "Small Hours",
  site: [63, 1, 8, 8],
  front: { roof: "slate", masonry: true, dial: true, ages: [0, 1, 2, 3] },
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
                "Give me the rope",
                () => {
                  visit.tune = true;
                  return say("Low, high, low ... home. Tell Bea she can open her window.");
                },
              ],
              ["Where's Bea?", () => say("The Nightjar, west of the redwood. All the way up.")],
            ],
          );
        },
      ),
      furniture: [
        ["desk", 16, 60, 57, 15],
        ["pendulum", 10, 88, 18, 18],
      ],
      finish: "steel",
      backdrop: ["weights"],
      table: "dial",
    },
    {
      title: "Clockworks",
      person: resident(
        "Kit",
        { style: "cap", top: "#5e5276", detail: "buttons" },
        "If you can hear the clock from here, the gears need oil. Hold still a moment.",
      ),
      furniture: [["gears", 10, 48, 35, 30]],
      finish: "steel",
      backdrop: ["weights"],
    },
    {
      title: "Bell chamber",
      person: resident(
        "Sol",
        { style: "short", top: "#3c6063", detail: "belt" },
        "I pull the ropes. Kit does the counting. We get a whole city for an audience.",
      ),
      furniture: [["bells", 11, 49, 32, 28]],
      finish: "steel",
      backdrop: ["weights"],
    },
  ],
});
