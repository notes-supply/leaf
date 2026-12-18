import { hatIds, hats, resident, type Speech, store } from "../kind.ts";

export const tailor = store("tailor", {
  order: 1,
  address: 1,
  name: "Thimble",
  site: [-62, -6, 8, 8],
  front: { roof: "moss", wing: "left", canopy: "awning", ages: [0, 0, 0, 2] },
  sign: {
    offset: 19,
    words: "Hats fitted while you wait. Try on a hood, a straw hat or a cap at Ida’s counter.",
    emblem: [
      "..ww.....ww..",
      "..ww.....ww..",
      "...ww...ww...",
      "....ww.ww....",
      ".....wyw.....",
      "....yy.yy....",
      "...y.....y...",
      "..y.y...y.y..",
      "..y.y...y.y..",
      "...y.....y...",
    ],
  },

  rooms: [
    {
      title: "Thimble",
      person: resident(
        "Ida",
        { style: "short", top: "#496353", detail: "scarf", trim: "#e6cf9c", glasses: true },
        ({ say, visit }) => {
          return say(visit.hat ? "How's the fit?" : "Go on, try one. You can wear it round town.", [
            ...hatIds.map((id): [string, () => Speech] => [
              hats[id].name,
              () => {
                visit.hat = id;
                return say("There. Give it a turn in the light.");
              },
            ]),
            [
              "Bare head",
              () => {
                visit.hat = null;
                return say("I'll keep these here for you.");
              },
            ],
          ]);
        },
      ),
      furniture: [
        ["desk", 18, 60, 57, 15],
        ["rack", 11, 90, 22, 17],
      ],
      backdrop: ["bolts"],
      table: "cloth",
    },
    {
      title: "Cutting room",
      person: resident(
        "Rye",
        { style: "cap", top: "#524265", detail: "buttons", trim: "#b84d84" },
        "I sew a little pocket inside every sleeve. Just big enough for a house key.",
      ),
      furniture: [["loom", 10, 48, 36, 32]],
      backdrop: ["bolts"],
    },
  ],
});
