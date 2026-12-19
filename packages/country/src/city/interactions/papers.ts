import { activity, near, offset, over, target } from "./kind.ts";

export const papers = activity({
  fitting({ add }, inside, floor, fixture, at) {
    const printed = fixture.kind.print;
    if (!printed) return;
    add(
      target(at, {
        action: "read",
        label: printed.label,
        caption: "Read",
        inside,
        floor,
        above: offset(at, 0, -30),
        glyph: offset(at, 0, -39),
        hit: over(at, fixture.w / 2 + 2, fixture.h + 29),
        priority: -2,
        score: (w) => near(at, w.body, 68),
        use: () => ({ who: printed.title, text: "", object: true, focused: true, reading: printed.id }),
      }),
    );
  },
});
