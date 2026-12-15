import { POST, POST_RUNS, postBox, postTo } from "@sequoia-leaf/core";
import { marksAt, nextShop, SHOPS } from "@sequoia-leaf/core/keepers.ts";
import { kiteBook } from "@sequoia-leaf/core/kites.ts";
import { isRecord } from "@sequoia-leaf/kit/net.ts";
import type { Town, World } from "@sequoia-leaf/world";

import type { Board } from "./card.ts";
import { type Kite, townKite } from "./kites.ts";

export interface Run {
  readonly from: number;
  readonly to: number;
  readonly n: number;
}

export interface Post {
  readonly sent: readonly number[];
  readonly received: readonly number[];
  readonly riding: (Run & { readonly ms: number }) | null;
}

const counts = (v: unknown): v is number[] => Array.isArray(v) && v.every(Number.isSafeInteger);
export function readPost(body: unknown): Post | null {
  const post = isRecord(body) ? body.post : null;
  if (!isRecord(post) || !counts(post.sent) || !counts(post.received)) return null;
  const r = post.riding;
  if (r === null) return { sent: post.sent, received: post.received, riding: null };
  if (!isRecord(r)) return null;
  const { from, to, n, ms } = r;
  return typeof from === "number" && typeof to === "number" && typeof n === "number" && typeof ms === "number"
    ? { sent: post.sent, received: post.received, riding: { from, to, n, ms } }
    : null;
}

export { marksAt };

/** New streets light up in groups of four houses as the guild grows. */
export const streetAt = (house: number) => POST_RUNS * 3 ** (1 + Math.floor(house / 4));
export const FESTIVAL = [
  { at: 1, name: "Lanterns" },
  { at: 3, name: "Bunting" },
  { at: POST_RUNS, name: "Parade" },
  { at: streetAt(0), name: "Street lights" },
] as const;

/** The post boxes stand on the south verge of the square, between the mouths of the roads.
 * Their order and which side gets the pair vary from town to town. */
export function boxesAt(town: Town) {
  const q = town.square;
  const side = town.id % 2 === 0 ? 1 : -1;
  return POST.boxes.map((name, box) => {
    const i = (town.id + box) % POST.boxes.length;
    return {
      box,
      name,
      x: q.x + q.w / 2 + side * (i === 0 ? -3.75 : i === 1 ? 3.25 : 6.5),
      y: q.y + q.h - (i === 0 ? 0.875 : i === 1 ? 1.125 : 0.5) - (town.kind === "capital" ? 1 : 0),
    };
  });
}

export interface PostReceipt {
  readonly town: number;
  readonly paid: number;
  /** The total stamped by Leaf as this very letter was delivered. */
  readonly marks: number;
}

export function postAt(
  world: World,
  town: Town,
  post: Post,
  board: Board | undefined,
  last?: PostReceipt | null,
  plots = 0,
) {
  const place = world.towns.indexOf(town);
  const sent = post.sent[place] ?? 0;
  const n = sent + 1;
  const run = post.riding ?? (n <= POST_RUNS ? { from: place, n, to: postTo(place, n, world.towns.length) } : null);
  const dest = run && world.towns[run.to];
  const received = post.received[place] ?? 0;
  const receipt = last?.town === place ? last : null;
  const shown = marksAt(board, received);
  const stamped = receipt?.marks ?? 0;
  const marks = Math.max(shown, stamped);
  const book = kiteBook(marks);
  return {
    sent,
    receipt: receipt?.paid ?? 0,
    opened: receipt ? SHOPS.findIndex((s, i) => i < plots && s.at === stamped) : -1,
    received,
    place,
    plots,
    // Another delivery may have happened since, or the latest cart may still be missing from the board.
    marks,
    kite: townKite(town, marks, board, received),
    newKite: stamped > 0 && stamped === book.at,
    nextKite: book.left,
    opening: shown < stamped ? null : nextShop(board, received, plots),
    route:
      !run || !dest
        ? null
        : {
            run: { from: run.from, n: run.n, to: run.to },
            carrying: post.riding !== null,
            to: dest.name,
            destination: dest === town,
            node: dest.node,
            box: postBox(run.from, run.n),
          },
  };
}

export type PostCard = ReturnType<typeof postAt>;

/** Only towns in view draw these. Rebuilt on a board response, never per frame. */
export interface PostScene {
  readonly filled?: number;
  readonly marks: number;
  readonly kite: Kite | null;
  readonly received: number;
  readonly landing?: { readonly start: number; readonly box: number; readonly dance: boolean };
}
