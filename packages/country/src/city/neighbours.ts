import { actorAt, addresses, type Bench, hats, PLACES, teacherAt, type Visit } from "@sequoia-leaf/core/places.ts";
import { CITY_STAGES, type Store } from "@sequoia-leaf/world/city";

import type { Stop } from "./stops.ts";
export { PLACES, type Visit, type Hat, barrows, hostName, passing, passer } from "@sequoia-leaf/core/places.ts";
export const HATS = hats;
export interface Line {
  readonly who: string;
  readonly bench?: Bench;
  readonly trail?: number;
  readonly rest?: boolean;
  readonly text: string;
  readonly place?: Store;
  readonly hall?: boolean;
  readonly garage?: boolean;
  readonly ride?: boolean;
  readonly paints?: boolean;
  readonly model?: import("@sequoia-leaf/factory/field.ts").VehicleId;
  readonly object?: boolean;
  readonly echo?: boolean;
  readonly counter?: number;
  readonly box?: string;
  readonly routes?: readonly Store[];
  readonly replies?: readonly [string, () => Line][];
}

export function meet(visit: Visit, store: Store, floor: number, stage: number): Line {
  const actor = actorAt(store, floor);
  const who = actor.name;
  const again = visit.met.has(who);
  visit.met.add(who);
  const bench = !floor ? teacherAt(store) : undefined;
  const say = (text: string, replies?: Line["replies"]): Line => ({
    who,
    text,
    ...(bench ? { bench } : {}),
    ...(replies ? { replies } : {}),
  });
  return actor.greet({ visit, again, say, stage });
}
export interface CityOrder {
  filled: number;
  goods?: string;
  left?: number;
}
export function localOrder(who: string, board: CityOrder | undefined, counter: number): Line {
  const text =
    board?.goods && board.left
      ? `Send ${board.left} more ${board.left === 1 ? "good" : "goods"} by loading dock. Any mix of ${board.goods} will do.`
      : "There’s no order on the board just now.";
  return { who, object: true, text, counter };
}
export function atWork(stop: Stop, town: number, board: CityOrder | undefined): Line {
  const who = stop.hand;
  const [text, question, answer] = stop.story;
  return {
    who,
    text,
    replies: [
      [question, () => ({ who, text: answer })],
      ["What do you need?", () => localOrder(stop.name, board, town)],
      [
        "Which way to Guild City?",
        () => ({ who, text: "Follow the carts back to the redwood. Guild hall is just behind it.", hall: true }),
      ],
    ],
  };
}

export function tradeSign(place: Store): Line {
  return { who: PLACES[place].name, text: PLACES[place].sign.words, object: true, place };
}
export function directions(board?: CityOrder): Line {
  return {
    who: "West Gate",
    object: true,
    text: "The inn is just ahead. Take the east road to the redwood and Guild hall.",
    hall: true,
    routes: addresses
      .filter((s) => s.address < 3)
      .toSorted((a, b) => a.site[0] - b.site[0])
      .map((s) => s.id),
    garage: true,
    replies: [
      [
        "Farther out",
        () => ({
          who: "Beyond West Gate",
          object: true,
          text: "Take the hill road for the bookshop and the Glasshouse. Look for the clock east of the green.",
          routes: addresses.filter((s) => s.address >= 3).map((s) => s.id),
        }),
      ],
      ["City orders", () => cityBoard(board)],
    ],
  };
}
export function wellEcho(visit: Visit): Line {
  const who = "The old well";
  return {
    who,
    object: true,
    echo: true,
    text: "A bell sounds far below the water.",
    replies: [
      [
        "Sing into the well",
        () => ({
          who,
          object: true,
          echo: true,
          text: visit.tune
            ? "Low, high, low, home. The water gives all four notes back."
            : "Three notes come back. There’s a long silence where the fourth should be.",
          place: "clock",
        }),
      ],
    ],
  };
}
/** Slates at West Gate and on the green read from the same public board as a loading dock. */
export function cityBoard(board: CityOrder | undefined, atHall = false): Line {
  const who = atHall ? "Guild hall" : "West Gate";
  if (!board)
    return {
      who,
      object: true,
      text: "The hall stands just north of the great redwood. Take the east road to the green.",
    };
  const next = CITY_STAGES.findIndex((n) => n > board.filled);
  const remaining = (CITY_STAGES[next] ?? board.filled) - board.filled;
  const building = ["", "the first brick houses", "electric lights", "the new glass towers"][next];
  const change = building
    ? `${remaining} more ${remaining === 1 ? "order" : "orders"} for ${building}.`
    : "The last glass tower is up. The yards still supply the city.";
  const order =
    board.goods && board.left
      ? `Send ${board.left} more goods by loading dock. Any mix of ${board.goods} will do.`
      : "";
  return { who, object: true, counter: 0, text: [change, order].filter(Boolean).join(" "), hall: !atHall };
}
