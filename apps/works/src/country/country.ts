// The country's interface over the map: one status line with Go home and the way back to your yard, and one docked card
// for what is picked. The map draws itself and says what was pressed (`select`); this never measures it. Its look is `country.css`.
import { POST, POST_RUNS, whole } from "@sequoia-leaf/core";
import { sameSign, shopsAt } from "@sequoia-leaf/core/keepers.ts";
import { type Item, itemNamed } from "@sequoia-leaf/factory";
import { link } from "@sequoia-leaf/kit/card.ts";
import { el, icon, pic } from "@sequoia-leaf/kit/dom.ts";
import { playerName } from "@sequoia-leaf/kit/name.ts";
import type { Town } from "@sequoia-leaf/world";

import { makeItems } from "../art/items.ts";
import { freightRows } from "../outposts/freight-card.ts";
import { townLink } from "../sends/road.ts";
import { sellTo } from "../sends/sale.ts";
import { itemRef } from "../ui/refs.ts";
import { townPay } from "../ui/town-pay.ts";
import {
  type Asked,
  type Button,
  type Card,
  cardOf,
  coinsGiven,
  type Country,
  type Does,
  NOTHING_ASKED,
  type Picked,
  type Refusal,
  statusOf,
  type View,
} from "./card.ts";
import { type KitePage, makeFlight } from "./flight.ts";
import { type Counter, makeCounter } from "./keeper.ts";
import type { MarketAt, MarketView } from "./market.ts";
import { POST_NAME } from "./passengers.ts";
import { type PickShown, pickWords } from "./pick.ts";
import { postRows } from "./post-card.ts";
import type { Run } from "./post.ts";
import { shelf } from "./signs.ts";

export interface CountryOut {
  select(p: Picked): void;
  go(node: number): void;
  /** Takes the site, or moves the member's home to it; null once done. */
  claim(site: number): Promise<Refusal | null>;
  giveUp(): Promise<Refusal | null>;
  /** Asks Leaf for the claims again. */
  again(): void;
  /** Back to your yard, close in. */
  yard(): void;
  /** The card put away for now: a built yard on no site played as it is, off the map. */
  later(): void;
  /** The map out over the member's home and the capital, to choose another home. */
  map(): void;
  /** A card said once (a founder's gift, a land refund) said: Leaf is told, and its card goes. */
  told(): void;
  /** A founder's gift's pictures, as its card shows them: their banner and their trap. */
  gift(): { readonly banner: HTMLCanvasElement; readonly trap: HTMLCanvasElement };
  /** A site's land as a yard made there would stand on it, once made (a moment after it is first asked for); till then, or where it has none, what to say instead. */
  land(site: number): HTMLCanvasElement | string;
  /** The board in the capital's hall up. */
  hall(): void;
  post(run: Run): void;
  readonly market: (at: MarketAt) => void;
  readonly plots: (town: Town) => number;
  follow(town: number): void;
  /** While a loading dock picks a town (`pick.ts`): its carts sent to the town on the card; Back. */
  send(town: number): void;
  back(): void;
  /** An outpost gate taken, the next free gate of its kind shown; your outpost built on, your home built on again (`outposts/`). */
  take(site: number): void;
  nextGate(site: number): void;
  buildHere(site: number): void;
  home(): void;
}
export interface Shown extends Country {
  readonly market?: MarketAt;
  readonly stamp?: number | null;
  readonly view: View;
  /** A loading dock picking a town: the line says so with Back, and the card is the town's shown (`pick.ts`). */
  readonly pick: PickShown | null;
}

/** One line of the map's key: the mark as the map draws it (`country.css`), and what it is. */
const keyLine = (mark: string, words: string): HTMLElement =>
  el("div", "k-row", {}, el("span", `c-mark ${mark}`, { "aria-hidden": "true" }), el("span", "k-read", {}, words));

const TONE: Readonly<Record<Button["tone"], string>> = {
  go: "k-btn",
  yes: "k-btn green",
  no: "k-btn slate",
  plain: "k-btn wood",
  send: "k-btn gold",
};
/** A question asked or a refusal said is for the thing picked when it was: picking another forgets it. */
const keyOf = (p: Picked): string =>
  p === null
    ? ""
    : "site" in p
      ? `s${p.site}`
      : "town" in p
        ? `t${p.town}`
        : "gift" in p
          ? "gift"
          : "refund" in p
            ? "refund"
            : "nowhere";

