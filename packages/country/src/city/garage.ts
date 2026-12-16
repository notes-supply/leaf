import { apron, type Finish, finish, FINISHES, mechanic, motor } from "./buggy.ts";
import type { Line } from "./neighbours.ts";
import type { Walk } from "./walk.ts";

/** Leaf reads the yard or an existing key. A choice in Winnie's conversation is the only way to build. */
export type Job = "key" | "plans" | Finish;
export type Answer = "plans" | "locked" | "retry" | Finish;
export type Workshop = (job: Job, done: (answer: Answer) => void) => void;
const says = (text: string, replies?: Line["replies"]): Line => ({
  who: mechanic,
  text,
  ...(replies ? { replies } : {}),
});
const instructions =
  "Use W to go, S to brake or reverse, and A and D to steer. Or drag towards the road. Park to get out.";
const locked = () =>
  says(
    "I build buggies for the ridge crew. Finish Sleepers for the ridge in Tier 7 and I’ll have a kit ready for you.",
  );
const ready = (paint: Finish) => ({
  ...says("There’s your " + paint + " buggy. The keys are in it.", [["How do I drive?", () => says(instructions)]]),
  ride: true,
});

export function collect(w: Walk, workshop: Workshop): void {
  w.workshop = workshop;
  workshop("key", (key) => {
    if (finish(key) && !w.car) w.car = motor(apron(key));
  });
}

function ask(w: Walk, job: "plans" | Finish): Line {
  const wait = says(job === "plans" ? "Let me find the ridge plans." : "One last turn of the wrench…");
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
  return says("The ridge crew left you a chassis and a crate of parts. Want to build your buggy?", [
    [
      "Fit the engine",
      () => ({
        ...says(
          "All four wheels turn. Pick a colour and I’ll hand you the keys.",
          FINISHES.map((paint) => [paint, () => ask(w, paint)]),
        ),
        paints: true,
      }),
    ],
    ["How do I drive?", () => says(instructions)],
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
