import { close, deck, watch } from "@sequoia-leaf/kit/card.ts";
import { replay } from "@sequoia-leaf/kit/dom.ts";
import { type TraitId, traitsOf } from "@sequoia-leaf/raid";

import { forget, light, lightUp, litTrait } from "../light.ts";
import { snd } from "../sounds.ts";
import { V } from "../stage.ts";
import { catalogFor, prefsChanged, S } from "../state.ts";
import { traitOfRef } from "./cards.ts";

let painted: TraitId | null = null;

export function paintLight(): void {
  const lit = litTrait();
  const changed = lit !== painted;
  painted = lit;
  for (const chip of document.querySelectorAll<HTMLElement>("#traits [data-trait]")) {
    chip.classList.toggle("on", chip.dataset.trait === lit);
    chip.setAttribute("aria-pressed", String(chip.dataset.trait === light.kept));
  }
  for (const offer of document.querySelectorAll<HTMLElement>("#stall [data-offer]")) {
    const kind = S.run?.stall[Number(offer.dataset.offer)];
    const has = lit !== null && kind !== null && kind !== undefined && traitsOf(catalogFor(S.run), kind).includes(lit);
    offer.classList.toggle("tlit", has);
    offer.classList.toggle("tdim", lit !== null && !has);
    if (has && changed) replay(offer, "thop");
  }
  document.body.classList.toggle("trait-lit", lit !== null);
}

export function forgetLight(): void {
  forget(V.t);
  if (keptTrait()) close();
  else lightUp(traitOfRef(deck.pointed), null, V.t);
  paintLight();
}

function keptTrait(): TraitId | null {
  const o = deck.open;
  if (!o?.pinned) return null;
  for (let i = o.stack.length - 1; i >= 0; i--) {
    const t = traitOfRef(o.stack[i] ?? null);
    if (t) return t;
  }
  return null;
}

export function openLight(): void {
  watch((pointed) => {
    const kept = keptTrait();
    const was = light.kept;
    if (lightUp(traitOfRef(pointed), kept, V.t)) paintLight();
    if (kept && kept !== was) {
      snd.tap();
      if (!S.prefs.taught.includes("trait")) {
        S.prefs.taught.push("trait");
        prefsChanged();
      }
    }
  });
}
