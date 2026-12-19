import { along, plan } from "../plan.ts";
import { activity, type Line, offset, over, target } from "./kind.ts";

/** Each rope sounds on its own. The old well answers the complete change.
 * An unfinished melody belongs to this conversation, never to the shop. */
const change = [0, 7, 3, 0];
const ropes = [
  ["Long rope", 0],
  ["Short rope", 7],
  ["Red rope", 3],
] as const;
export const bells = activity({
  building({ add }, inside) {
    for (let floor = 0; floor < inside.floors; floor++) {
      const p = plan(inside, floor);
      for (const fixture of p.fittings) {
        if (fixture.kind.interaction !== "bells") continue;
        const at = { x: inside.x * 16 + along(p, fixture.x + fixture.w / 2), y: inside.y * 16 + fixture.y + fixture.h };
        add(
          target(at, {
            action: "ring",
            label: "Ring the bells",
            caption: "Ring",
            inside,
            floor,
            above: offset(at, 0, -38),
            hit: over(at, fixture.w / 2, fixture.h + 20),
            priority: -1,
            use({ visit }) {
              const play = (played: number[]): Line => {
                const complete = played.length === change.length && played.every((n, i) => n === change[i]);
                const line: Line = {
                  who: "Bell ropes",
                  object: true,
                  text: complete
                    ? "Across the rooftops, the old well sings back."
                    : played.length === 4
                      ? "Three ropes sway. Not a sound from the well. Try long, short, red, long."
                      : played.length
                        ? played.map((n) => (n === 7 ? "High" : n === 0 ? "Low" : "Middle")).join("  ·  ")
                        : "The knot in the long rope is worn smooth. Four pulls, starting and ending here.",
                  notes: played.slice(-1),
                  offers: ropes.map(([label, n]) => ({
                    label,
                    select: () => play(played.length === 4 ? [n] : [...played, n]),
                  })),
                };
                if (complete) visit.tune = true;
                return line;
              };
              return play([]);
            },
          }),
        );
      }
    }
  },
});
