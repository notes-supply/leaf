/** The lead opens Projects. A closed Works never offers a stage or accepts its funding. */
import type { ItemName, Wants } from "./items.ts";

export const PROJECTS_OPEN = false;
export const RELAY_KEY = "relay";

export interface Flight {
  /** The rocket's own parts and cells still have to reach the pad. */
  readonly rocket: string;
  readonly count: number;
  /** Extra freight gets its own pad setting, named on the wire by one of its goods. */
  readonly cargo?: { readonly name: string; readonly sets: ItemName; readonly goods: Wants };
}

/** A private place served from home. Sites in this range stay clear of country gates. */
export interface Deck {
  readonly site: number;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly distance: number;
  readonly source: string;
  readonly gives: ItemName;
  readonly spots: readonly (readonly [number, number])[];
}

export interface Stage {
  /** Permanent, unique across the table. Also the key other rules can ask for. */
  readonly key: string;
  readonly name: string;
  readonly coins: number;
  readonly flights: readonly Flight[];
  readonly needs?: readonly string[];
  /** A commission that waits on this stage, unless already taken. */
  readonly gate?: string;
  readonly slots?: number;
  readonly deck?: Deck;
  readonly opens: string;
}

export interface Project {
  readonly id: string;
  readonly name: string;
  readonly tier: number;
  readonly stages: readonly Stage[];
}

/** Fund once, then launch from any of the member's pads. Each stage waits on the one before. */
export const PROJECTS: readonly Project[] = [
  {
    id: "dock",
    name: "High Dock",
    tier: 9,
    stages: [
      {
        key: "keel",
        name: "Keel",
        coins: 12_000_000,
        needs: ["annealing"],
        flights: [
          { rocket: "plain", count: 4, cargo: { name: "Keel rocket", sets: "girder", goods: { girder: 600 } } },
        ],
        gate: "foundry",
        slots: 8,
        opens: "Join four spans of steel above the Works.",
      },
      {
        key: RELAY_KEY,
        name: "Relay",
        coins: 48_000_000,
        flights: [
          { rocket: "wire", count: 6 },
          { rocket: "dish", count: 4 },
        ],
        opens: "Cells keep their charge inside every launch pad.",
      },
      {
        key: "high-dock",
        name: "Freight berth",
        coins: 120_000_000,
        flights: [
          { rocket: "road", count: 8 },
          { rocket: "heavy", count: 12, cargo: { name: "Hoist rocket", sets: "turbine", goods: { turbine: 500 } } },
        ],
        deck: {
          site: 0x7fff_fff0,
          name: "High Dock",
          width: 26,
          height: 18,
          distance: 960,
          source: "Meteor iron",
          gives: "steel",
          spots: [
            [9, 7],
            [9, 9],
            [9, 11],
          ],
        },
        opens: "Build in orbit. Gather steel from meteor iron and send it home.",
      },
    ],
  },
];

export const STAGES = PROJECTS.flatMap((p) => p.stages);
const DECKS = new Map<number, Deck & { readonly key: string }>();
for (const s of STAGES) if (s.deck) DECKS.set(s.deck.site, { ...s.deck, key: s.key });
export const deckAt = (site: number | null) => (site === null ? undefined : DECKS.get(site));
