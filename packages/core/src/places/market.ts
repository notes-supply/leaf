import type { Colours } from "../craft.ts";
import { basket, bookBag, type Bundle, crock, greens, loaves, roll } from "./bundles.ts";
import type { Look } from "./kind.ts";

export interface Hawker {
  names: readonly [string, ...string[]];
  look: Look;
  stripe(p: Colours): string;
  goods: readonly [Bundle, Bundle];
  line: string;
  ask: string;
  answer: string;
}

const apples = basket((g) => {
  for (const [x, y] of [
    [-3, -6],
    [2, -6],
    [0, -9],
  ] as const) {
    g.oval(x, y, 3, 3, g.BARK[0]);
    g.oval(x, y, 2, 2, g.CORAL);
    g.rect(x - 1, y - 1, 1, 1, g.GOLD[2]);
    g.rect(x, y - 3, 2, 1, g.GREEN[4]);
  }
});
const honey: Bundle = (g) => {
  g.rect(-4, -7, 8, 7, g.BARK[0]);
  g.rect(-3, -8, 6, 9, g.BARK[0]);
  g.rect(-3, -6, 6, 6, g.GOLD[0]);
  g.rect(-3, -5, 6, 2, g.GOLD[1]);
  g.rect(-2, -6, 1, 4, g.GOLD[2]);
  g.rect(-4, -8, 8, 2, g.PAPER[2]);
  g.rect(-3, -9, 6, 1, g.PAPER[0]);
  g.rect(-1, -5, 3, 3, g.PAPER[1]);
  g.rect(0, -4, 1, 1, g.BARK[2]);
};

export const hawkers: readonly Hawker[] = [
  {
    names: ["Hettie", "Bo", "Willow"],
    look: { top: "#965240", trim: "#f8e6bd", detail: "apron", hair: "#542a1f", style: "cap" },
    stripe: (p) => p.CORAL,
    goods: [loaves, honey],
    line: "That little loaf on the end’s for the first driver up the hill.",
    ask: "Who got here first?",
    answer: "The post crab. Three mornings running. He takes it sideways through the door.",
  },
  {
    names: ["Tansy", "Lo", "Eben"],
    look: { top: "#3b7340", trim: "#ffd98a", detail: "scarf", hair: "#a35d3b", style: "long" },
    stripe: (p) => p.GREEN[3],
    goods: [greens, apples],
    line: "I’ll swap you a cooking apple for a good recipe.",
    ask: "What do you make with them?",
    answer: "Slice them thin and bake them under bread. It keeps the crust from burning.",
  },
  {
    names: ["Olin", "Mars", "Blue"],
    look: { top: "#2f5884", trim: "#e6cf9c", detail: "apron", hair: "#3b1f19", style: "short", glasses: true },
    stripe: (p) => p.WATER[2],
    goods: [crock, crock],
    line: "Hold a cup to your ear. Hear the carts?",
    ask: "How do you do that?",
    answer: "I set up beside the road.",
  },
  {
    names: ["Penn", "Cass", "Pip"],
    look: { top: "#634467", trim: "#f5b95e", detail: "buttons", hair: "#d49045", style: "short" },
    stripe: (p) => p.SKY[4],
    goods: [bookBag, roll],
    line: "Old maps on the left. Nearly right ones on the right.",
    ask: "Nearly right?",
    answer: "By the time I get back with the ink, someone’s put up another house.",
  },
  {
    names: ["Vi", "Juno", "Asa"],
    look: { top: "#8a4a30", trim: "#ffd98a", detail: "belt", hair: "#542a1f", style: "hood" },
    stripe: (p) => p.GOLD[0],
    goods: [honey, apples],
    line: "This batch tastes of pine. My bees found a clearing by the bend.",
    ask: "How do you find the hive?",
    answer: "Walk until you hear them. Then stand very still. They'll tell you which way to look.",
  },
];

export const booths = hawkers.flatMap((seller) => [false, true].map((angled) => ({ seller, angled })));
