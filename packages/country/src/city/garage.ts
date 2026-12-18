import { teacherAt, workshop } from "@sequoia-leaf/core/places.ts";
import { patterns, type VehicleId, vehicles } from "@sequoia-leaf/factory/field.ts";

import { apron, FINISHES, type Key, mechanic, motor } from "./buggy.ts";
import type { Line } from "./neighbours.ts";
import type { Walk } from "./walk.ts";

/** Leaf reads the garage ledger on demand. A traveller can own any number of
 * finished vehicles. Only the one out on the road has a parking space. */
export type Workshop = (reply: (delivered: readonly VehicleId[] | null) => void) => void;
const teacher = teacherAt(workshop.id);
const says = (text: string, replies?: Line["replies"]): Line => ({
  who: mechanic,
  text,
  ...(teacher ? { bench: teacher } : {}),
  ...(replies?.length ? { replies } : {}),
});
const instructions =
  "Use W to go, S to brake or reverse, and A and D to steer. Or drag towards the road. Park to get out.";
const help: [string, () => Line] = ["How do I drive?", () => says(instructions)];
function rollOut(w: Walk, key: Key): Line {
  if (!w.keys.some((k) => k.model === key.model)) w.keys.push(key);
  w.car = motor(apron(key.model, key.paint));
  return {
    ...says("There’s your " + key.paint + " " + patterns[key.model].name + ". I left the key in.", [help]),
    ride: true,
  };
}
function colour(w: Walk, model: VehicleId): Line {
  return {
    ...says(
      patterns[model].vehicle.words.ready,
      FINISHES.map((paint) => [paint, () => rollOut(w, { model, paint })]),
    ),
    paints: true,
    model,
  };
}
function ledger(w: Walk, delivered: readonly VehicleId[]): Line {
  const fresh = delivered.filter((model) => !w.keys.some((k) => k.model === model));
  const options: [string, () => Line][] = [];
  for (const key of w.keys) options.push(["Bring out " + patterns[key.model].name, () => rollOut(w, key)]);
  for (const id of fresh) {
    const p = patterns[id];
    options.push([fresh.length === 1 && !w.keys.length ? p.vehicle.words.fit : "Fit " + p.name, () => colour(w, id)]);
  }
  if (!options.length) {
    const first = vehicles.toSorted((a, b) => patterns[a].tier - patterns[b].tier)[0];
    if (!first) return says("I haven’t had any deliveries yet.");
    const p = patterns[first];
    return says(
      "Study the " + p.name + " in Tier " + p.tier + " and send one to your depot. I’ll have the paint ready.",
    );
  }
  if (w.keys.length) options.push(help);
  return says(
    fresh.length
      ? "Your delivery’s here. Shall we get you on the road?"
      : "I’ve got your keys here. Which one’s coming out today?",
    options,
  );
}
export function atGarage(w: Walk): Line {
  if (!w.workshop) return ledger(w, []);
  const wait = says("Let me check the delivery book.");
  w.workshop((models) => {
    if (w.conversation !== wait) return;
    w.conversation =
      models || w.keys.length ? ledger(w, models ?? []) : says("I can’t find my book. Try me again in a moment.");
  });
  return wait;
}
