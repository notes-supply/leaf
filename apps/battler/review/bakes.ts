/**
 * Every figure of the stump as it is baked, a line each (`?sheet=bakes` leaves them in `window.bakes`):
 * a digest of each of its pictures, facing either way, and the numbers kept beside them. A change to
 * how figures are baked that should not change them is run before and after, and the two compared.
 */
import { type Frames, framesOf } from "@sequoia-leaf/figures/sprites.ts";
import { must } from "@sequoia-leaf/kit/util.ts";
import { everyFigure } from "@sequoia-leaf/raid/content/catalog.ts";
import { SUMMON_IDS, TROUBLE_IDS, type UnitKind } from "@sequoia-leaf/raid/content/figures.ts";
import { hasTrueForm } from "@sequoia-leaf/raid/content/graid.ts";
import type { Form } from "@sequoia-leaf/raid/fight/types.ts";

/** A picture's size and a digest of its every byte. */
function digest(c: HTMLCanvasElement): string {
  const bytes = must(c.getContext("2d"), "2d context").getImageData(0, 0, c.width, c.height).data;
  let h = 2166136261;
  for (const byte of bytes) h = Math.imul(h ^ byte, 16777619);
  return `${c.width}x${c.height}:${(h >>> 0).toString(16)}`;
}

function line(f: Frames): string {
  const pics = [
    ...f.idle,
    f.cast,
    f.fallen,
    f.flash,
    f.hurt,
    f.dark,
    ...Object.values(f.beats),
    ...(f.peck ? [f.peck] : []),
  ];
  const kept = [f.w, f.h, f.ax, f.ay, f.tall, f.castTall, f.wide, f.head, f.room, f.flies, f.carries];
  return `${pics.map(digest).join(" ")} ${kept.join(" ")} ${JSON.stringify(f.grips)}`;
}

export function bakes(): string {
  const kinds: readonly UnitKind[] = [...everyFigure(), ...SUMMON_IDS, ...TROUBLE_IDS];
  const forms = (kind: UnitKind): readonly Form[] => (hasTrueForm(kind) ? ["plain", "true"] : ["plain"]);
  return kinds
    .flatMap((kind) =>
      forms(kind).flatMap((form) =>
        [false, true].map((left) => `${kind} ${form} ${left ? "left" : "right"} ${line(framesOf(kind, left, form))}`),
      ),
    )
    .join("\n");
}
