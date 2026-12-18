import { type Bench, isBench, teachers } from "@sequoia-leaf/core/places.ts";
import { beasts, canTeach, lessonKey, patterns, products, showSample, specimens } from "@sequoia-leaf/factory/field.ts";

import type { Walk } from "../walk.ts";
import { activity, type Choice, type Line } from "./kind.ts";

const catalogue = (bench: Bench): Choice => ({ label: "View sketches", link: { id: "sketches", value: bench } });

/** The maker sees only samples the visitor owns and which fit the work
 * done here. Reading the drawings and showing a sample are separate. */
function inspect(w: Walk, bench: Bench, who: string): Line {
  const teacher = teachers[bench];
  const offers: Choice[] = [];
  let familiar = false;
  for (const specimen of beasts) {
    if (!w.book.samples[specimen] || !products.some((p) => patterns[p].sample === specimen && canTeach(bench, p)))
      continue;
    if (w.book.notes?.includes(lessonKey(bench, specimen))) {
      familiar = true;
      continue;
    }
    const name = specimens[specimen].sample;
    offers.push({
      label: name,
      specimen,
      select: (at, now) => {
        const f = at.fighter;
        if (
          !f ||
          at.car?.driving ||
          f.place ||
          f.duelling ||
          f.strike > now ||
          f.step > now ||
          at.conversation?.bench !== bench
        )
          return;
        if (!showSample(f.book, bench, specimen)) return;
        f.revision++;
        f.tell("lesson", name + " · Sketches sent to Research", now);
        const more = offers.length > 1;
        return {
          who,
          focused: true,
          text: teacher.sent,
          offers: more
            ? [catalogue(bench), { label: "Show another", select: () => inspect(at, bench, who) }]
            : [catalogue(bench)],
        };
      },
    });
  }
  if (!offers.length)
    return {
      who,
      focused: true,
      text: familiar
        ? "I’ve drawn everything you brought. Come and see me when you find something new."
        : "The paths with green flags are a good place to look. Bring back a sample and I’ll sketch what you can make.",
      offers: [catalogue(bench), { label: "Hunting trails", link: { id: "trails" } }],
    };
  return { who, focused: true, text: teacher.offer, offers };
}

export const sketches = activity({
  offer: ({ bench }, w, { who }) =>
    bench ? { label: "Show samples", select: () => inspect(w, bench, who) } : undefined,
  service: { id: "sketches", open: ({ value }, pages) => (isBench(value) ? () => pages.pack(value) : null) },
});
