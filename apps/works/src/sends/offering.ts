/**
 * A loading dock's "Send to…": its card up on the page, listing the towns Leaf told the yard of, and
 * "Send here" sending the dock to a town by the rules' own command (`send`), done on the page's copy
 * at once and sent to Leaf with the rest. Its refusal is said under the card; done, the card goes and
 * the feed says when the first cart leaves.
 */
import { at, townRefusal, wayTo } from "@sequoia-leaf/factory";
import { layer } from "@sequoia-leaf/kit/dialog.ts";

import { offerOnPage } from "../home/here.ts";
import { CARTS_WAIT_WORDS } from "../kinds/route-card.ts";
import { S } from "../state.ts";
import { feed } from "../ui/notes.ts";
import { doNow } from "../yard.ts";
import { type SendActs, sendsCard, type SendsShown, type SendTown } from "./card.ts";
import { wantsOf } from "./docks.ts";

/** The dock a card is up for, what the last press came to, and the card on the page. */
const up: {
  dock: { readonly x: number; readonly y: number } | null;
  said: string | null;
  page: ReturnType<typeof offerOnPage<SendsShown & { readonly acts: SendActs }>> | null;
  /** Lets go of the card's place in the dialog layer (Escape closes it, Tab stays in it); null while none is up. */
  layered: (() => void) | null;
} = { dock: null, said: null, page: null, layered: null };

/** The towns as the card lists them, and why the dock may send to none, for the dock on tile (`x`, `y`) of the yard you build in. */
export function sendsOf(x: number, y: number): SendsShown {
  const home = S.home;
  const load = at(S.world, x, y);
  const towns = home.towns.names.map((name, town): SendTown => ({
    town,
    name,
    length: wayTo(home, town),
    refused: wayTo(home, town) === null ? "No road joins your home to that town" : null,
    wants: wantsOf(town),
  }));
  towns.sort((a, b) => (a.length ?? Infinity) - (b.length ?? Infinity));
  const reach = towns.find((t) => t.length !== null);
  const why = reach === undefined ? null : townRefusal(home, S.world.site, load, reach.town);
  return { towns, refused: why === null ? null : `${why}.`, said: up.said };
}

const acts: SendActs = {
  send: (t) => {
    const dock = up.dock;
    if (dock === null) return;
    const did = doNow({ do: "send", town: t.town, x: dock.x, y: dock.y });
    if ("refused" in did) {
      up.said = `${did.why}.`;
      draw();
      return;
    }
    feed(`The dock sends to ${t.name}. The first cart leaves in ${CARTS_WAIT_WORDS}.`, "gold");
    close();
  },
  close: () => close(),
};

function draw(): void {
  const dock = up.dock;
  up.page ??= offerOnPage(sendsCard);
  const top = up.page.at()?.querySelector(".k-scroll")?.scrollTop ?? 0;
  up.page.draw(dock === null ? null : { ...sendsOf(dock.x, dock.y), acts });
  const list = up.page.at()?.querySelector(".k-scroll");
  if (list) list.scrollTop = top;
}

/** Puts the card away. */
export function close(): void {
  up.dock = null;
  up.said = null;
  draw();
  up.layered?.();
  up.layered = null;
}

/** Opens "Send to…" for the loading dock on tile (`x`, `y`) of the yard you build in (its card's button). */
export function sendFrom(x: number, y: number): void {
  up.dock = { x, y };
  up.said = null;
  draw();
  const page = up.page;
  if (page !== null) up.layered ??= layer(page.at, close);
}
