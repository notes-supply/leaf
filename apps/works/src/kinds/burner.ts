import { BURNS, type Fuel, MINUTE } from "@sequoia-leaf/factory";
import type { Row } from "@sequoia-leaf/kit/card.ts";
import { perMinute } from "@sequoia-leaf/kit/say.ts";

import type { MachinePrint } from "../ui/cards.ts";
import { itemRef } from "../ui/refs.ts";

export const burnRate = (f: Fuel | null, clock: number): string => perMinute(f ? (MINUTE / f.ticks) * clock : 0);

/** One rate per fuel, in the order the burner takes them. */
export function fuelRows({ kind, clock }: MachinePrint, label: string): Row[] {
  const fuels = BURNS[kind]?.fuels ?? [];
  const things = fuels.map((f) => ({ ref: itemRef(f.fuel), note: burnRate(f, clock) }));
  return [{ label, things }];
}
