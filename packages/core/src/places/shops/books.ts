import { resident, store } from "../kind.ts";

export const books = store("books", {
  order: 3,
  address: 3,
  name: "Second Read",
  site: [-131, -44, 10, 8],
  front: { roof: "plum", masonry: true, ages: [0, 0, 1, 1] },
  sign: {
    offset: 1,
    words: "Find secondhand books downstairs and maps upstairs. Please leave the dried flowers where you find them.",
    emblem: [
      ".wwww...wwww.",
      ".wyyyw.wyyyw.",
      ".wyyywwwyyyw.",
      ".wyoywwwyoyw.",
      ".wyoywwwyoyw.",
      ".wyyywwwyyyw.",
      ".wwwwwowwwww.",
      "......o......",
    ],
  },
  mirror: true,

  rooms: [
    {
      title: "Second Read",
      person: resident("Ellis", { style: "short", top: "#5e536d", detail: "buttons", glasses: true }, ({ say }) => {
        return say("People leave things between the pages. I keep them in the top drawer.", [
          [
            "Have a look",
            () =>
              say(
                "A pressed pear blossom. There's a note on the back. ‘Meet me at the Glasshouse, up on Orchard Hill.’",
              ),
          ],
          ["I need a map", () => say("Try Finn upstairs. Mind the ink.")],
        ]);
      }),
      furniture: [
        ["desk", 34, 60, 64, 15],
        ["bookcase", 10, 49, 17, 56],
      ],
      backdrop: ["shelves"],
      table: "ledger",
    },
    {
      title: "Map room",
      person: resident(
        "Finn",
        { style: "cap", top: "#38505f", detail: "scarf" },
        "I draw maps. Every time I finish one, somebody builds another street.",
      ),
      furniture: [["chart", 14, 50, 53, 35]],
      backdrop: ["shelves"],
      rug: [-8, 63, 34, 80],
    },
  ],
});
