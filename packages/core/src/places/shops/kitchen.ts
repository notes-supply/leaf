import { resident, store } from "../kind.ts";

export const kitchen = store("kitchen", {
  order: 2,
  address: 2,
  name: "Five Seats",
  site: [-39, -9, 8, 8],
  front: { roof: "tile", canopy: "counter", flue: 0.18, dome: "vents", ages: [0, 0, 2, 3] },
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
        ["stove", 11, 60, 63, 16],
        ["table", 10, 89, 29, 18],
      ],
      finish: "cobble",
      backdrop: ["pans"],
      table: "meal",
    },
    {
      title: "The long table",
      person: resident(
        "Mabel",
        { style: "long", top: "#7a4048", detail: "scarf", trim: "#e6cf9c" },
        "I keep this table for the night shift. The last train driver in gets the heel of the loaf.",
      ),
      furniture: [["table", 12, 47, 35, 55]],
      backdrop: ["flowers"],
    },
  ],
});
