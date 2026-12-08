import { bake, type Body, lookFor, paintSkin } from "@sequoia-leaf/kit/skin.ts";

export interface Face {
  readonly id: string;
  body: Body;
}

export interface Faces {
  meet(banner: string, who: { readonly id: string; readonly name: string }): void;
  readonly of: (banner: string) => Face | null;
  readonly bodyOf: (prize: string) => Body | null;
}

const HEADLINER = "headliner:";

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
