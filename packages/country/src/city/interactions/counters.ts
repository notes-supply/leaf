import { hostedAt, keeperJob, SHOPS, type ShopSign, turn, type Work } from "@sequoia-leaf/core/keepers.ts";
import { PLACES } from "@sequoia-leaf/core/places.ts";

import type { Streets, Walk } from "../walk.ts";
import { shopAddress } from "./houses.ts";
import { activity, type Choice, type Line, route } from "./kind.ts";

export const prize = ({ town, shop }: ShopSign) => ({ id: "sign", index: town, value: String(shop) });

export function workplace(s: Streets, { town, shop }: ShopSign) {
  return SHOPS[shop]?.where.find(([id]) => s.shops.some((b) => b.use === id && (b.town ?? 0) === town && s.active(b)));
}

export function atCounter(w: Walk, sign: ShopSign) {
  return w.offers(prize(sign)) || (w.offers({ id: "orders", index: sign.town }) && !workplace(w.streets, sign));
}

function help(who: string, sign: ShopSign, moves: number[], hint?: string): Line | undefined {
  const job = keeperJob(sign, moves);
  const trade = SHOPS[sign.shop];
  if (!job || !trade) return;
  const work: Work = { ...sign, moves };
  if (job.solved)
    return {
      who,
      work,
      focused: true,
      text: trade.thanks,
      offers: [{ label: "Take " + trade.sign, link: prize(sign) }],
    };
  const offers: Choice[] = job.keys.map(({ label }, key) => ({
    label,
    select: () => help(who, sign, turn(job, moves, key)) ?? help(who, sign, moves, job.hint),
  }));
  const intro = !moves.length && !hint ? trade.words + " " : "";
  return { who, work, focused: true, text: intro + (hint ?? job.task), offers };
}

export const counters = activity({
  offer({ shop }, w, { who, object }) {
    if (!shop) return;
    const town = shop.town ?? 0;
    if (object) {
      const place = PLACES[shop.use];
      const floor = place.rooms.findIndex((_, i) => !!hostedAt(shop.use, i));
      const work = hostedAt(shop.use, floor),
        room = place.rooms[floor];
      if (!work || !room) return;
      const left = work.at - (w.streets.boards[town]?.marks ?? 0);
      return {
        label: work.name,
        select: () => ({
          who,
          object: true,
          focused: true,
          text:
            room.title +
            " · " +
            room.person.name +
            ". " +
            (left > 0
              ? "Opens in " + left + (left === 1 ? " mark." : " marks.")
              : work.invitation + " to earn the " + work.sign + " sign."),
          offers: route("Enter " + place.name, shopAddress(shop), w.streets),
        }),
      };
    }
    const trade = hostedAt(shop.use, w.floor);
    if (!trade) return;
    return {
      label: trade.invitation,
      select: () => {
        const marks = w.streets.boards[town]?.marks ?? 0;
        if (marks < trade.at) {
          const left = trade.at - marks;
          return {
            who,
            focused: true,
            text:
              "We’re waiting for supplies. " +
              left +
              " more " +
              (left === 1 ? "mark" : "marks") +
              " and we can get started. Bring letters or send goods here by cart.",
            offers: [{ label: "See the order", link: { id: "orders", index: town } }],
          };
        }
        return help(who, { town, shop: trade.shop }, []);
      },
    };
  },
  service: {
    id: "sign",
    open: ({ index, value }, { work, take }) =>
      work && work.town === index && String(work.shop) === value ? () => take(work) : null,
  },
});
