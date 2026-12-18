import { maker } from "./kind.ts";

export const kiln = maker("kiln", {
  trail: -8,
  place: "bakery",
  subject: "Glass and brick",
  offer: "See that glow in the oven? Bring your sample over. I’ll mark where the heat needs to go.",
  materials: ["brick", "glass", "firework"],
});
