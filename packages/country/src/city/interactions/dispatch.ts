import { CITY_STAGES } from "@sequoia-leaf/world/city";

import { activity } from "./kind.ts";

export const dispatch = activity({
  offer({ services, shop }, w, line) {
    const index = shop?.town;
    if (!services?.includes("dispatch") || index === undefined) return;
    const s = w.streets;
    const name = s.towns[index]?.name;
    if (!name) return;
    return {
      label: "What do you need?",
      select() {
        const board = s.boards[index];
        const left = board?.left;
        const order =
          left && board.goods
            ? "We need " + left + " more. Any mix of " + board.goods + " will do."
            : "All caught up here at the moment.";
        const next = CITY_STAGES.find((n) => n > (board?.filled ?? 0));
        const count = next === undefined ? 0 : next - (board?.filled ?? 0);
        const growth = count
          ? " After " + count + (count === 1 ? " more order" : " more orders") + " we'll have the next houses up."
          : "";
        return {
          who: line.who,
          text: order + growth,
          focused: true,
          offers: [{ label: name + " orders", link: { id: "orders", index } }],
        };
      },
    };
  },
});
