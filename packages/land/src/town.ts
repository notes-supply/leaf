/**
 * The towns' looks, as data: the metropolis in the middle of the region, a square and what stands
 * round it, a small stand-in for a much larger town; and each smaller town's stand-in, smaller still. `THINGS` says of each sort of thing
 * what a character needs to know of it: how much of it is solid, what light it gives, and how it
 * answers a touch. A page finds each picture by the thing's name.
 */

/** Its foot is in tiles from the town's middle. */
export interface Prop {
  readonly is: "hall" | "house" | "shed" | "lamp" | "crates" | "well" | "gnome" | "sign";
  readonly x: number;
  readonly y: number;
  /** A house's roof, a gnome's hat. */
  readonly look?: number;
}

/** A light: where its middle is from the thing's foot, in pixels of the art (up is below zero), how far it reaches and how strong it is (0 to 1). */
export interface Lit {
  readonly x: number;
  readonly y: number;
  readonly reach: number;
  readonly power: number;
}

/** As the page names them (`apps/page/src/sound.ts`). */
export type TouchSound = "knock" | "clank" | "pluck" | "plop" | "talk";

export interface Thing {
  /**
   * How much of it is solid: so many pixels wide about its foot, and so many deep from its foot
   * line upward. A figure walks behind the rest of it (a roof, a lantern), never through this.
   */
  readonly foot: readonly [wide: number, deep: number];
  /** The lights it gives; one list for each of its looks where they differ. */
  readonly lights: readonly (readonly Lit[])[];
  /** Touched, it hops; otherwise it shivers. A building does neither: its lights flare. */
  readonly answers: "hops" | "shivers" | "flares";
  readonly sound: TouchSound;
  readonly notices?: boolean;
}

const window = (x: number): Lit => ({ x, y: -14, reach: 20, power: 0.7 });

export const THINGS: Readonly<Record<Prop["is"], Thing>> = {
  // Its open door with the light of the place coming out, and its window.
  hall: {
    foot: [48, 14],
    lights: [
      [
        { x: 0, y: -8, reach: 40, power: 0.9 },
        { x: -16, y: -17, reach: 18, power: 0.6 },
      ],
    ],
    answers: "flares",
    sound: "knock",
  },
  // A house's window is on one side or the other, by its look.
  house: { foot: [36, 12], lights: [[window(10)], [window(-14)], [window(10)]], answers: "flares", sound: "knock" },
  shed: { foot: [14, 8], lights: [[{ x: -3, y: -10, reach: 18, power: 0.7 }]], answers: "flares", sound: "knock" },
  lamp: { foot: [4, 4], lights: [[{ x: 0, y: -18, reach: 38, power: 0.88 }]], answers: "shivers", sound: "pluck" },
  crates: { foot: [28, 10], lights: [], answers: "shivers", sound: "knock" },
  well: { foot: [20, 9], lights: [], answers: "shivers", sound: "plop" },
  sign: { foot: [6, 4], lights: [], answers: "shivers", sound: "clank" },
  gnome: { foot: [6, 4], lights: [], answers: "hops", sound: "talk", notices: true },
};

/** By its look. */
export const lightsOf = (prop: Pick<Prop, "is" | "look">): readonly Lit[] => {
  const lights = THINGS[prop.is].lights;
  return lights[(prop.look ?? 0) % Math.max(1, lights.length)] ?? [];
};

/** The metropolis: its square, and what stands round it. */
export const TOWN = {
  /** Tiles. */
  square: [12, 8],
  props: [
    { is: "hall", x: 0, y: -8.5 },
    { is: "house", x: -9, y: -9, look: 0 },
    { is: "house", x: 9.5, y: -9.5, look: 1 },
    { is: "house", x: -15.5, y: -2, look: 2 },
    { is: "house", x: 16, y: -3.5, look: 0 },
    { is: "house", x: -14, y: 7.5, look: 1 },
    { is: "house", x: 15, y: 6, look: 2 },
    { is: "shed", x: -5.5, y: 11.5 },
    { is: "shed", x: 7, y: 11 },
    { is: "well", x: 3.5, y: 1.5 },
    { is: "sign", x: -3, y: 6.5 },
    { is: "crates", x: -8, y: -4.5 },
    { is: "crates", x: 8.5, y: -5 },
    { is: "lamp", x: -11.5, y: -6.5 },
    { is: "lamp", x: 11.5, y: -6.5 },
    { is: "lamp", x: -11.5, y: 7 },
    { is: "lamp", x: 11.5, y: 7 },
    { is: "lamp", x: -4, y: -6.8 },
    { is: "lamp", x: 4, y: -6.8 },
    { is: "gnome", x: -6.5, y: -3.5, look: 0 },
    { is: "gnome", x: 6, y: 4.5, look: 1 },
    { is: "gnome", x: 9.5, y: -3.8, look: 3 },
  ],
} as const satisfies TownLook;

/** Its square's half width and half height in tiles, and what stands round it. */
export interface TownLook {
  readonly square: readonly [number, number];
  readonly props: readonly Prop[];
}

/** A smaller town, as it stands in for now: a smaller square, and a few of the metropolis's pictures round it. */
export const SMALL_TOWN = {
  square: [7, 5],
  props: [
    { is: "house", x: -6, y: -6, look: 1 },
    { is: "house", x: 6.5, y: -6.5, look: 2 },
    { is: "shed", x: -9.5, y: 3 },
    { is: "well", x: 2, y: 1 },
    { is: "sign", x: -2, y: 5 },
    { is: "crates", x: 8.5, y: 2.5 },
    { is: "lamp", x: -7.5, y: -2 },
    { is: "lamp", x: 7.5, y: 5 },
  ],
} as const satisfies TownLook;
