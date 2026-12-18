import { resident, store } from "../kind.ts";

export const bakery = store("bakery", {
  order: 7,
  address: 5,
  name: "First Loaf",
  site: [-229, 74, 8, 8],
  front: { roof: "tile", wing: "right", flue: 0.18, crates: true, ages: [0, 0, 1, 1] },
  sign: {
    offset: 1,
    words: "Bread hot from the oven. Fern keeps a heel for the night shift at Five Seats.",
    emblem: [
      ".............",
      "..oyyyyyyyo..",
      ".oywoywoywyo.",
      "oyywoywoywoyo",
      "oyyyoyyoyyyyo",
      "oyyyyyyyyyyyo",
      ".ooooooooooo.",
    ],
  },

  rooms: [
    {
      title: "First Loaf",
      person: resident("Fern", { style: "cap", top: "#a35d3b", detail: "apron", trim: "#e6cf9c" }, ({ say, visit }) => {
        return say(
          visit.supper
            ? "So that's where the end of my loaf went."
            : "You know that smell just before the sun comes up? That's us.",
        );
      }),
      furniture: [
        ["bread", 12, 60, 64, 16],
        ["flour", 12, 96, 23, 12],
      ],
      finish: "cobble",
      backdrop: ["loaves"],
      table: "meal",
    },
    {
      title: "Flour loft",
      person: resident(
        "Wren",
        { style: "cap", top: "#7c463f", detail: "buttons" },
        "The flour comes up in that basket. Sometimes Fern sends a warm roll up with it.",
      ),
      furniture: [["flour", 12, 55, 33, 30]],
      backdrop: ["lintel"],
    },
  ],
});
