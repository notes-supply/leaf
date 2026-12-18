import { addresses, workshop } from "@sequoia-leaf/core/places.ts";
import { CITY_STAGES, REDWOOD } from "@sequoia-leaf/world/city";

import { board } from "../green.ts";
import type { CityOrder } from "../neighbours.ts";
import { boxesAt } from "../squares.ts";
import { STOPS } from "../stops.ts";
import type { Streets } from "../walk.ts";
import { greenAt } from "./green.ts";
import { activity, type Choice, distance, type Line, near, offset, over, route, target } from "./kind.ts";

export const stepsOfHall = { x: REDWOOD.x * 16, y: (REDWOOD.y - 10) * 16 };
const hallAddress = "assembly";
const toHall = (s: Streets) => route("Walk to Guild hall", hallAddress, s);
const counter = (index: number): Choice => ({ label: "Open the counter", link: { id: "orders", index } });

function orders(who: string, board: CityOrder | undefined, index: number, s: Streets): Line {
  const text =
    board?.goods && board.left
      ? `Send ${board.left} more ${board.left === 1 ? "good" : "goods"} by loading dock. Any mix of ${board.goods} will do.`
      : "There’s no order on the board just now.";
  return { who, object: true, text, offers: [counter(index), ...toHall(s)] };
}
function ledger(s: Streets, atHall = false): Line {
  const board = s.order;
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
  return {
    who,
    object: true,
    text: [change, order].filter(Boolean).join(" "),
    offers: [counter(0), ...(atHall ? [] : toHall(s))],
  };
}
export const hall = activity({
  prepare({ add, streets: s }) {
    add(
      target(stepsOfHall, {
        action: "hall",
        label: "Visit Guild hall",
        name: "Guild hall",
        address: hallAddress,
        glyph: offset(stepsOfHall, 0, -12),
        above: offset(stepsOfHall, 0, -72),
        destination: stepsOfHall,
        hit: over(stepsOfHall, 33, 84, 1),
        score: (w) => near(stepsOfHall, w.body, 63),
        use: (w) => {
          if (s.hall) return s.hall();
          w.enterHall?.();
          return ledger(s, true);
        },
      }),
    );
  },
});

export const signs = activity({
  prepare({ add, streets: s }) {
    const shops = (near: boolean) =>
      addresses
        .filter((a) => a.address < 3 === near)
        .toSorted((a, b) => a.site[0] - b.site[0])
        .flatMap((a) => route(a.name, a.id, s));
    add(
      target(greenAt(board), {
        action: "signpost",
        label: "Read the signpost",
        caption: "Directions",
        services: ["trails"],
        use: () => ({
          who: "West Gate",
          object: true,
          text: "The inn is just ahead. Take the east road to the redwood and Guild hall.",
          offers: [...shops(true), ...route(workshop.name, workshop.id, s), ...toHall(s)],
          replies: [
            [
              "Farther out",
              () => ({
                who: "Beyond West Gate",
                object: true,
                text: "Take the hill road for the bookshop and the Glasshouse. Look for the clock east of the green.",
                offers: shops(false),
              }),
            ],
            ["City orders", () => ledger(s)],
          ],
        }),
      }),
    );
  },
  stand({ add, streets: s }, a, foot) {
    if (a.kind !== "sign" && a.kind !== "board") return;
    if (distance(foot, { x: REDWOOD.x * 16, y: REDWOOD.y * 16 }) < 550) {
      add(
        target(foot, {
          action: "board",
          label: "Read the notice board",
          caption: "Notices",
          services: ["trails"],
          use: () => ledger(s),
        }),
      );
      return;
    }
    const town = s.towns.find(
      ({ square: q }) => Math.abs(a.x - q.x - q.w / 2) < 25 && Math.abs(a.y - q.y - q.h / 2) < 25,
    );
    if (town)
      add(
        target(foot, {
          action: "road",
          label: "Read the " + town.name + " board",
          caption: town.name,
          services: ["trails"],
          use: () => orders(town.name, s.boards[town.id], town.id, s),
        }),
      );
  },
  service: {
    id: "orders",
    open: ({ index }, { streets: s }) => (index !== undefined && s.counter ? () => s.counter?.(index) : null),
  },
});
export const publicWork = activity({
  stand({ add, streets: s }, a, foot) {
    if (a.kind !== "workplace") return;
    const stop = STOPS[a.look];
    if (!stop) return;
    const town = a.look + 1,
      who = stop.hand;
    const [text, question, answer] = stop.story;
    add(
      target(foot, {
        action: "work",
        label: "Talk to " + who,
        hit: over(foot, 56, 104, 9),
        priority: 5,
        trader: { who, at: offset(foot, stop.side * 20, 3), stop },
        use: () => ({
          who,
          text,
          replies: [
            [question, () => ({ who, text: answer })],
            ["What do you need?", () => orders(stop.name, s.boards[town], town, s)],
            [
              "Which way to Guild City?",
              () => ({
                who,
                text: "Follow the carts back to the redwood. Guild hall is just behind it.",
                offers: toHall(s),
              }),
            ],
          ],
        }),
      }),
    );
  },
});
export const letters = activity({
  prepare({ add, streets: s }) {
    for (const town of s.towns)
      for (const box of boxesAt(town)) {
        const who = box.name + " box";
        add(
          target(
            { x: box.x * 16, y: box.y * 16 },
            {
              action: "post",
              label: "Read the " + who,
              caption: who,
              services: ["trails"],
              use: () => ({
                who,
                object: true,
                text:
                  "Crab Post, " +
                  town.name +
                  ". Match the seal on your letter to the box. Check the post counter for today’s passengers.",
                offers: [
                  { label: "Post the letter", link: { id: "post", index: town.id, value: box.name } },
                  counter(town.id),
                ],
              }),
            },
          ),
        );
      }
  },
  service: {
    id: "post",
    open: ({ index, value }, { streets: s }) =>
      index !== undefined && value && s.destination === index && s.letter ? () => s.letter?.(index, value) : null,
  },
});
