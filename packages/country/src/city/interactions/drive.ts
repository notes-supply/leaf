import { frontOf, teacherAt, workshop } from "@sequoia-leaf/core/places.ts";
import { patterns, type VehicleId, vehicles as models } from "@sequoia-leaf/factory/field.ts";

import { apron, BAY, facing, FINISHES, type Key, mechanic, type Motor, motor } from "../buggy.ts";
import type { Walk } from "../walk.ts";
import { activity, distance, type Line, offset, over, target } from "./kind.ts";

/** Leaf reads the garage ledger on demand. A traveller can own any number of
 * finished vehicles. Only the one out on the road has a parking space. */
export type Workshop = (reply: (delivered: readonly VehicleId[] | null) => void) => void;
const says = (text: string, replies?: Line["replies"]): Line => ({
  who: mechanic,
  text,
  ...(replies?.length ? { replies } : {}),
});
const instructions =
  "Use W to go, S to brake or reverse, and A and D to steer. Or drag towards the road. Park to get out.";
const help: [string, () => Line] = ["How do I drive?", () => says(instructions)];
function rollOut(w: Walk, key: Key): Line {
  if (!w.keys.some((k) => k.model === key.model)) w.keys.push(key);
  w.car = motor(apron(key.model, key.paint));
  return {
    ...says("There’s your " + key.paint + " " + patterns[key.model].name + ". I left the key in."),
    offers: [
      {
        label: "Drive " + patterns[key.model].name,
        select: (v) => {
          if (v.car) v.act(ignition(v.car));
        },
      },
      { label: help[0], select: help[1] },
    ],
  };
}
function colour(w: Walk, model: VehicleId): Line {
  return {
    ...says(patterns[model].vehicle.words.ready),
    focused: true,
    offers: FINISHES.map((paint) => ({
      label: paint,
      preview: { model, paint },
      select: () => rollOut(w, { model, paint }),
    })),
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
    const first = models.toSorted((a, b) => patterns[a].tier - patterns[b].tier)[0];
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
function atGarage(w: Walk): Line {
  if (!w.workshop) return ledger(w, []);
  const wait = says("Let me check the delivery book.");
  w.workshop((models) => {
    w.resume(
      wait,
      models || w.keys.length ? ledger(w, models ?? []) : says("I can’t find my book. Try me again in a moment."),
    );
  });
  return wait;
}

export const garage = activity({
  prepare({ streets, add }) {
    if (!streets.lots.some((l) => frontOf(l.use).bay)) return;
    add(
      target(BAY, {
        action: "garage",
        label: "Talk to " + mechanic,
        name: workshop.name,
        address: workshop.id,
        kerb: offset(BAY, 0, 42),
        bench: teacherAt(workshop.id),
        trader: { who: mechanic, at: offset(BAY, -23, 3) },
        hit: over(BAY, 48, 76, 9),
        priority: 5,
        use: atGarage,
      }),
    );
  },
});

export function ignition(car: Motor) {
  return target(car, {
    action: "ride",
    caption: "Drive",
    label: "Drive " + patterns[car.model].name,
    destination: { x: car.x, y: car.y },
    priority: -1,
    hit: over(car, 21, 23, 12),
    arrived: (w) => w.car === car && distance(w.body, car) < 29,
    use: (w) => {
      w.stop();
      car.driving = true;
      w.body.put(car.x, car.y);
      w.body.way = facing(car.angle);
    },
  });
}
export const vehicles = activity({
  moving(w) {
    const c = w.car;
    if (!c) return null;
    if (c.driving) {
      const gate = !c.speed && !w.drive.goal ? w.gateNearby() : undefined;
      const caption = w.drive.parking ? "Braking…" : "Park";
      return target(c, {
        action: "park",
        label: gate ? "Park at " + gate.name : caption,
        caption,
        score: () => 0,
        immediate: true,
        hit: over(c, 21, 23, 12),
        use: (v) => v.drive.park(),
      });
    }
    // A parked vehicle doesn't move between frames. Reuse its target.
    const before = parked.get(c);
    if (before && before.x === c.x && before.y === c.y) return before;
    const p = ignition(c);
    parked.set(c, p);
    return p;
  },
});
const parked = new WeakMap<Motor, ReturnType<typeof ignition>>();
