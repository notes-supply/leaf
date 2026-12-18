import { teacherAt, workshop } from "@sequoia-leaf/core/places.ts";

import { apron, type Finish, finish, FINISHES, mechanic, motor } from "./buggy.ts";
import type { Line } from "./neighbours.ts";
import type { Walk } from "./walk.ts";

/** Leaf reads the yard or an existing key. A choice in Winnie's conversation is the only way to build. */
export type Job = "plans" | Finish;
export type Answer = "plans" | "locked" | "retry" | Finish;
export type Workshop = (job: Job, done: (answer: Answer) => void) => void;
const teacher = teacherAt(workshop.id);
const advice = teacher ? { bench: teacher } : {};
const says = (text: string, replies?: Line["replies"]): Line => ({
  who: mechanic,
  ...advice,
  text,
  ...(replies ? { replies } : {}),
});
const instructions =
  "Use W to go, S to brake or reverse, and A and D to steer. Or drag towards the road. Park to get out.";
const locked = () =>
  says(
    "I can show you what a bell heart does under the bonnet. Study the Ridge buggy in Tier 7 and send one to your depot. I’ll have the paint ready.",
  );
const ready = (paint: Finish) => ({
  ...says("There’s your " + paint + " buggy. The keys are in it.", [["How do I drive?", () => says(instructions)]]),
  ride: true,
});

function ask(w: Walk, job: "plans" | Finish): Line {
  const wait = says(job === "plans" ? "Let me check the delivery book." : "One last turn of the wrench…");
  if (!w.workshop) return locked();
  w.workshop(job, (answer) => {
    if (finish(answer) && !w.car) w.car = motor(apron(answer));
    if (w.conversation !== wait) return;
    w.conversation = finish(answer)
      ? ready(answer)
      : answer === "plans"
        ? kit(w)
        : answer === "locked"
          ? locked()
          : says("I can’t find my book. Try me again in a moment.");
  });
  return wait;
}

function kit(w: Walk): Line {
  return says("Your chassis made it here in one piece. Shall we fire it up?", [
    [
      "Fit the engine",
      () => ({
        ...says(
          "Engine’s in. Pick your paint.",
          FINISHES.map((paint) => [paint, () => ask(w, paint)]),
        ),
        paints: true,
      }),
    ],
  ]);
}

export function atGarage(w: Walk): Line {
  const car = w.car;
  if (!car) return ask(w, "plans");
  return says("Still got the mud from the ridge on those tyres?", [
    [
      "Bring my buggy round",
      () => {
        w.car = motor(apron(car.paint));
        return ready(car.paint);
      },
    ],
    ["How do I drive?", () => says(instructions)],
  ]);
}
