import type { FigureId } from "./figures.ts";

export interface TrueForm {
  readonly name: string;
  readonly text: string;
  readonly n: Readonly<Record<string, number>>;
}

export const TRUE_FORM_IDS = ["worm", "moth", "rock", "greg", "whitefox"] as const satisfies readonly FigureId[];
export type TrueFormId = (typeof TRUE_FORM_IDS)[number];

export const TRUE_FORMS: Readonly<Record<TrueFormId, TrueForm>> = {
  worm: { name: "Real Worm", text: "Under And Up also hits every enemy touching where it comes up.", n: {} },
  moth: { name: "Real Moth", text: "Wing Dust covers the hexes {reach} away as well.", n: { reach: 2 } },
  rock: {
    name: "Real Rock",
    text: "It has {attack} attack and attacks {speed} times a second.",
    n: { attack: 60, speed: 0.6 },
  },
  greg: {
    name: "Real Greg",
    text: "Greg Sits Down first pulls every enemy within {pull} hexes 1 hex nearer.",
    n: { pull: 3 },
  },
  whitefox: {
    name: "Real Orphion",
    text: "Antlers Ring also gives the party {heal}% of its health back.",
    n: { heal: 8 },
  },
};

export const hasTrueForm = (kind: string): kind is TrueFormId => TRUE_FORM_IDS.some((id) => id === kind);
export const formNumber = (kind: string, name: string): number =>
  hasTrueForm(kind) ? (TRUE_FORMS[kind].n[name] ?? 0) : 0;
export function formText(kind: string): string {
  if (!hasTrueForm(kind)) return "";
  const form = TRUE_FORMS[kind];
  return form.text.replaceAll(/\{(\w+)\}/g, (whole: string, key: string) => {
    const v = form.n[key];
    return v === undefined ? whole : String(v);
  });
}