/** A town's order bar: filled as far as all who gave have given, its count beside it. */
function barOf(bar: { readonly done: number; readonly of: number }): HTMLElement {
  const share = bar.of === 0 ? 0 : Math.min(1, bar.done / bar.of);
  const fill = el("span", "c-bar-fill", {});
  fill.style.width = `${(share * 100).toFixed(1)}%`;
  return el(
    "div",
    "c-bar",
    {
      role: "meter",
      "aria-valuemin": "0",
      "aria-valuemax": String(bar.of),
      "aria-valuenow": String(bar.done),
      "aria-label": "The order filled so far",
    },
    el("span", "c-bar-track", {}, fill),
    el("span", "c-bar-n k-dim", {}, `${whole(bar.done)} of ${whole(bar.of)}`),
  );
}

const stat = (label: string | Text, value: string | Text): HTMLElement =>
  el("div", "k-info-stat", {}, el("span", "k-label", {}, label), el("b", "", {}, value));

const freeHomes = (homes: NonNullable<Card["town"]>["homes"]): HTMLElement =>
  stat("Homes free", `${whole(homes.free)} of ${whole(homes.of)}`);

/** Keep the same two counts in the same columns across all the goods, including ones you haven't sent yet. */
function townRows(
  town: NonNullable<Card["town"]>,
  picture: (item: string) => Node | null,
  travel: HTMLElement,
  market: MarketView | undefined,
): HTMLElement[] {
  const { homes, order } = town;
  const last = () => el("div", "c-pair", {}, freeHomes(homes), travel);
  const here = town.away === 0 && (!town.post?.route?.carrying || town.post.route.destination);
  if (!order || market?.at != null) return town.post ? postRows(town.post, here, market) : [last()];
  const { n, members, filled, goods, pay, anyone, share, next } = order;
  const progress = el("div", "c-goods");
  for (const g of goods) {
    progress.append(
      el(
        "div",
        "c-pair",
        {},
        el("span", "c-good", { "data-item": String(itemNamed(g.item)) }, picture(g.item), g.name),
        el("span", "c-count", {}, `${whole(g.given)} / ${whole(g.want)}`),
        el("span", "k-s", {}, `you ${whole(g.yours)} / ${whole(g.cap)}`),
      ),
    );
  }
  const payRows = el("div", "c-pair c-pay");
  for (const fact of townPay(order.cartPay, share)) {
    const row = stat(fact.label, fact.value);
    if (fact.receipt !== undefined) row.dataset.cartPay = String(fact.receipt);
    payRows.append(row);
  }
  const rows = [
    el(
      "div",
      "c-pair k-s k-dim",
      {},
      `Order ${whole(n)}`,
      el(
        "span",
        "",
        {},
        `${whole(members)} ${members === 1 ? "member" : "members"} gave${filled ? ` · ${whole(filled)} ${filled === 1 ? "order" : "orders"} filled` : ""}`,
      ),
    ),
    progress,
    payRows,
    el(
      "div",
      "c-pair k-s k-dim",
      {},
      `Guild bonus · ${whole(pay)} Coins`,
      el("span", "", {}, anyone ? "Open to all" : "Shared by goods given"),
    ),
  ];
  if (next.length)
    rows.push(
      el(
        "div",
        "k-wrap c-next",
        {},
        el("span", "k-label", {}, "Next"),
        ...next.map((g) => {
          const good = el(
            "span",
            "c-good",
            { "aria-label": `${whole(g.count)} ${g.name}` },
            picture(g.item) ?? g.name,
            whole(g.count),
          );
          const item = itemNamed(g.item);
          if (item !== null) link(good, itemRef(item));
          return good;
        }),
      ),
    );
  rows.push(el("p", "k-read", {}, "Send it by cart from a loading dock."));
  if (!town.post) return [...rows, last()];
  const fold = el(
    "details",
    "c-orders",
    {},
    el("summary", "", {}, el("span", "k-row", {}, "Order", barOf(order.bar))),
    el(
      "div",
      "k-col",
      {},
      ...rows,
      el(
        "span",
        "k-s k-dim",
        {},
        `Market Street · 1 mark per ${whole(POST.goodsPerMark)} goods. +${whole(POST.marksPerOrder)} when full.`,
      ),
    ),
  );
  return postRows(town.post, here, market, fold);
}

