/**
 * The people of the Grove's banners, kept by banner, since several may be open at once: each one
 * drawn from a member's skin as the town draws its walkers, in a look of their own at once and in
 * their own skin once it has come (`load`, which the scene does). A banner whose headliner the set
 * draws has nobody here: its picture is the raid's figure.
 */
import { bake, type Body, lookFor, paintSkin } from "@sequoia-leaf/kit/skin.ts";

/** A banner's person: the member, and their figure as drawn now. */
export interface Face {
  readonly id: string;
  body: Body;
}

export interface Faces {
  /** Leaf has said who a banner's person is: drawn at once, and their skin asked for if they are new to it. */
  meet(banner: string, who: { readonly id: string; readonly name: string }): void;
  /** A banner's person, or null for a banner with nobody kept. */
  readonly of: (banner: string) => Face | null;
  /** The figure a prize is drawn as when it is a banner's person (`headliner:<banner>`); null for any other prize. */
  readonly bodyOf: (prize: string) => Body | null;
}

const HEADLINER = "headliner:";

/** The Grove's people, each new one's own skin loaded by `load`, which draws them again once it has come. */
export function makeFaces(load: (face: Face) => void): Faces {
  const kept = new Map<string, Face>();
  const of = (banner: string): Face | null => kept.get(banner) ?? null;
  return {
    meet(banner, who) {
      if (kept.get(banner)?.id === who.id) return;
      const face = { id: who.id, body: bake(paintSkin(lookFor(who.name))) };
      kept.set(banner, face);
      load(face);
    },
    of,
    bodyOf: (prize) => (prize.startsWith(HEADLINER) ? (of(prize.slice(HEADLINER.length))?.body ?? null) : null),
  };
}
