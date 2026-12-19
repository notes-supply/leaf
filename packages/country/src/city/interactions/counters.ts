import { hostedAt, keeperJob, SHOPS, type ShopSign, turn, type Work } from "@sequoia-leaf/core/keepers.ts";

import { activity, type Choice, type Line } from "./kind.ts";

export const prize = ({ town, shop }: ShopSign) => ({ id: "sign", index: town, value: String(shop) });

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
  return { who, work, focused: true, text: (hint ?? job.task) + " " + job.status, offers };
}

export const counters = activity({
  offer({ shop }, w, { who }) {
    if (!shop) return;
    const trade = hostedAt(shop.use, w.floor);
    if (!trade) return;
    const town = shop.town ?? 0;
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
