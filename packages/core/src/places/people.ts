import type { Look, Store, Visit } from "./kind.ts";
interface Caller {
  name: string;
  place: Store;
  look: Look;
  speak(visit: Visit): string;
}
function caller(name: string, place: Store, detail: Look["detail"] & string, line: string | Caller["speak"]): Caller {
  return {
    name,
    place,
    look: { detail, sleeves: "short", trim: detail === "apron" ? "#e6cf9c" : "#f5b95e" },
    speak: typeof line === "string" ? () => line : line,
  };
}
export const callers = {
  porter: caller(
    "Porter",
    "inn",
    "scarf",
    "I can carry three trunks up to Nell’s in one go. Four if you count the one on my head.",
  ),
  student: caller(
    "Student",
    "books",
    "belt",
    "Ellis lets me read till closing time. I’ve been on the last page since Tuesday.",
  ),
  cook: caller("Cook", "kitchen", "apron", "If Pip asks, you haven’t seen me. It’s my turn to peel the onions."),
  baker: caller(
    "Baker",
    "bakery",
    "apron",
    "Follow your nose to Kiln Bank. Fern’s got a loaf in the oven the length of my arm.",
  ),
  gardener: caller(
    "Gardener",
    "garden",
    "belt",
    "I’m taking these cuttings up to the Glasshouse. Rue’s saving me a sunny window.",
  ),
  weaver: caller("Weaver", "tailor", "scarf", (visit) =>
    visit.hat === "pine"
      ? "You’re wearing it! Turn the brim up a bit. There’s my stitch."
      : "Ida’s got a new pine hood in the window. I did the lining.",
  ),
  painter: caller(
    "Sign painter",
    "loft",
    "belt",
    "I painted a pigeon on the roof of the Roost. Come sundown it had company.",
  ),
  potter: caller("Potter", "clock", "belt", (visit) =>
    visit.tune
      ? "Four notes, all in tune. Even my chipped cup."
      : "Every time Bram tests the bell, all my cups sing back.",
  ),
};
export type Neighbour = keyof typeof callers;
export const neighbours = Object.keys(callers) as Neighbour[];
export const passer = (id: Neighbour) => callers[id].name;
export function passing(id: Neighbour, visit: Visit) {
  const c = callers[id];
  return { who: c.name, text: c.speak(visit), place: c.place };
}
export const barrows = [
  {
    who: "Pearl",
    offset: -16,
    look: { top: "#3b7340", trim: "#e6cf9c", detail: "apron", style: "short", sleeves: "short", hair: "#8a4a30" },
    place: "garden",
    text: "Those are winter pears. Rue keeps the tree under glass up the hill.",
  },
  {
    who: "Sid",
    offset: 16,
    look: { top: "#965240", trim: "#f8e6bd", detail: "apron", style: "cap", sleeves: "short", hair: "#542a1f" },
    place: "bakery",
    text: "Sold the last rye loaf to a cart driver. Fern will be taking another batch out at First Loaf.",
  },
  {
    who: "May",
    offset: 16,
    look: {
      top: "#634467",
      trim: "#f5b95e",
      detail: "buttons",
      style: "short",
      sleeves: "short",
      hair: "#542a1f",
      glasses: true,
    },
    place: "books",
    text: "Every book here has a map tucked inside. Finn draws them upstairs at Second Read.",
  },
] as const;
