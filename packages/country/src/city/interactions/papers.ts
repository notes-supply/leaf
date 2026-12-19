import { along, plan } from "../plan.ts";
import { activity, near, offset, over, target } from "./kind.ts";

export const papers = activity({
  building({ add }, inside) {
    for (let floor = 0; floor < inside.floors; floor++) {
      const p = plan(inside, floor);
      for (const fixture of p.fittings) {
        const printed = fixture.kind.print;
        if (!printed) continue;
        const at = { x: inside.x * 16 + along(p, fixture.x + fixture.w / 2), y: inside.y * 16 + fixture.y + fixture.h };
        add(
          target(at, {
            action: "read",
            label: printed.label,
            caption: "Read",
            inside,
            floor,
            above: offset(at, 0, -12),
            glyph: offset(at, 0, -39),
            hit: over(at, fixture.w / 2 + 2, fixture.h + 29),
            priority: -2,
            score: (w) => near(at, w.body, 68),
            use: () => ({ who: printed.title, text: "", object: true, focused: true, reading: printed.id }),
          }),
        );
      }
    }
  },
});
