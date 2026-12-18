import { arms, isCoat, isWeapon, lining, type Product, stride } from "@sequoia-leaf/core/field.ts";

const fact = (label: string, value: number | string) => ({ label, value: String(value) });
const seconds = (ms: number) => (ms / 1000).toFixed(2) + "s";
const tiles = (px: number) => (px / 16).toFixed(1) + " tiles";
/** The same units on the player's gear, the product and its research. */
export function facts(p: Product) {
  if (p === "buggy") return [];
  if (isWeapon(p)) {
    const a = arms[p],
      count = a.shot?.count;
    return [
      fact("Power", count ? count + " × " + a.power : a.power),
      fact("Reach", tiles(a.reach)),
      fact("Delay", seconds(a.wind + a.recover)),
      fact("Stamina", a.cost),
    ];
  }
  if (isCoat(p)) return [fact("Health", lining[p].life), fact("Recovery", lining[p].recovery + "/s")];
  const b = stride[p];
  return [fact("Dodge", tiles(b.distance)), fact("Delay", seconds(b.cooldown)), fact("Stamina", b.cost)];
}
