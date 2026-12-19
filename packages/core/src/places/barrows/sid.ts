import { bread, sack } from "../joinery.ts";
import type { Barrow } from "../roadside.ts";

export const sid: Barrow = {
  x: -6.25,
  y: -5.75,
  awning: "brick",
  who: "Sid",
  offset: 16,
  look: { top: "#965240", trim: "#f8e6bd", detail: "apron", style: "cap", sleeves: "short", hair: "#542a1f" },
  place: "bakery",
  text: "Sold the last rye loaf to a cart driver. Fern will be taking another batch out at First Loaf.",
  display(g) {
    bread(g, 13, 46);
    bread(g, 32, 45);
    sack(g, 6, 61);
    for (const x of [18, 31, 44]) g.oval(x, 35, 5, 2, g.GOLD[1]);
  },
};
