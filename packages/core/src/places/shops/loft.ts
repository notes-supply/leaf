import { resident, store } from "../kind.ts";

export const loft = store("loft", {
  order: 6,
  address: 7,
  name: "The Roost",
  site: [-224, -281, 10, 8],
  front: { roof: "slate", wing: "left", dormer: true, antenna: true, ages: [0, 0, 2, 3] },
  sign: {
    offset: 19,
    words: "Ask Dove to see the homing pigeons. Close the loft door behind you.",
    emblem: [
      "...wwww......",
      "..wwwwww.....",
      ".ywwkwwww....",
      "...wwwwww....",
      "...wyywwww...",
      "...wwyywwww..",
      "....wwyywwww.",
      ".....wwww....",
      ".....o..o....",
    ],
  },

  rooms: [
    {
      title: "The Roost",
      person: resident("Dove", { style: "long", top: "#455778", detail: "buttons" }, ({ say }) => {
        return say("Those specks above the High Common are ours. By dusk they'll be back on the sill.");
      }),
      furniture: [
        ["desk", 38, 60, 57, 15],
        ["parcels", 12, 61, 23, 37],
      ],
      backdrop: ["birds"],
      sun: true,
      table: "ledger",
    },
    {
      title: "Pigeon loft",
      person: resident(
        "Tess",
        { style: "hood", top: "#613d52", detail: "belt" },
        "That grey hen could find this loft in a snowstorm. Took her three days to find her own nest.",
      ),
      furniture: [["roost", 13, 51, 50, 35]],
      backdrop: ["birds"],
      sun: true,
    },
    {
      title: "Observatory",
      person: resident(
        "Una",
        { style: "short", top: "#3e3650", detail: "scarf" },
        "From up here the hedges look like seams in a quilt.",
      ),
      furniture: [["telescope", 18, 59, 39, 26]],
      backdrop: ["birds"],
      sun: true,
    },
  ],
});
