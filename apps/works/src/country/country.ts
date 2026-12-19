// The country's interface over the map: one status line with Go home and the way back to your yard, and one docked card
// for what is picked. The map draws itself and says what was pressed (`select`); this never measures it. Its look is `country.css`.
import { POST_RUNS, whole } from "@sequoia-leaf/core";
import { sameSign, shopsAt } from "@sequoia-leaf/core/keepers.ts";
import { workplace } from "@sequoia-leaf/country/city/interactions/counters.ts";
import { type Item, ITEM_INFO, itemNamed, STUDY, TOWN_ORDERS } from "@sequoia-leaf/factory";
import { markScroll, mentions, scrollCue, thing } from "@sequoia-leaf/kit/card.ts";
import { el, icon, unit } from "@sequoia-leaf/kit/dom.ts";
import { playerName } from "@sequoia-leaf/kit/name.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { city } from "../city/state.ts";
import { freightRows } from "../outposts/freight-card.ts";
import { paid } from "../sends/prices.ts";
import { townLink } from "../sends/road.ts";
import { sellTo } from "../sends/sale.ts";
import { itemRef, machineRef } from "../ui/refs.ts";
import { bonus, coins, finishBonus, helpLine, helpLinks, helpWorth, orderRate } from "../ui/town-pay.ts";
import { pickupPurpose, townPurpose } from "./buyers.ts";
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
  pickup(town: number, n: number, send: boolean): void;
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
  frame(at: "city" | "home" | "near" | "far"): void;
  /** A card said once (a founder's gift, a land refund) said: Leaf is told, and its card goes. */
  told(): void;
  /** A founder's gift's pictures, as its card shows them: their banner and their trap. */
  gift(): { readonly banner: HTMLCanvasElement; readonly trap: HTMLCanvasElement };
  /** A site's land as a yard made there would stand on it, once made (a moment after it is first asked for); till then, or where it has none, what to say instead. */
  land(site: number): HTMLCanvasElement | string;
  /** Enter the town hall. */
  hall(): void;
  post(run: Run): void;
  readonly market: (at: MarketAt) => void;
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

type Square = NonNullable<Card["town"]>;

/** Only the name and picture take a press. The price stays in its own column. */
function priced(item: Item, price: string): HTMLElement {
  const name = ITEM_INFO[item]?.name ?? "";
  return el("div", "c-offer", {}, thing(itemRef(item), { name }), el("b", "k-gold", {}, price));
}

function buildingRows({ builds, order }: Square): HTMLElement {
  const overlap = builds.some(({ item }) => order?.goods.some((g) => itemNamed(g.item) === item));
  return el(
    "section",
    "c-builds k-look-lines",
    {},
    el("div", "c-pair", {}, el("b", "k-gold", {}, "Builds with"), el("span", "k-s k-dim", {}, "No limit")),
    ...builds.map(({ item, each }) => priced(item, `${paid(each)} each`)),
    overlap ? el("p", "k-s k-dim", {}, "Carts fill the order first.") : null,
  );
}

/** A sign shows the goods and payout. Open the order for the full receipt. */
function townRows(
  town: Square,
  travel: HTMLElement,
  market: MarketView | undefined,
  reading: boolean,
  out: CountryOut,
): HTMLElement[] {
  const { homes, order } = town;
  const last = () => el("div", "c-pair", {}, freeHomes(homes), travel);
  const here = town.away === 0 && (!town.post?.route?.carrying || town.post.route.destination);
  if (market?.at != null && town.post) return postRows(town.post, here, market);
  const buyers = el("div", "c-buyers k-col");
  if (order) buyers.append(orderRows(order, reading, out));
  if (town.builds.length) buyers.append(buildingRows(town));
  if (!town.post) return [buyers, last()];
  // A sign opens at the prices. Leave the letter, stamp and shops in view on a post run.
  if (market || town.viaPost || town.post.route?.carrying) {
    buyers.classList.add("c-post-buyers");
    return postRows(town.post, here, market, buyers);
  }
  return [buyers, ...postRows(town.post, here, market)];
}

