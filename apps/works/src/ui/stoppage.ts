/** A status describes this piece. Its links go to the actual neighbouring pieces, including
 * the first belt of a backed-up line. Each belt can have a different item on it. */
import {
  CHARGED,
  CRATE,
  direction,
  GROW_OF,
  isKind,
  isMaker,
  type Item,
  ITEM_INFO,
  JOINER,
  KIND_INFO,
  LEAPFROG,
  NONE,
  otherMouth,
  REACTOR,
  type Status,
  type Stoppage,
  STUDY,
  TUNNEL,
  type Yard,
} from "@sequoia-leaf/factory";
import type { Mention } from "@sequoia-leaf/kit/card.ts";
import { namedIn } from "@sequoia-leaf/kit/face.ts";

import type { Flow } from "./numbers.ts";
import { itemNames, itemRef, machineMention, tileRef } from "./refs.ts";

export interface Cause {
  readonly line: string;
  readonly mentions: readonly Mention[];
}

const list = new Intl.ListFormat("en-GB");
const many = (n: Item) => ITEM_INFO[n]?.many ?? "";

/** Qualify identical neighbours before making links. Two belts can even meet the same edge. */
export function neighbours(w: Yard, i: number, pieces: readonly number[]): Mention[] {
  const { step, w: width } = w.land;
  return pieces.flatMap((t) => {
    const k = w.kind[t] ?? NONE;
    if (!isKind(k)) return [];
    const name = machineMention(k).name;
    const ref = tileRef(t);
    if (w.kind[i] === TUNNEL && t === otherMouth(w, i))
      return [{ ref, name: (w.span[i] ?? 0) > 0 ? "far mouth" : "entrance" }];
    const same = pieces.filter((p) => w.kind[p] === k);
    // A blocked outlet can be named separately from its inlets. All can be belts.
    if (
      (w.kind[i] === CRATE || w.kind[i] === JOINER || w.kind[i] === TUNNEL) &&
      same.every((p) => step.includes(p - i))
    )
      return [{ ref, name: `${direction(step.indexOf(t - i))} ${name}` }];
    if (same.length === 1) return [{ ref, name }];
    if (same.every((p) => step.includes(p - i)))
      return [{ ref, name: `${name} to the ${direction(step.indexOf(t - i))}` }];
    if (same.length === 2) {
      const vertical = same.every((p) => p % width === t % width);
      const first = vertical ? Math.min(...same) : Math.min(...same.map((p) => p % width));
      const which = vertical ? (t === first ? "upper" : "lower") : t % width === first ? "left" : "right";
      return [{ ref, name: `${which} ${name}` }];
    }
    return [{ ref, name: `${name} ${same.indexOf(t) + 1}` }];
  });
}

export function causeAt(
  w: Yard,
  i: number,
  st: Status,
  flow: Flow | null,
  why: Stoppage,
  supply?: readonly Mention[],
): Cause {
  // The inlet and the outlet may both be belts. Keep the two names distinct
  // even when one appears in the status and the other in the outlet row.
  const near = why.side === "in" && supply ? supply : neighbours(w, i, why.pieces);
  const mentions = [...near, ...why.goods.flatMap(itemNames)];
  const links = list.format(near.map(({ name }, index) => (index === 0 ? name : "the " + name)));
  const check = links ? ` Check the ${links}.` : "";
  const goods = list.format(why.goods.map(many));
  if (why.side === "in") {
    // The purpose already names the missing folios, suppliers and research.
    if (w.kind[i] === STUDY) return { line: near.length ? "Waiting for a delivery." : "No line feeds it.", mentions };
    // The Grower's route names its suppliers, and the purpose gives the return share.
    const crop = GROW_OF[w.kind[i] ?? NONE];
    if (crop)
      return {
        line: why.goods.length === crop.takes.length ? "Both inputs are empty." : `Waiting for ${goods}.`,
        mentions,
      };
    // All the parts are already named as links just above the state.
    if (
      flow &&
      flow.parts.length > 1 &&
      why.goods.length === flow.parts.length &&
      flow.parts.every((p) => p.have === 0)
    )
      return {
        line:
          (flow.parts.length === 2 ? "Both inputs are empty." : `All ${flow.parts.length} inputs are empty.`) + check,
        mentions,
      };
    const line = isMaker(w.kind[i] ?? NONE) && st.spare === undefined ? `Waiting for ${goods}.` : st.line;
    return { line: line + check, mentions };
  }
  if (st.waitingOut !== undefined && near.length) {
    if (w.kind[i] === CHARGED.by) {
      const bars = CHARGED.bars.indexOf(st.waitingOut) + 1;
      const name = bars ? `${bars}-bar cell` : "flat cell";
      return { line: `No room for a ${name}.${check}`, mentions: [{ name, ref: itemRef(st.waitingOut) }, ...near] };
    }
    if (w.kind[i] === CRATE) return { line: `No room for ${goods} on the ${links}.`, mentions };
    const line = isMaker(w.kind[i] ?? NONE)
      ? `Made ${goods}. The\u00a0${links} ${near.length === 1 ? "has" : "have"} no room.`
      : `No room for ${goods}.${check}`;
    return { line, mentions };
  }
  // Keep the refusal's own explanation, e.g. a full, shut crate or a depot that refuses slag.
  if (why.unsold && near[0]) return { line: `The ${near[0].name} does not take ${goods}.`, mentions };
  if (w.kind[i] === REACTOR) return { line: `Full of ${goods}.${check}`, mentions };
  // The drop and its link are already on the Arm, directly above this line.
  if (w.kind[i] === LEAPFROG) return { line: `Cannot drop ${goods}.`, mentions };
  const named = namedIn(st.line, mentions).parts.some((p) => typeof p !== "string" && p.ref.startsWith("item:"));
  const held = named ? "" : `Holding ${goods}. `;
  for (const t of why.pieces) {
    const name = KIND_INFO[w.kind[t] ?? NONE]?.name;
    if (!name || !st.line.toLowerCase().includes(name.toLowerCase())) continue;
    const ref = tileRef(t);
    mentions.push({ ref, name }, { ref, name: name.toLowerCase() });
    if (near.length === 1) return { line: held + st.line, mentions };
  }
  return { line: held + st.line + check, mentions };
}
