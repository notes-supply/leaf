/** Keep the test in sight while Leaf runs the long measure. The card becomes
 * a miniature of the actual Factory as soon as the answer lands. */
import * as F from "@sequoia-leaf/factory";
import { amount, el, lessMotion, pic, replay } from "@sequoia-leaf/kit/dom.ts";
import { perMinute } from "@sequoia-leaf/kit/say.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { factoryOf } from "../art/factory.ts";
import type { Art } from "../art/index.ts";
import { yardSfx } from "../sound.ts";
import { S } from "../state.ts";
import { button } from "../ui/parts.ts";

export function finish(
  life: Scope,
  art: Art,
  plan: F.Design,
  done: (place?: number) => void,
  resume: (d: F.Design | null) => void,
) {
  const icon = el("span", "ws-mini");
  const label = el("b", "", { role: "status", text: "Measuring your line…" });
  const result = el("div", "ws-result", {}, label);
  const edit = button("wood sm", ["Edit"], () => resume(current()));
  const acts = el(
    "div",
    "ws-next",
    {},
    button("wood sm", ["Designs"], () => done()),
  );
  const panel = el("div", "ws-finish k-shelf", {}, icon, result, acts);
  function current() {
    const d = F.designOf(S.home, plan.id);
    return d && F.designMark(d) === F.designMark(plan) ? d : null;
  }
  let frame = 0;
  let outs: F.Item[] = [];
  let ready = false;
  function show() {
    const next = lessMotion() ? 0 : frame++ % 4;
    icon.replaceChildren(pic(factoryOf(art.item, outs, ready ? "work" : "wait", next).c));
  }
  show();
  const off = life.every(250, tick, "workshop");
  function tick(): void {
    if (ready) {
      if (!lessMotion()) show();
      return;
    }
    const d = current();
    if (d && F.isMeasuring(d)) return;
    const why = d && F.boxWhy(d);
    if (!d || why) {
      label.textContent = why ?? "The save didn’t go through. Your line is still here.";
      acts.append(edit);
      off();
      return;
    }
    ready = true;
    const reading = F.designReading(d);
    outs = reading.outs.map((o) => o.item);
    show();
    label.textContent = "Ready to place";
    result.append(
      ...reading.outs.map(({ item, a }) =>
        el("span", "ws-yield", {}, pic(art.item(item)), perMinute(a, F.ITEM_INFO[item]?.many)),
      ),
    );
    acts.append(
      edit,
      button("sm", ["Place", amount("coin", F.designPrice(d))], () => done(d.id)),
    );
    if (!lessMotion()) replay(icon, "ws-first");
    yardSfx.arrive(3);
  }
  return panel;
}
