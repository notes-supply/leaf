/**
 * Picking critters from a hollow of up to 300 with Discord's selects, which hold 25 options each: the kind first (the
 * species the hollow holds, each with how many and how many are moonlit), then that kind's critters, newest first, 25
 * to a page, with Newer and Older when a kind fills more than one. A pick on one page leaves what was picked on other
 * pages and kinds as it was. Every critter is reachable however big the hollow.
 */
import { SPECIES } from "@sequoia-leaf/critters/species.ts";

/** Critters a select shows at once: Discord's most. */
export const PAGE = 25;

/** A critter as a picker needs it. */
export interface Pickable {
  readonly n: number;
  readonly species: string;
  readonly moonlit: boolean;
}

/** Which kind, and which page of it, a picker shows; no kind until one is picked. */
export interface Look {
  readonly kind: string | null;
  readonly page: number;
}
export const NO_LOOK: Look = { kind: null, page: 0 };

/** The kinds a hollow holds, in the dex's order, each with how many it holds and how many of those are moonlit. */
export function kindsOf(hollow: readonly Pickable[]) {
  return SPECIES.flatMap((s) => {
    const of = hollow.filter((c) => c.species === s.id);
    return of.length === 0
      ? []
      : [{ id: s.id, name: s.name, count: of.length, moonlit: of.filter((c) => c.moonlit).length }];
  });
}

/** The critters of a look's kind on its page, newest first (the latest caught has the highest number), and the pages it fills. */
export function pageOf<P extends Pickable>(hollow: readonly P[], look: Look) {
  const all = hollow.filter((c) => c.species === look.kind).toSorted((a, b) => b.n - a.n);
  const pages = Math.max(1, Math.ceil(all.length / PAGE));
  const page = Math.min(Math.max(0, look.page), pages - 1);
  return { shown: all.slice(page * PAGE, (page + 1) * PAGE), page, pages };
}

/** What is picked once a page's select is sent: what was picked off that page kept, then what the select holds now. */
export const repicked = (
  picked: readonly number[],
  shown: readonly Pickable[],
  values: readonly number[],
): number[] => [...picked.filter((n) => !shown.some((c) => c.n === n)), ...values];

/**
 * A picker's rows: the kind; that kind's critters on the look's page, each labelled by `label`, those `picked` marked;
 * and the pages, when there is more than one. At most `most` may be picked in all, whatever the page.
 */
export function pickerRows<P extends Pickable>(o: {
  readonly hollow: readonly P[];
  readonly look: Look;
  readonly picked: readonly number[];
  readonly most: number;
  /** Said in the selects' placeholders: "you give", "for your party". */
  readonly what: string;
  readonly ids: { readonly kind: string; readonly critters: string; readonly page: (page: number) => string };
  readonly label: (c: P) => string;
}): unknown[] {
  const kinds = kindsOf(o.hollow);
  if (kinds.length === 0) return [];
  const kind = {
    type: 1,
    components: [
      {
        type: 3,
        custom_id: o.ids.kind,
        placeholder: `Kind of critter ${o.what}`,
        options: kinds.map((k) => ({
          label: `${k.name} · ${k.count}${k.moonlit > 0 ? ` · ${k.moonlit} moonlit` : ""}`,
          value: k.id,
          default: k.id === o.look.kind,
        })),
      },
    ],
  };
  if (o.look.kind === null || !kinds.some((k) => k.id === o.look.kind)) return [kind];
  const { shown, page, pages } = pageOf(o.hollow, o.look);
  const elsewhere = o.picked.filter((n) => !shown.some((c) => c.n === n)).length;
  const room = Math.min(shown.length, o.most - elsewhere);
  const critters = {
    type: 1,
    components: [
      {
        type: 3,
        custom_id: o.ids.critters,
        placeholder: pages > 1 ? `Critters ${o.what}: page ${page + 1} of ${pages}` : `Critters ${o.what}`,
        options: shown.map((c) => ({ label: o.label(c), value: String(c.n), default: o.picked.includes(c.n) })),
        min_values: 0,
        // Discord takes no select that can hold nothing: one that is full is shown and not pressable.
        max_values: Math.max(1, room),
        ...(room < 1 && !shown.some((c) => o.picked.includes(c.n)) ? { disabled: true } : {}),
      },
    ],
  };
  const turn = (label: string, to: number, disabled: boolean) => ({
    type: 2,
    style: 2,
    label,
    custom_id: o.ids.page(to),
    ...(disabled ? { disabled } : {}),
  });
  const turns = {
    type: 1,
    components: [turn("Newer", page - 1, page === 0), turn("Older", page + 1, page >= pages - 1)],
  };
  return pages > 1 ? [kind, critters, turns] : [kind, critters];
}