/** On a crowded map the post is reachable without aiming at a small square. */
function postButtons(s: Shown, out: CountryOut): HTMLElement[] {
  const post = s.post;
  if (!post || s.first || s.homeless || s.claims.mine === null) return [];
  const run = post.riding;
  if (run) return [el("button", "k-btn sm gold", { type: "button", onclick: () => out.follow(run.to) }, "Follow post")];
  const node = "at" in s.trap ? s.trap.at : s.trap.ride.to;
  const open = (i: number) => (post.sent[i] ?? 0) < POST_RUNS;
  const town = s.world.towns.find((t, i) => t.node === node && open(i)) ?? s.world.towns.find((_, i) => open(i));
  if (!town) return [];
  return [el("button", "k-btn sm gold", { type: "button", onclick: () => out.select({ town: town.id }) }, POST_NAME)];
}

/** The interface in `root`; `draw` shows it as `s` says, as often as the page likes (each second while riding). */
export function countryUi(root: HTMLElement, out: CountryOut) {
  const line = el("div", "c-status k-plaque", { role: "status" });
  const body = el("div", "c-body k-scroll k-col");
  const details = el("div", "c-details k-scroll k-col");
  const buttons = el("div", "k-wrap c-buttons");
  const outpostTrip = document.createTextNode("");
  const travelLabel = document.createTextNode("");
  const travelTime = document.createTextNode("");
  const travel = stat(travelLabel, travelTime);
  let counter: Counter | null = null;
  let flight: KitePage | null = null;
  let helping = false;
  let items: ReturnType<typeof makeItems> | undefined;
  const goodPicture = (name: string): Node | null => {
    const item = itemNamed(name);
    return item === null ? null : pic((items ??= makeItems())(item));
  };
  const dock = el("section", "c-dock k-panel", { "aria-label": "Picked on the map" }, body, buttons);
  const key = el(
    "aside",
    "c-key k-panel k-col k-tight",
    { "aria-label": "Key to the map", hidden: true },
    keyLine("free", "Free"),
    keyLine("small", "Too small for your yard"),
    keyLine("held", "Held"),
    keyLine("home", "Your home"),
    keyLine("trap", "Your trap"),
    keyLine("trap other", "Others' traps"),
  );
  root.append(line, dock, key);
  const state: { shown: Shown | null; asked: Asked; busy: boolean; keyed: boolean; drawn: string; actions: string } = {
    shown: null,
    asked: NOTHING_ASKED,
    busy: false,
    keyed: false,
    // Keep unchanged picks, titles and town goods on the page under the player's finger or keyboard focus.
    drawn: "",
    actions: "",
  };

  const redraw = (): void => {
    if (state.shown !== null) draw(state.shown);
  };
  const ask = (asked: Asked): void => {
    state.asked = asked;
    redraw();
  };
  const settle = async (site: number, done: Promise<Refusal | null>): Promise<void> => {
    state.busy = true;
    redraw();
    const why = await done.catch((): Refusal => "failed");
    state.busy = false;
    ask({ asking: null, refused: why === null ? null : { site, why } });
    if (why === "taken") out.again();
  };
  const press = (d: Does): void => {
    if ("go" in d) out.go(d.go);
    else if ("claim" in d) void settle(d.claim, out.claim(d.claim));
    else if ("giveUp" in d) void settle(d.giveUp, out.giveUp());
    else if ("askMove" in d) ask({ asking: { move: d.askMove }, refused: null });
    else if ("askGiveUp" in d) ask({ asking: { giveUp: d.askGiveUp }, refused: null });
    else if ("hall" in d) out.hall();
    else if ("post" in d) out.post(d.post);
    else if ("follow" in d) out.follow(d.follow);
    else if ("send" in d) out.send(d.send);
    else if ("take" in d) out.take(d.take);
    else if ("nextGate" in d) out.nextGate(d.nextGate);
    else if ("buildHere" in d) out.buildHere(d.buildHere);
    else if ("home" in d) out.home();
    else if ("later" in d) {
      ask(NOTHING_ASKED);
      out.later();
    } else if ("map" in d) {
      ask(NOTHING_ASKED);
      out.map();
    } else if ("told" in d) {
      ask(NOTHING_ASKED);
      out.told();
    } else ask(NOTHING_ASKED);
  };

  const button = (b: Button): HTMLButtonElement =>
    el(
      "button",
      TONE[b.tone],
      { type: "button", disabled: b.off === true || (state.busy && !("go" in b.does)), onclick: () => press(b.does) },
      b.label,
    );

  const landOf = (site: number): HTMLElement => {
    const picture = out.land(site);
    return typeof picture === "string"
      ? el("p", "k-read k-d c-land", {}, picture)
      : el("figure", "c-land", { "aria-label": "The land your yard would stand on" }, picture);
  };
  // The gift's pictures, made the first time its card is shown and kept: the card is drawn again each second.
  let pictured: ReturnType<CountryOut["gift"]> | null = null;
  const giftRow = (gift: NonNullable<Card["gift"]>): HTMLElement => {
    pictured ??= out.gift();
    const figure = (art: HTMLElement, label: string | HTMLElement): HTMLElement =>
      el("figure", "", {}, art, el("figcaption", "k-read", {}, label));
    return el(
      "div",
      "k-figures",
      {},
      figure(pictured.banner, gift.banner),
      figure(pictured.trap, gift.trap),
      figure(icon("coin", 2), el("span", "k-title", {}, gift.coins)),
    );
  };
  const cardBody = (card: Card, market: MarketView | undefined): Node[] =>
    [
      el(
        "header",
        "c-head",
        {},
        el(
          "div",
          "k-col",
          {},
          el("h2", "k-title", {}, card.sale ? townLink(card.title, card.sale.town) : card.title),
          card.under
            ? el(
                "div",
                "c-sub k-dim",
                {},
                card.outpost && card.outpost.town >= 0 ? townLink(card.under, card.outpost.town) : card.under,
                card.town?.order && !card.town.post ? barOf(card.town.order.bar) : null,
              )
            : null,
        ),
        ...(card.town?.post ? card.buttons.filter((b) => "hall" in b.does).map(button) : []),
        el(
          "button",
          "k-btn icon sm slate",
          { type: "button", "aria-label": "Close", onclick: () => out.select(null) },
          icon("close"),
        ),
      ),
      card.sale ? sellTo(card.sale.length, card.sale.goods) : null,
      ...(card.outpost
        ? [freightRows(card.outpost.freight), el("p", "k-read", {}, outpostTrip)]
        : card.lines.map((l) =>
            typeof l === "string"
              ? el("p", "k-read", {}, l)
              : el("p", "k-read", {}, "Home of ", el("span", "k-pix", {}, playerName(l))),
          )),
      card.facts === undefined
        ? null
        : el(
            "div",
            "c-goods",
            {},
            ...card.facts.map(([label, value]) =>
              el("div", "c-pair", {}, el("span", "k-label", {}, label), el("b", "", {}, value)),
            ),
          ),
      ...(card.town ? townRows(card.town, goodPicture, travel, market) : []),
      card.gift === undefined ? null : giftRow(card.gift),
      // Coins a card gives (a land refund): the coin picture over its value, as the gift's Coins are drawn.
      card.given === undefined
        ? null
        : el(
            "div",
            "k-figures",
            {},
            el(
              "figure",
              "",
              {},
              icon("coin", 2),
              el("figcaption", "k-read", {}, el("span", "k-title", {}, coinsGiven(card.given))),
            ),
          ),
      card.said === null ? null : el("p", "k-read k-coral", { role: "alert" }, card.said),
      card.land === undefined ? null : landOf(card.land),
      card.question === null ? null : el("p", "k-read c-question", {}, card.question),
    ].filter((n): n is HTMLElement => n !== null);

  function draw(s: Shown): void {
    if (state.shown !== null && keyOf(state.shown.picked) !== keyOf(s.picked)) state.asked = NOTHING_ASKED;
    const picking = state.shown?.pick != null;
    state.shown = s;
    const status = statusOf(s);
    const { goHome, buildAtHome } = status;
    // Each kept in its place, greyed where it does not apply (`Status`).
    const home = [
      ...(goHome === null
        ? []
        : [
            el(
              "button",
              "k-btn sm",
              { type: "button", disabled: goHome.off, onclick: () => out.go(goHome.node) },
              icon("home"),
              "Go home",
            ),
          ]),
      // Each outpost of yours, one press away from anywhere on the map, as home is.
      ...status.goOutposts.map((o) =>
        el("button", "k-btn sm", { type: "button", disabled: o.off, onclick: () => out.go(o.node) }, `Go to ${o.name}`),
      ),
      // Holding an outpost, the way back to building at home, from anywhere on the map.
      ...(buildAtHome === null
        ? []
        : [
            el(
              "button",
              "k-btn sm green",
              { type: "button", disabled: buildAtHome.off, onclick: () => out.home() },
              "Build at home",
            ),
          ]),
    ];
    const pick = s.pick;
    // While picking, the line and the card are made again only when they change: a button the keys or the mouse are
    // on is not taken away under them (the line is drawn each second while the trap rides).
    if (pick !== null) {
      if (!picking) line.replaceChildren(...pickLine());
    } else
      line.replaceChildren(
        el("span", "k-read c-said", {}, status.text),
        ...postButtons(s, out),
        ...home,
        // Back to the yard is the corner's Yard, where Map was (`wired.ts`); a yard on no site has no Map there.
        ...(s.homeless === true
          ? [el("button", "k-btn sm wood", { type: "button", onclick: () => out.yard() }, "Yard")]
          : []),
        // On a narrow screen the key opens from here, so that it covers none of the map till asked (`country.css`).
        el(
          "button",
          "k-btn sm slate c-keyed",
          {
            type: "button",
            "aria-expanded": String(state.keyed),
            onclick: () => {
              state.keyed = !state.keyed;
              redraw();
            },
          },
          "Key",
        ),
      );
    const card = pick === null ? cardOf({ ...s, plots: out.plots }, state.asked) : pick.card;
    dock.hidden = card === null;
    document.body.classList.toggle("at-post", card?.town?.post !== undefined);
    // Taking a gate zooms past the map into a yard we haven't chosen to build in yet.
    document.body.classList.toggle("at-gate", card?.buttons.some((b) => "buildHere" in b.does && !b.off) ?? false);
    // A card said once (a founder's gift, a land refund) is a moment: centred, on the kit's moment panel.
    dock.classList.toggle("moment", card?.gift !== undefined || card?.given !== undefined);
    key.hidden = s.view !== "map" || pick !== null;
    line.hidden = s.view !== "map" && pick === null;
    root.classList.toggle("carded", card !== null);
    // While a card is open the yard's own bars give way to it on a narrow or short screen (`country.css`).
    document.body.classList.toggle("carded", card !== null);
    root.classList.toggle("keyed", state.keyed);
    let market: MarketView | undefined;
    let drawn = "";
    if (card?.town) {
      // A ride changes just the travel stat. Replacing the Next links would close a good's open card.
      const { away, riding, ...town } = card.town;
      const label = away === 0 ? "Your trap" : riding ? "On the way" : "Away";
      const time = away === 0 ? "Here" : `${whole(away)} s`;
      if (travelLabel.textContent !== label) travelLabel.textContent = label;
      if (travelTime.textContent !== time) travelTime.textContent = time;
      if (town.post && s.post && !s.post.riding && away === 0 && s.picked && "town" in s.picked) {
        const id = s.picked.town;
        const here = s.world.towns.find((t) => t.id === id);
        if (here) {
          const kite = town.post.kite;
          const at = s.market === "kites" && !kite ? null : (s.market ?? null);
          if (at === "kites" && kite) {
            if (flight?.town !== kite.town) {
              flight?.close();
              flight = makeFlight(here, kite);
            } else flight.sync(kite);
          }
          const plots = town.post.plots;
          const trade =
            typeof at === "number" && shelf.signs && at < shopsAt(town.post.marks, plots)
              ? { town: s.world.towns.indexOf(here), shop: at }
              : null;
          if (trade && helping) {
            if (!counter || !sameSign(counter.sign, trade)) counter = makeCounter(trade, here);
            else counter.sync();
          }
          market = {
            at,
            flight: at === "kites" ? flight : null,
            stamp: s.stamp ?? null,
            plots,
            counter: trade && helping ? counter : null,
            help: trade
              ? (open) => {
                  helping = open;
                  out.market(at);
                }
              : null,
            visit: out.market,
            towns: s.world.towns,
            sent: s.post.sent,
          };
        }
      }
      drawn = JSON.stringify([
        state.busy,
        { ...card, town },
        town.post && away === 0,
        market?.at,
        market?.plots,
        !!market?.help,
        market?.counter?.sign,
        market?.at != null && market.sent,
      ]);
    } else if (card?.outpost) {
      // Only the ride changes each second. Keep the links a member is reading or pressing.
      const { lines, ...gate } = card;
      const trip = lines.filter((l) => typeof l === "string").join(" ");
      if (outpostTrip.data !== trip) outpostTrip.data = trip;
      drawn = JSON.stringify(gate);
    } else if (pick !== null || card?.lines.some((l) => typeof l !== "string")) drawn = JSON.stringify(card);
    if (!market?.flight && flight) {
      flight.close();
      flight = null;
    }
    if (!market?.counter) {
      counter = null;
      helping = false;
    }
    if (drawn === "" || drawn !== state.drawn) {
      const reading = body.querySelector(".c-orders[open]") && body.querySelector("h2")?.textContent === card?.title;
      const rows = card === null ? [] : cardBody(card, market);
      // Only a place with a journey or a destination to choose needs the phone action row.
      // Keep the scroll window when the remaining travel time changes.
      const byPlace =
        card?.town === undefined &&
        card?.buttons.some(({ does }) => "go" in does || "buildHere" in does || "send" in does || "home" in does);
      const heading = rows[0];
      if (byPlace && heading) {
        details.replaceChildren(...rows.slice(1));
        body.replaceChildren(heading, details);
      } else body.replaceChildren(...rows);
      if (reading) body.querySelector(".c-orders")?.setAttribute("open", "");
    }
    // A claims or board response between down and up must not take Home out from under the pointer.
    // Replace actions only when their labels, destinations or enabled state actually change.
    const town = card?.town?.post ? card.town : null;
    const actions = JSON.stringify([state.busy, card?.buttons, town?.homes, counter?.sign, flight?.town]);
    if (actions !== state.actions) {
      buttons.classList.toggle("c-journey", town !== null);
      const options = card?.buttons ?? [];
      if (flight) buttons.replaceChildren(flight.tools);
      else if (counter) buttons.replaceChildren(counter.tools, counter.reward, counter.hang);
      else if (town) {
        // Going to a square and accepting its next letter have separate places. The free
        // side shows the trap and homes, including while the trap is on its way.
        const trips = options.filter((b) => !("hall" in b.does) && !b.off);
        const facts = el("div", "k-col k-tight", {}, freeHomes(town.homes), travel);
        const first = trips[0];
        if (!first) buttons.replaceChildren(facts);
        else if (trips.length > 1) buttons.replaceChildren(...trips.map(button));
        else if ("post" in first.does || ("follow" in first.does && !town.post?.route?.destination))
          buttons.replaceChildren(facts, button(first));
        else buttons.replaceChildren(button(first), facts);
      } else buttons.replaceChildren(...options.map(button));
      state.actions = actions;
    }
    state.drawn = drawn;
  }
  const pickLine = (): HTMLElement[] => [
    el("span", "k-read c-said", {}, pickWords()),
    el("button", "k-btn sm wood", { type: "button", onclick: () => out.back() }, "Back"),
  ];
  /** What of the page the Map's labels keep clear of: the status line, the card and the key, where shown. */
  const clear = (): DOMRect[] =>
    [line, dock, key]
      .filter((e) => !e.hidden && e.isConnected)
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0);
  function showBuyer(item?: Item): void {
    const order = body.querySelector(".c-orders");
    order?.setAttribute("open", "");
    const good = item === undefined ? null : body.querySelector(`.c-goods [data-item="${item}"]`);
    (good ?? order?.querySelector("summary"))?.scrollIntoView({ block: "nearest" });
  }
  return { draw, clear, showBuyer };
}