const purpose = (p: typeof townPurpose) =>
  el(
    "div",
    "c-purpose k-row",
    {},
    icon("coin", 2),
    el(
      "div",
      "k-col k-tight",
      {},
      el("span", "", {}, "Coins and town help"),
      el("p", "k-read", {}, ...mentions(p.what, p.mentions)),
    ),
  );

const orderFact = (label: string, value: string) =>
  el(
    "div",
    "c-pair c-split",
    {},
    el("span", "k-dim", {}, ...helpLinks(label)),
    el("b", "k-gold", {}, ...helpLinks(value)),
  );

function orderRows(order: NonNullable<Square["order"]>, reading: boolean, out: CountryOut): HTMLElement {
  const {
    town,
    n,
    members,
    filled,
    goods,
    gave,
    pay,
    share,
    next,
    collecting,
    other,
    paid: lastPaid,
    bank,
    bar,
  } = order;
  const toggle = el(
    "button",
    "c-order-toggle k-row",
    {
      type: "button",
      "data-toggle": `town-order-${town}`,
      "aria-expanded": String(reading),
      onclick: () => toggle.setAttribute("aria-expanded", String(toggle.getAttribute("aria-expanded") !== "true")),
    },
    `Order ${whole(n)}`,
  );
  const mix = el("div", "k-wrap c-mix");
  for (const g of goods) {
    const k = itemNamed(g.item);
    mix.append(k === null ? g.name : thing(itemRef(k), { name: ITEM_INFO[k]?.name ?? g.name }));
  }
  const left = Math.max(0, bar.of - bar.done);
  const earned = orderFact(`You gave ${whole(gave)}`, gave ? `${coins(order.cartPay ?? 0)} paid` : orderRate.value);
  earned.dataset.cartPay = String(order.cartPay ?? 0);
  const summary = el(
    "div",
    "c-summary k-col k-tight",
    {},
    earned,
    gave ? orderFact("Your bonus when full", bonus(share.now, share.help)) : null,
    left
      ? orderFact(`If you send ${whole(left)}${gave ? " more" : ""}`, finishBonus(share.most, share.possible))
      : null,
  );
  const receipt = el(
    "div",
    "c-receipt k-col",
    {},
    el("p", "k-read c-match", {}, ...mentions(helpLine, [{ name: "Study", ref: machineRef(STUDY) }])),
    orderFact("Help per 1 worth sent", whole(TOWN_ORDERS.helpPerWorth)),
    orderFact(bank.pending ? "Help on its way" : "Help left", helpWorth(bank.worth)),
  );
  const rows = el("div", "c-ledger k-col k-tight");
  for (const g of goods) {
    const k = itemNamed(g.item);
    rows.append(
      el(
        "div",
        "c-pair",
        {},
        k === null ? g.name : thing(itemRef(k), { name: g.name }),
        el("span", "k-s", {}, `${whole(g.given)} total · ${whole(g.yours)} yours`),
      ),
    );
  }
  receipt.append(
    rows,
    orderFact(`${whole(members)} ${members === 1 ? "giver" : "givers"}`, `${coins(pay)} to split`),
    orderFact("Next mark", `${whole(order.nextMark)} more ${order.nextMark === 1 ? "good" : "goods"}`),
    orderFact("Orders filled", whole(filled)),
  );
  if (lastPaid) receipt.append(orderFact(`Order ${whole(lastPaid.n)} paid`, bonus(lastPaid.coins, lastPaid.help)));
  if (next.length)
    receipt.append(
      el(
        "div",
        "k-wrap c-next",
        {},
        el("span", "k-label", {}, "Next order"),
        ...next.map((g) => {
          const k = itemNamed(g.item);
          if (k === null) return g.name;
          const good = thing(itemRef(k), { bare: true });
          good.setAttribute("aria-label", g.name);
          return good;
        }),
      ),
    );
  return el(
    "section",
    "c-orders",
    {},
    el("div", "c-sub c-order-head", {}, toggle, barOf(bar)),
    el(
      "div",
      "c-goods",
      {},
      mix,
      collecting === null
        ? null
        : el(
            "button",
            "k-btn sm wood c-collect",
            {
              type: "button",
              "aria-pressed": String(collecting),
              "data-toggle": `town-pickup-${town}-${n}`,
              onclick: () => out.pickup(town, n, !collecting),
            },
            collecting ? "Stop sending spares" : other ? "Switch to this order" : "Send spares for this order",
          ),
      summary,
      other ? el("p", "k-s k-dim", {}, "Sending spares to ", townLink(other.name, other.town), ".") : null,
    ),
    receipt,
  );
}

