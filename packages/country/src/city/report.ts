import type { Dir } from "@sequoia-leaf/core/poses.ts";
import type { FieldBook } from "@sequoia-leaf/factory/field.ts";
import type { Point } from "@sequoia-leaf/world";
import type { Store } from "@sequoia-leaf/world/city";

import type { Key, Motor, Parking, Wheels } from "./buggy.ts";
import type { Dressed, FieldState } from "./combat.ts";
import type { Pause } from "./errands.ts";
import type { Dialogue, Response } from "./interactions/kind.ts";
import type { Hat } from "./neighbours.ts";
import type { Clearing, Gate } from "./range.ts";
import type { Walk } from "./walk.ts";

/** Other people see a figure. The conversation and the trip belong to the person taking it. */
export interface Visitor extends Point {
  player: string;
  seed: number;
  way: Dir;
  pose: number;
  driving?: Wheels;
  gear?: Dressed;
  hat: Hat | null;
}

export type Spoken = Omit<Dialogue, "choices"> & { choices: readonly Response[] };
export function spoken(line: Dialogue | null): Spoken | null {
  if (!line) return null;
  const { choices, ...words } = line;
  return {
    ...words,
    choices: choices.map(({ label, preview, specimen, towards, link }): Response => {
      const prompt: Response = { label };
      if (preview) prompt.preview = preview;
      if (specimen) prompt.specimen = specimen;
      if (towards) prompt.towards = towards;
      if (link) prompt.link = link;
      return prompt;
    }),
  };
}

export interface StreetState extends Point {
  seq: number;
  field?: FieldState;
  book?: FieldBook;
  places?: readonly Clearing[];
  gates?: readonly Gate[];
  held?: readonly number[];
  outlying?: readonly number[];
  floor: number;
  room: Store | null;
  way: Dir;
  stopped: boolean;
  goal: Point | null;
  seat: Point | null;
  car?: Motor;
  keys?: readonly Key[];
  movingAt?: number;
  parked?: readonly Parking[];
  stage: number;
  hat: Hat | null;
  tune: boolean;
  supper: boolean;
  hall: boolean;
  line: Spoken | null;
  pauses?: readonly Pause[] | undefined;
  others: readonly Visitor[];
}
export function report(
  w: Walk,
  seq: number,
  hall: boolean,
  others: readonly Visitor[],
  since = 0,
  now = 0,
): StreetState {
  const { body, visit } = w;
  return {
    seq,
    x: body.x,
    y: body.y,
    way: body.way,
    stopped: w.car?.driving ? w.car.speed === 0 : body.standing,
    ...(w.car ? { car: w.car } : {}),
    ...(w.car?.speed ? { movingAt: now } : {}),
    ...(w.parked.length ? { parked: w.parked } : {}),
    goal: w.car?.driving ? w.drive.goal : body.goingTo,
    seat: w.seat ? { x: w.seat.x, y: w.seat.y } : null,
    room: w.room?.use ?? null,
    floor: w.floor,
    stage: w.streets.stage,
    hat: visit.hat,
    tune: visit.tune,
    supper: visit.supper,
    hall,
    line: spoken(w.conversation),
    pauses: w.streets.pauses.changes(since),
    others,
  };
}
