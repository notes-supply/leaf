import { maker } from "./kind.ts";

export const kiln = maker("kiln", {
  trail: -8,
  place: "bakery",
  subject: "Glass and brick",
  sent: "See the dark edges? That’s the hot spot. I’ve marked it on the drawing for your yard.",
  offer: "See that glow in the oven? Bring your sample over. I’ll mark where the heat needs to go.",
  materials: ["brick", "glass", "firework"],
});
