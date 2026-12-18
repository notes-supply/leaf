import { bookBag, type Bundle, carton, crock, greens, loaves, roll } from "./bundles.ts";
import type { Look, Store, Visit } from "./kind.ts";
interface Caller {
  name: string;
  place: Store;
  look: Look;
  speak(visit: Visit): string;
  parcel: Bundle;
}
function caller(name: string, place: Store, look: Look, line: string | Caller["speak"], parcel: Bundle): Caller {
  return {
    name,
    place,
    look: { sleeves: "short", trim: look.detail === "apron" ? "#e6cf9c" : "#f5b95e", ...look },
    parcel,
    speak: typeof line === "string" ? () => line : line,
  };
}
export const callers = {
  porter: caller(
    "Porter",
    "inn",
    { detail: "scarf", top: "#864e3b", style: "cap" },
    "I can carry three trunks up to Nell’s in one go. Four if you count the one on my head.",
    carton((g) => g.CORAL),
  ),
  student: caller(
    "Student",
    "books",
    { detail: "belt", glasses: true, top: "#597b98" },
    "Ellis lets me read till closing time. I’ve been on the last page since Tuesday.",
    bookBag,
  ),
  cook: caller(
    "Cook",
    "kitchen",
    { detail: "apron", top: "#53735b", style: "cap" },
    "If Pip asks, you haven’t seen me. It’s my turn to peel the onions.",
    greens,
  ),
  baker: caller(
    "Baker",
    "bakery",
    { detail: "apron", top: "#9a5d40", style: "short" },
    "Follow your nose to Kiln Bank. Fern’s got a loaf in the oven the length of my arm.",
    loaves,
  ),
  gardener: caller(
    "Gardener",
    "garden",
    { detail: "belt", style: "cap", top: "#427642" },
    "I’m taking these cuttings up to the Glasshouse. Rue’s saving me a sunny window.",
    greens,
  ),
  weaver: caller(
    "Weaver",
    "tailor",
    { detail: "scarf", style: "hood", top: "#6e4883" },
    (visit) =>
      visit.hat === "pine"
        ? "You’re wearing it! Turn the brim up a bit. There’s my stitch."
        : "Ida’s got a new pine hood in the window. I did the lining.",
    carton((g) => g.SKY[4]),
  ),
  painter: caller(
    "Sign painter",
    "loft",
    { detail: "belt", top: "#a9684b", style: "long" },
    "I painted a pigeon on the roof of the Roost. Come sundown it had company.",
    roll,
  ),
  potter: caller(
    "Potter",
    "clock",
    { detail: "belt", style: "short", top: "#776341" },
    (visit) =>
      visit.tune
        ? "Four notes, all in tune. Even my chipped cup."
        : "Every time Bram tests the bell, all my cups sing back.",
    crock,
  ),
  binder: caller(
    "Bookbinder",
    "books",
    { detail: "apron", top: "#915137", glasses: true, style: "short" },
    (visit) =>
      visit.met.has("Ellis")
        ? "Did Ellis give you that book with no last page? I found the page. I used it for my shopping list."
        : "Mind your elbows in Second Read. I’ve only just put the atlas back together.",
    bookBag,
  ),
  surveyor: caller(
    "Surveyor",
    "loft",
    { detail: "scarf", top: "#457584", style: "cap", trim: "#f4ad62" },
    "I climb to the Roost to draw the roofs. By the time I get down there’s a new chimney.",
    roll,
  ),
  florist: caller(
    "Florist",
    "garden",
    { detail: "apron", top: "#874965", style: "long", trim: "#cf9871" },
    (visit) =>
      visit.supper
        ? "Pip put my nasturtiums in your soup? I meant them for the vase."
        : "If you see Rue, tell her the yellow ones took. Even in the cracks between the cobbles.",
    greens,
  ),
  runner: caller(
    "Parcel runner",
    "inn",
    { detail: "scarf", top: "#b2543a", style: "cap" },
    "Nightjar, second floor, window facing west. It’s a cake. I’ve been taking the corners very slowly.",
    carton((g) => g.LEAF),
  ),
  fitter: caller(
    "Fitter",
    "tailor",
    { detail: "buttons", top: "#366449", style: "short", glasses: true },
    "Ida can take a pattern off a shell. Show her a sample before you start the drawing in your yard.",
    roll,
  ),
  miller: caller(
    "Miller",
    "bakery",
    { detail: "apron", top: "#796085", style: "cap" },
    "The flour on my sleeve is for the bread. The rest is from trying to catch the bag.",
    carton((g) => g.CREAM),
  ),
  musician: caller(
    "Fiddler",
    "clock",
    { detail: "scarf", top: "#685082", trim: "#deb684", style: "long" },
    (visit) =>
      visit.tune
        ? "That’s the tune! Listen at the well after you play it upstairs."
        : "Try the ropes upstairs at Small Hours. The one in the middle rings the longest.",
    roll,
  ),
  brewer: caller(
    "Brewer",
    "kitchen",
    { detail: "apron", top: "#a67133", style: "short" },
    (visit) =>
      visit.supper
        ? "The first barrel goes to Five Seats. Save a little of your bread for the last drop."
        : "Ask Pip what’s in the pot. I’ve got a jug here to go with it.",
    crock,
  ),
  dyer: caller(
    "Dyer",
    "tailor",
    { detail: "scarf", top: "#8a596e", trim: "#82b2be", style: "long" },
    "The blue lining’s still damp. If you see drops on the stones, they lead back to Thimble.",
    carton((g) => g.SKY[4]),
  ),
  beekeeper: caller(
    "Beekeeper",
    "garden",
    { detail: "belt", style: "hood", top: "#b28b44" },
    "One of the bees took the same way home as me. She’s waiting by the door at the Glasshouse.",
    crock,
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
