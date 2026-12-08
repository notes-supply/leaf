import type { Spot } from "@sequoia-leaf/raid";
import type { FigureId } from "@sequoia-leaf/raid/content/figures.ts";

export type Life =
  { is: "here"; spot: Spot } | { is: "loose" } | { is: "going"; to: "merge" | "stall"; hopping: boolean };

export type LifeEvent = { e: "placed"; spot: Spot } | { e: "spoken"; to: "merge" | "stall" } | { e: "last hop" };

export function lifeAfter(life: Life, ev: LifeEvent): Life {
  switch (ev.e) {
    case "placed":
      return { is: "here", spot: ev.spot };
    case "spoken":
      return life.is === "going" ? life : { is: "going", to: ev.to, hopping: false };
    case "last hop":
      return life.is === "going" ? { ...life, hopping: true } : life;
  }
}

export const placeOf = (life: Life): Spot | null => (life.is === "here" ? life.spot : null);
export const goneOnLanding = (life: Life): boolean => life.is === "going" && life.hopping;
export const fadingOf = (life: Life): boolean => life.is === "going" && life.to === "stall";

export function outOfStep(
  pawns: Iterable<readonly [number, { readonly kind: FigureId; readonly life: Life }]>,
  pieces: Iterable<{ readonly id: number; readonly kind: FigureId }>,
): number[] {
  const kinds = new Map([...pieces].map((p) => [p.id, p.kind]));
  return [...pawns].flatMap(([id, p]) => {
    const kind = kinds.get(id);
    return (kind === undefined && p.life.is !== "going") || (kind !== undefined && kind !== p.kind) ? [id] : [];
  });
}
