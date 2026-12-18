import { resident, store } from "../kind.ts";

export const garden = store("garden", {
  order: 5,
  address: 4,
  name: "The Glasshouse",
  site: [-118, -107, 10, 8],
  front: { roof: "moss", dome: "orchard", ages: [0, 0, 2, 3] },
  sign: {
    offset: 1,
    words: "Take cuttings from the seed loft upstairs. If the windows have misted over, ask Rue about the pears.",
    emblem: [
      "..........yy.",
      "........yyy..",
      "...www.yyy...",
      "...wywwwy....",
      "..wwwww.y....",
      "...www.y.....",
      ".yy..yy......",
      "..yyy........",
      "....y........",
      "...y.........",
    ],
  },
  mirror: true,

  rooms: [
    {
      title: "The Glasshouse",
      person: resident(
        "Rue",
        { style: "long", top: "#3b7340", detail: "apron", trim: "#e6cf9c", hair: "#542a1f" },
        ({ say, visit }) => {
          return say(
            visit.met.has("Ellis")
              ? "A pear blossom? That was the year we planted the first tree."
              : "I keep a tree for every street. The youngest one is still in a teacup.",
          );
        },
      ),
      furniture: [
        ["tree", 13, 52, 22, 22],
        ["seedlings", 48, 60, 47, 15],
      ],
      finish: "patina",
      backdrop: ["panes"],
      sun: true,
      table: "pots",
    },
    {
      title: "Seed loft",
      person: resident(
        "Ash",
        { style: "short", top: "#456148", detail: "belt" },
        "When the windows fog over, I draw the old orchard on them. The pears used to reach the roof.",
      ),
      furniture: [
        ["seedlings", 11, 47, 46, 16],
        ["seedlings", 11, 81, 39, 16],
      ],
      finish: "patina",
      backdrop: ["panes"],
      sun: true,
    },
  ],
});