function postButtons(s: Shown, out: CountryOut): HTMLElement[] {
  const post = s.post;
  if (!post || s.first || s.homeless || s.claims.mine === null) return [];
  const run = post.riding;
  if (run) return [el("button", "k-btn sm gold", { type: "button", onclick: () => out.follow(run.to) }, "Follow post")];
  const node = "at" in s.trap ? s.trap.at : s.trap.ride.to;
  const open = (i: number) => (post.sent[i] ?? 0) < POST_RUNS;
  const town = s.world.towns.find((t, i) => t.node === node && open(i)) ?? s.world.towns.find((_, i) => open(i));
  if (!town) return [];
  return [
    el(
      "button",
      "k-btn sm gold",
      { type: "button", onclick: () => out.select({ town: town.id, viaPost: true }) },
      POST_NAME,
    ),
  ];
}

/** The interface in `root`; `draw` shows it as `s` says, as often as the page likes (each second while riding). */
export function countryUi(root: HTMLElement, life: Scope | null, out: CountryOut) {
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
  const dock = el("section", "c-dock k-panel", { "aria-label": "Picked on the map" }, body, scrollCue(), buttons);
  // A phone can show exactly the last price and none of the post below it.
  function edges(): void {
    if (body.classList.contains("k-info-mid")) markScroll(body);
  }
  life?.observe(body, "size", edges);
  life?.on(body, "scroll", edges);
  life?.on(body, "click", (e) => {
    if (e.target instanceof Element && e.target.closest(".c-order-toggle")) edges();
  });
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
  const compass = el("nav", "c-compass k-shelf", { "aria-label": "Map view", hidden: true });
  const focus = (name: string, at: Parameters<typeof out.frame>[0], label = name) => {
    return el("button", "k-btn sm wood", { type: "button", "aria-label": label, onclick: () => out.frame(at) }, name);
  };
  const keyButton = el(
    "button",
    "k-btn sm slate",
    {
      type: "button",
      "aria-expanded": "false",
      onclick: () => {
        state.keyed = !state.keyed;
        redraw();
      },
    },
    "Key",
  );
  const mail = el("div", "c-mail");
  compass.append(
    focus("−", "far", "Zoom out"),
    focus("+", "near", "Zoom in"),
    focus("Guild City", "city"),
    focus("Home", "home", "Find my yard"),
    mail,
    keyButton,
  );
  root.append(line, dock, key, compass);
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
  const cardBody = (card: Card, market: MarketView | undefined, reading: boolean): Node[] =>
    [
      el(
        "header",
        "c-head",
        {},
        el(
          "div",
          "k-col",
          {},
          card.town
            ? el(
                "div",
                "k-row k-wrap",
                {},
                el("h2", "k-title", {}, card.title),
                el("span", "k-s k-dim", {}, card.under),
              )
            : el("h2", "k-title", {}, card.sale ? townLink(card.title, card.sale.town) : card.title),
          card.under && !card.town
            ? el(
                "div",
                "c-sub k-dim",
                {},
                card.outpost && card.outpost.town >= 0 ? townLink(card.under, card.outpost.town) : card.under,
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
      card.town && market?.at == null
        ? purpose(card.town.order?.collecting != null ? pickupPurpose : townPurpose)
        : null,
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
              el("div", "c-pair", {}, el("span", "k-label", {}, label), el("b", "", {}, ...helpLinks(value))),
            ),
          ),
      ...(card.town ? townRows(card.town, travel, market, reading, out) : []),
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
    if (state.shown?.picked !== s.picked) dock.style.setProperty("--sign-room", "0px");
    if (state.shown !== null && keyOf(state.shown.picked) !== keyOf(s.picked)) state.asked = NOTHING_ASKED;
    const picking = state.shown?.pick != null;
    state.shown = s;
    const status = statusOf(s);
    const exploring = !s.first && !s.homeless && !s.pick;
    if (s.view !== "map") state.keyed = false;
    const travelling = !!s.traveller && s.traveller.yard === undefined;
    keyButton.setAttribute("aria-expanded", String(state.keyed));
    compass.hidden = !exploring || s.picked !== null || s.view !== "map";
    const showMail = !travelling && !compass.hidden && !state.keyed && !("ride" in s.trap) && !s.post?.riding;
    const post = !travelling ? postButtons(s, out) : [];
    mail.replaceChildren(...(showMail ? post : []));
    const { goHome, buildAtHome } = status;
    // Each kept in its place, greyed where it does not apply (`Status`).
    const home = [
      ...(goHome === null
        ? []
        : [
            el(
              "button",
              "k-btn sm",
              { type: "button", disabled: !travelling && goHome.off, onclick: () => out.go(goHome.node) },
              icon("home"),
              s.traveller?.driving ? "Drive home" : s.traveller ? "Walk home" : "Go home",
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
        ...(!travelling ? [el("span", "k-read c-said", {}, status.text), ...(showMail ? [] : post)] : []),
        ...(travelling ? home.slice(0, goHome ? 1 : 0) : home),
        // Back to the yard is the corner's Yard, where Map was (`wired.ts`); a yard on no site has no Map there.
        ...(s.homeless === true
          ? [el("button", "k-btn sm wood", { type: "button", onclick: () => out.yard() }, "Yard")]
          : []),
        ...(!exploring
          ? [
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
            ]
          : []),
      );
    const card = pick === null ? cardOf(s, state.asked) : pick.card;
    dock.hidden = card === null;
    document.body.classList.toggle("at-post", card?.town?.post !== undefined);
    // Taking a gate zooms past the map into a yard we haven't chosen to build in yet.
    document.body.classList.toggle("at-gate", card?.buttons.some((b) => "buildHere" in b.does && !b.off) ?? false);
    // A card said once (a founder's gift, a land refund) is a moment: centred, on the kit's moment panel.
    dock.classList.toggle("moment", card?.gift !== undefined || card?.given !== undefined);
    key.hidden = s.view !== "map" || pick !== null || (exploring && (!state.keyed || !!s.picked));
    line.hidden =
      (s.view !== "map" && !pick) ||
      (exploring && !state.keyed && (travelling || !("ride" in s.trap)) && !s.post?.riding);
    line.classList.toggle("c-extra", exploring && state.keyed);
    root.classList.toggle("carded", card !== null);
    // While a card is open the yard's own bars give way to it on a narrow or short screen (`country.css`).
    document.body.classList.toggle("carded", card !== null);
    root.classList.toggle("keyed", state.keyed);
    let market: MarketView | undefined;
    let drawn = "";
    if (card?.town) {
      // A ride changes just the travel stat. Replacing the Next links would close a good's open card.
      const { away, riding, distance, ...town } = card.town;
      const label = distance
        ? ""
        : s.onFoot
          ? "On foot"
          : away === 0
            ? town.post
              ? "Post cart"
              : "Your trap"
            : riding
              ? "On the way"
              : "Away";
      const time = distance ?? (away === null ? "" : away === 0 ? "Here" : `${whole(away)} s`);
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
          const chosen =
            typeof at === "number" && at < shopsAt(town.post.marks)
              ? { town: s.world.towns.indexOf(here), shop: at }
              : null;
          const address = chosen && s.onFoot && city.streets ? workplace(city.streets, chosen) : undefined;
          const trade = !address && shelf.signs ? chosen : null;
          if (trade && helping) {
            if (!counter || !sameSign(counter.sign, trade)) counter = makeCounter(trade, here);
            else counter.sync();
          }
          market = {
            at,
            address,
            flight: at === "kites" ? flight : null,
            stamp: s.stamp ?? null,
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
        !!market?.help,
        market?.address,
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
      const same = body.querySelector("h2")?.textContent === card?.title;
      const reading = same && !!body.querySelector('.c-order-toggle[aria-expanded="true"]');
      const rows = card === null ? [] : cardBody(card, market, reading);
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
      if (!same && card?.town) body.scrollTop = 0;
      body.classList.toggle("k-info-mid", !!body.querySelector(".c-buyers:not(.c-post-buyers)"));
    }
    // A claims or board response between down and up must not take Home out from under the pointer.
    // Replace actions only when their labels, destinations or enabled state actually change.
    const town = card?.town?.post ? card.town : null;
    const actions = JSON.stringify([
      state.busy,
      card?.buttons,
      town?.homes,
      !!town?.distance,
      counter?.sign,
      flight?.town,
    ]);
    if (actions !== state.actions) {
      buttons.classList.toggle("c-journey", town !== null);
      const options = card?.buttons ?? [];
      buttons.classList.toggle(
        "c-building",
        options.some(({ does }) => "buildHere" in does || "home" in does),
      );
      if (flight) buttons.replaceChildren(flight.tools);
      else if (counter) buttons.replaceChildren(counter.tools, counter.reward, counter.hang);
      else if (town) {
        // Going to a square and accepting its next letter have separate places. The free
        // side shows the trap and homes, including while the trap is on its way.
        const trips = options.filter((b) => !("hall" in b.does) && !b.off);
        const facts = el(
          "div",
          town.distance ? "k-col k-tight c-distance" : "k-col k-tight",
          {},
          freeHomes(town.homes),
          travel,
        );
        const first = trips[0];
        if (!first) buttons.replaceChildren(facts);
        else if (trips.length > 1) buttons.replaceChildren(...trips.map(button));
        else if ("post" in first.does || ("follow" in first.does && !town.post?.route?.destination))
          buttons.replaceChildren(facts, button(first));
        else buttons.replaceChildren(button(first), facts);
      } else buttons.replaceChildren(...options.map(button));
      state.actions = actions;
    }
    if (drawn !== state.drawn) edges();
    state.drawn = drawn;
  }
  const pickLine = (): HTMLElement[] => [
    el("span", "k-read c-said", {}, pickWords()),
    el("button", "k-btn sm wood", { type: "button", onclick: () => out.back() }, "Back"),
  ];
  /** What of the page the Map's labels keep clear of: the status line, the card and the key, where shown. */
  const clear = (): DOMRect[] =>
    [line, dock, key, compass]
      .filter((e) => !e.hidden && e.isConnected)
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0);
  function showBuyer(item?: Item): void {
    const group = body.querySelector(".c-buyers");
    if (!group) return;
    if (group.classList.contains("c-post-buyers"))
      group.querySelector(".c-order-toggle")?.setAttribute("aria-expanded", "true");
    // When the same good is on both lists, the building buys it once the order share fills.
    const target =
      item === undefined ? null : group.querySelector(`:is(.c-mix, .c-offer) [data-ref="${itemRef(item)}"]`);
    (target ?? group).scrollIntoView({ block: "nearest" });
  }
  // Only on opening a town by touch. If a link would cover the sign, land
  // the gap above it there instead. The travel buttons stay at the foot.
  function clearSign(x: number, y: number): void {
    if (innerWidth > 760 || !body.querySelector(".c-buyers:not(.c-post-buyers)")) return;
    const hit = document.elementFromPoint(x, y)?.closest("button, .k-link");
    if (!hit || !body.contains(hit)) return;
    const room = y - hit.getBoundingClientRect().top + unit();
    dock.style.setProperty("--sign-room", `${Math.ceil(room)}px`);
  }
  return { draw, clear, showBuyer, clearSign };
}
