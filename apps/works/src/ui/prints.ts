/**
 * What each card prints of the yard and the purse, worked out from them as they are: plain values,
 * each as the card shows it (a rate rounded as it is printed, the exact Coins short). A card is drawn
 * from its print alone (`cards.ts`), and the card that is up is drawn again whenever its print
 * differs (`card.ts`): so a value a card shows cannot be missing from what it is kept by.
 */
import {
  aim,
  ALL_ITEMS,
  arrivalOf,
  BACK,
  BELT,
  besideOf,
  BOX,
  boxDesignAt,
  boxPrice,
  BURNS,
  CARTDOCK,
  clearingState,
  clearingWant,
  clockAt,
  clockedOn,
  costOf,
  CRATE,
  deckAt,
  DEPOT,
  DEPOT_SHARES,
  DESIGNS_MOST,
  direction,
  drawOf,
  farDir,
  fellPrice,
  fellRefusal,
  FIXED,
  FRONT_INPUTS,
  fuelAt,
  GATHERING,
  GENERATOR,
  GIVES,
  givesAt,
  type Goal,
  goal,
  GOALS,
  goodsText,
  GROW_OF,
  hasClock,
  hasRoomForOrder,
  HATCH,
  held,
  helpLeft,
  highest,
  holderOf,
  hopPickup,
  hopReach,
  HOUSE,
  isBare,
  isDir,
  isFactory,
  isFilled,
  isFull,
  isGoal,
  isGraded,
  isItem,
  isKind,
  isMaker,
  isNode,
  isPlot,
  isRaw,
  type Item,
  ITEM_INFO,
  JOINABLE,
  JOINER,
  joinTiles,
  type Kind,
  kindsMaking,
  landPriceLine,
  LEAPFROG,
  LEFT,
  LINE,
  lineUpRefusal,
  LOADING,
  locked,
  machineAt,
  type MachineRate,
  machineRate,
  machineRow,
  MADE_BY,
  makeable,
  makersOf,
  MILLI,
  MIX_OF,
  MOST,
  NODES,
  NONE,
  orderAt,
  PACE,
  padRockets,
  type Plot,
  plotPrice,
  plotState,
  POWER,
  priceAt,
  PYLON,
  REACTOR,
  ready,
  RECIPE,
  recipesFor,
  redwoodAt,
  refundAt,
  RIGHT,
  routeAt,
  RULES,
  sameClock,
  sharesAt,
  SORTER,
  SPANS,
  SPLITTER,
  status,
  STOP,
  stoppage,
  STUDIES,
  takes,
  takesTurns,
  TOOLS,
  toward,
  TUNNEL,
  type Unlock,
  unlocked,
  UNPACKER,
  wayShare,
  waysOf,
  WHEEL,
  worthAt,
  type Yard,
} from "@sequoia-leaf/factory";
import { gearName, patterns } from "@sequoia-leaf/factory/field.ts";
import type { Row } from "@sequoia-leaf/kit/card.ts";
import { asking } from "@sequoia-leaf/kit/dom.ts";
import { perMinute, whole } from "@sequoia-leaf/kit/say.ts";

import { clearsAt, lineAt } from "../belt-line.ts";
import { shown } from "../clock/ratio.ts";
import { clockShare, mayClock, percentAt } from "../clock/view.ts";
import { shelf } from "../country/signs.ts";
import { designRows, designsLit, factoryPrint } from "../designs/designs.ts";
import { countedAt } from "../grown.ts";
import { WORKS_KEYS } from "../keymap.ts";
import { burnerAt } from "../kinds/burner.ts";
import { feeds } from "../kinds/carrier.ts";
import { millPrint } from "../kinds/factory.ts";
import { pageOf } from "../kinds/index.ts";
import { layout, sendsAllBut, sortSide } from "../layout.ts";
import { onRoadTo, stillAsked } from "../outposts/clearing-way.ts";
import { clerkGoal, mayLineUp, mayQueue, placeOf, queueView } from "../queue.ts";
import { seamAt } from "../seams.ts";
import { cartRef } from "../sends/road.ts";
import { sourcesFor } from "../sends/sources.ts";
import { hasShares, sharesOpenedBy, sharesView } from "../shares/shares.ts";
import { draws, pickupInHand, reachInHand, S } from "../state.ts";
import { dirAt } from "../tiles.ts";
import { usable } from "../tools.ts";
import { coins } from "../yard.ts";
import { afterGoal, quote } from "./buyers.ts";
import type {
  ClockPrint,
  GiftPrint,
  ItemPrint,
  MachinePrint,
  Named,
  NodePrint,
  OrderPrint,
  Print,
  RecipePrint,
  SharesPrint,
  StandingPrint,
  TierPrint,
} from "./cards.ts";
import { sizePrint } from "./crate.ts";
import { type DesignsPrint, forgetKey } from "./designs.ts";
import { openTools, stopsBuilt } from "./dock.ts";
import { givenIn } from "./goal.ts";
import { groundOf } from "./ground.ts";
import { generatorAt, reactorAt } from "./heat.ts";
import type { ClearingPrint, GroundPrint, PlotPrint } from "./land.ts";
import { chargePurpose, launchPrint } from "./launch.ts";
import { flowOf, numbersOf, saysNumbers } from "./numbers.ts";
import { connectionAt, pylonAt, wheelAt } from "./power.ts";
import { clockRef, machineRef, nodeRef, orderRef, rocketUnlock, sharesRef } from "./refs.ts";
import {
  armAt,
  beltAt,
  cartStopAt,
  gatheringAt,
  goalRows,
  houseAt,
  itemPurpose,
  itemRows,
  makingAt,
  openedBy,
  outletOf,
  piecePurpose,
  placed,
  plotPurpose,
  recipeAt,
  sorterAt,
  studyAt,
  throughAt,
  tierRows,
} from "./relations.ts";
import type { FarOutPrint, MouthInPrint, WaysPrint } from "./splitter.ts";
import {
  given,
  givenTo,
  gives,
  lockOf,
  needsOf,
  nextUp,
  orderLine,
  researchOpen,
  researchWorth,
  savingPlans,
  tierOpen,
} from "./standing.ts";
import { steady } from "./steady.ts";
import { causeAt } from "./stoppage.ts";

/** A number read back out of a reference, if it is a whole one. */
const numberIn = (id: string): number => (/^\d+$/.test(id) ? Number(id) : -1);
const asItem = (n: number): Item | null => (isItem(n) ? n : null);

function itemPrint(k: Item): ItemPrint {
  const w = S.world;
  const owed = (want: Float64Array, filled: Float64Array | null): number =>
    Math.max(0, (want[k] ?? 0) - (filled?.[k] ?? 0));
  const asked: Named[] = [];
  const hand = w.hand === -1 ? undefined : GOALS[w.hand];
  const got = w.hand === -1 ? null : (w.got[w.hand] ?? null);
  if (hand && owed(hand.want, got) > 0)
    asked.push({
      ref: orderRef("story"),
      name: hand.title,
      note: `${whole(owed(hand.want, got))} owed`,
      tag: "in hand",
    });
  for (const o of w.board) {
    const left = owed(o.want, o.filled);
    if (left > 0) asked.push({ ref: orderRef(o.id), name: o.title, note: `${whole(left)} owed` });
  }
  const found: [Plot, number, boolean][] = [];
  // A thing from the ground says where it lies.
  if (!RECIPE[k] && isRaw(k)) {
    groundOf(w.land).forEach(({ ground }, i) => {
      const tiles = ground.find(([item]) => item === k)?.[1];
      const plot = w.land.plots[i];
      if (tiles && plot) found.push([plot.plot, tiles, w.plots.includes(plot.plot)]);
    });
  }
  // Each recipe's own machine and each mix's, unlocked or not, so that a card says what to research
  // next (creosote names the cracker before it is known); another kind that makes it too (an
  // assembler, as a bench), and a second way to come by it (`besideOf`: slag beside a blast furnace's
  // steel, a scrap smelter's copper, ingots and slag beside a breaker's), once it is unlocked.
  const second = besideOf(k);
  const own = new Set(
    makersOf(k)
      .filter((r) => !second.includes(r))
      .map((r) => r.by),
  );
  const makers = kindsMaking(k).filter((m) => own.has(m) || locked(w.open, { build: m }) === null);
  const id = ITEM_INFO[k]?.equipment?.id;
  return {
    card: "item",
    ...(id && researchOpen() && patterns[id].tier <= w.open.tier
      ? { studied: w.open.done[goal(gearName(id))] === 1 }
      : {}),
    buyer: S.visiting === null ? quote(w, [k]) : null,
    item: k,
    depotPay: ITEM_INFO[k]?.unsold ? null : arrivalOf(k, w.open.tier) / MILLI,
    lock: RECIPE[k] ? locked(w.open, { make: k }) : null,
    purpose: itemPurpose(w.land, w.open, k),
    found,
    asked,
    makers,
  };
}

/** Only actual recipes, never the planner's estimates for breaking a mix or growing crystals. */
function recipePrint(k: Item): RecipePrint | null {
  const recipe = RECIPE[k];
  if (!recipe) return null;
  const open = S.world.open;
  return {
    card: "recipe",
    item: k,
    makers: kindsMaking(k).filter(
      (m) => MADE_BY[m]?.includes(recipe) && (m === recipe.by || locked(open, { build: m }) === null),
    ),
  };
}

/** A kind of piece at a grade: the first, unless the card names a higher or the piece stands at one; a tunnel priced by the tiles it runs under (`span`). */
function machinePrint(k: Kind, grade = 1, span = 0, clock = 1): MachinePrint {
  const w = S.world;
  const recipes = recipesFor(w.open, k).map((r) => r.out);
  const issued = recipes.filter((n) => ITEM_INFO[n]?.equipment && (S.home.depot[n] ?? 0) > 0);
  const key = S.visiting || S.finger ? null : WORKS_KEYS.names("tool")[openTools().indexOf(k)];
  return {
    card: "machine",
    facing: null,
    kind: k,
    grade,
    graded: isGraded(k) && (grade > 1 || highest(w.open, k) > 1),
    later: !draws(k),
    clock,
    price: costOf(w, k, grade, w.spare, span),
    span: Math.abs(span),
    // The depot's power is what is open says it makes.
    gives: FIXED[k] === 1 ? w.open.depot : (GIVES[k] ?? 0),
    key: key ?? null,
    recipes,
    ...(issued.length ? { issued } : {}),
    lock: FIXED[k] === 1 ? null : locked(w.open, { build: k, grade }),
    spare: grade > 1 ? 0 : (w.spare[k] ?? 0),
    // What it does a minute is its pace, on the card itself (`paceOf`).
    numbers: [],
    stops: MOST[k] === "stops" ? [stopsBuilt(w), w.open.stops] : null,
    rockets: padRockets(w.open),
  };
}

/** Each way's share of packed shares, ahead, left and right; null for none. */
const wayShares = (packed: number): WaysPrint["shares"] =>
  packed === 0 ? null : [wayShare(packed, 0), wayShare(packed, 1), wayShare(packed, 2)];

/** A splitter's ways out (ahead, left, right) as its card shows them: its picture, each way shut and led somewhere, and the way put first. */
function waysPrint(i: number): WaysPrint {
  const w = S.world;
  const d = w.dir[i] ?? 0;
  const dir = isDir(d) ? d : 0;
  const sides = [dir, LEFT[dir], RIGHT[dir]];
  return {
    tile: i,
    fed: feeds(w, toward(w.land, i, BACK[dir]), i),
    arms: layout(w).arms[i] ?? 0,
    dir,
    tint: w.tint[i] ?? 0,
    shut: sides.map((_, n) => (((w.shut[i] ?? 0) >> n) & 1) === 1),
    ins: sides.map((_, n) => (((w.ins[i] ?? 0) >> n) & 1) === 1),
    led: sides.map((side) => takes(w, toward(w.land, i, side), i)),
    // The neighbours stay put when the outlets turn or close.
    beside: [0, 1, 2, 3].map((side) => placed(w, toward(w.land, i, side))),
    first: (w.first[i] ?? 0) - 1,
    shares: wayShares(sharesAt(w, i)),
  };
}

/** A tunnel's way-in mouth's four intake sides as its card shows them once wide mouths are unlocked; null for any other piece. */
function mouthInPrint(i: number, k: Kind): MouthInPrint | null {
  const w = S.world;
  if (SPANS[k] !== 1 || (w.span[i] ?? 0) <= 0 || !w.open.mouths) return null;
  const d = w.dir[i] ?? 0;
  const shut = w.shut[i] ?? 0;
  return {
    tile: i,
    arms: layout(w).arms[i] ?? 0,
    dir: isDir(d) ? d : 0,
    tint: w.tint[i] ?? 0,
    open: [((w.ins[i] ?? 0) & 1) === 1, (shut & 2) === 0, (shut & 4) === 0, (shut & 1) === 0],
  };
}

/** A tunnel's far mouth's output and intake sides as its card shows them once wide mouths are unlocked; null for any other piece. */
function farOutPrint(i: number, k: Kind): FarOutPrint | null {
  const w = S.world;
  if (SPANS[k] !== 1 || (w.span[i] ?? 0) >= 0 || !w.open.mouths) return null;
  const d = w.dir[i] ?? 0;
  const shut = w.shut[i] ?? 0;
  return {
    tile: i,
    arms: layout(w).arms[i] ?? 0,
    dir: isDir(d) ? d : 0,
    out: farDir(w, i),
    tint: w.tint[i] ?? 0,
    shut: [(shut & 1) !== 0, (shut & 2) !== 0, (shut & 4) !== 0],
  };
}

/** Whether a kind takes a command that sets something on a piece (its rules' `set`): a sorter its thing, a splitter its ways. */
const sets = (k: Kind, what: "sort" | "way" | "hop"): boolean => RULES[k]?.set[what] !== undefined;
/** How many its card says the piece on a tile may hold, where it says (`KindPage.holdsUp`). */
const holdsUp = (k: Kind, i: number): number | null => pageOf(k)?.holdsUp?.(S.world, i) ?? null;

/** What a piece makes a minute now, in words and as a number, said even when that is none (0 /min where power does not reach); nothing for one that makes nothing of its own. */
const madeNow = (r: MachineRate): Pick<StandingPrint, "perMinute" | "rate"> =>
  r.nominal > 0 ? { perMinute: perMinute(r.effective), rate: r.effective } : { perMinute: null, rate: null };

/** A route named in the rules' own purpose line opens this dock's timetable. */
function loadingAt(i: number) {
  const purpose = piecePurpose(LOADING);
  const route = routeAt(S.world, i, true);
  return route && !S.visiting && !deckAt(route.from) && !deckAt(route.to)
    ? { ...purpose, mentions: [...purpose.mentions, { name: "route", ref: cartRef(route.id) }] }
    : purpose;
}

/** The receiving piece actually facing the dock, including a direct handoff without a belt. */
function deliveryAt(w: Yard, i: number) {
  const to = outletOf(w, i);
  if (!to) return piecePurpose(CARTDOCK);
  return {
    what: `Sends deliveries ${direction(dirAt(w, i))} to the ${to.name} in the order they came.`,
    next: "",
    mentions: [to],
  };
}

function standingPrint(i: number, k: Kind): StandingPrint {
  const w = S.world;
  const g = w.joined.get(i);
  if (g) i = machineAt(w, i);
  const x = i % w.land.w;
  const y = Math.floor(i / w.land.w);
  // How it stands, held steady (`steady.ts`): its words, its trouble and what its buttons are of do not change with the ticks.
  const told = status(w, i);
  const rate = machineRate(w, i);
  const h = w.holders;
  const r = machineRow(w, i);
  const atOutlet = k === CRATE && r >= 0 ? asItem(h.out[r] ?? NONE) : null;
  const making = aim(w, i);
  const grade = w.grade[i] ?? 0;
  const set = asItem(w.set[i] ?? NONE);
  const canJoin = w.open.joining && JOINABLE[k] && !g && joinTiles(w, i).length > 1;
  const mixed = g && g.tiles.some((t) => !sameClock(clockAt(h, holderOf(w, t)), clockAt(h, holderOf(w, i))));
  const pace = g
    ? g.tiles.reduce((sum, t) => sum + (PACE[w.grade[t] ?? 1] ?? 0) * clockShare(w, t), 0) / (PACE[grade] ?? 1)
    : clockShare(w, i);
  const ready = new Map<Item, number>();
  if (g)
    for (const t of g.tiles) {
      const row = holderOf(w, t);
      const n = asItem(h.out[row] ?? NONE);
      if (n !== null) ready.set(n, (ready.get(n) ?? 0) + 1 + (h.more[row] ?? 0));
    }
  const st = set !== null && ITEM_INFO[set]?.equipment ? told : told && steady(w, i, told);
  const desired = S.brought?.tile === i ? S.brought.drawing : undefined;
  const drawing =
    desired !== undefined &&
    !(S.home.depot[desired] ?? 0) &&
    hasRoomForOrder(w, i, desired) &&
    set === null &&
    h.making[r] === NONE &&
    h.out[r] === NONE
      ? desired
      : undefined;
  const preview = drawing !== undefined && st?.state !== "unpowered";
  const flow = flowOf(w, i, saysNumbers(w), preview ? null : st, drawing);
  // A piece of a grade the yard may build higher is raised where it stands, for what the rules ask.
  const raise = !g && isGraded(k) && grade > 0 && grade < highest(w.open, k) ? priceAt(w, k, x, y, grade + 1) : null;
  // A sorter or arm is told one thing the yard can make or has at the depot.
  const arm = sets(k, "hop");
  const can = arm || sets(k, "sort") ? new Set(makeable(w)) : null;
  const studying = STUDIES[k] === 1 ? (w.line[0] ?? null) : null;
  const goods = r >= 0 && h.goods[r] === 1;
  // The purpose already names the research. Keep just the progress in the status.
  const worth = goods && studying !== null && st?.state === "working" ? researchWorth(studying) : null;
  const pylon = k === PYLON ? pylonAt(w, i) : null;
  const burning = st?.state === "giving" ? (fuelAt(w, i) ?? null) : null;
  const fuels = BURNS[k];
  const connection = k === WHEEL || k === GENERATOR || fuels ? connectionAt(w, i) : undefined;
  const burner = fuels && st ? burnerAt(w, i, fuels, st, burning) : null;
  const generator = k === GENERATOR && st ? generatorAt(w, i, st) : null;
  const reactor = k === REACTOR && st ? reactorAt(w, i, st) : null;
  const own = k === BOX || k === LOADING || k === CARTDOCK || k === UNPACKER;
  const stop = !preview && !own && st ? stoppage(w, i, st) : null;
  const launch = launchPrint(w, i, stop?.side === "in" ? stop.pieces : undefined);
  const deck = k === HOUSE ? (deckAt(w.site)?.name ?? null) : null;
  const receiver =
    st && k === STOP ? cartStopAt(w, i, st.line) : st && k === HOUSE && !deck ? houseAt(w, i, st.line) : null;
  const study = STUDIES[k] ? studyAt(w, i, studying, goods, stop?.pieces) : null;
  const growing = GROW_OF[k] ? throughAt(w, i, k, stop?.side === "out") : null;
  const gathering = k === GATHERING ? gatheringAt(w, i) : null;
  const junction =
    k === SORTER
      ? sorterAt(w, i, set)
      : k === SPLITTER
        ? { what: `Splits up to ${waysOf(k)} ways.`, next: "", mentions: [] }
        : null;
  const cause = !isFactory(k) && stop && st ? causeAt(w, i, st, flow, stop, launch?.charge?.from) : null;
  const usual =
    k === BELT
      ? beltAt(w, i, lineAt(i), !!cause)
      : k === LOADING
        ? loadingAt(i)
        : k === CARTDOCK
          ? deliveryAt(w, i)
          : k === WHEEL
            ? wheelAt(w, i)
            : launch?.charge
              ? chargePurpose
              : (junction ?? growing ?? gathering ?? receiver?.purpose ?? study);
  // A warning may change the next link but must never add or remove a slot on the card.
  const outletNamed = cause && !st?.missing?.length;
  const made =
    !own && isMaker(k)
      ? g || FRONT_INPUTS[k] || outletNamed
        ? makingAt(k, flow?.out)
        : recipeAt(w, i, k, flow?.out, !!cause)
      : null;
  const purpose = arm
    ? armAt(w, i)
    : k === CRATE || k === JOINER || k === TUNNEL
      ? throughAt(w, i, k, !!cause)
      : (usual ??
        made ??
        generator?.purpose ??
        reactor?.purpose ??
        burner?.purpose ??
        (k === PYLON || k === UNPACKER || MIX_OF[k] ? piecePurpose(k) : null));
  // The deposit or recipe and effective rate have their own places even while stopped.
  const moving = arm ? asItem(h.also[r] ?? NONE) : null;
  const idleStudy = study && st?.state === "idle" ? st.line.split(/(?<=\.)\s/).at(-1) : null;
  const working =
    (usual || made || MIX_OF[k] || arm) && st?.state === "working"
      ? rate.share < 1
        ? `Power is short. Working at ${Math.floor(rate.share * 100)}%.`
        : moving === null
          ? "Working."
          : `Moving ${ITEM_INFO[moving]?.many}.`
      : null;
  return {
    card: "standing",
    ...(g ? { joined: { w: g.w, h: g.h, ready: [...ready] } } : canJoin ? { canJoin: true } : {}),
    x,
    y,
    // A placed shell shows its own receipt. Only the tool quotes the next shell.
    machine: {
      ...machinePrint(k, Math.max(1, grade), w.span[i], pace),
      ...(g ? { price: g.tiles.reduce((n, t) => n + worthAt(w, t), 0), graded: false } : {}),
      facing: dirAt(w, i),
      ...(k === BOX ? { price: boxPrice(w, boxDesignAt(w, i)) } : {}),
      ...(isFactory(k) ? { price: worthAt(w, i) } : {}),
    },
    line: preview
      ? "Ready for your order."
      : worth
        ? `Goods worth ${whole(worth.have)}\u00a0/\u00a0${whole(worth.of)}`
        : (idleStudy ??
          working ??
          receiver?.line ??
          pylon?.line ??
          generator?.line ??
          reactor?.line ??
          burner?.line ??
          st?.line ??
          null),
    turns: takesTurns(w, i),
    trouble: !preview && (st?.trouble ?? false),
    state: st?.state ?? null,
    burning,
    ...(receiver ? { inlets: receiver.inlets } : {}),
    ...(burner ? { fuelFrom: burner.from } : {}),
    ...(generator ? { heatFrom: generator.sources } : {}),
    ...(reactor ? { rods: reactor.rods } : {}),
    spare: preview ? null : (st?.spare ?? null),
    missing: preview ? [] : (st?.missing ?? []),
    holding: r < 0 ? [] : ALL_ITEMS.filter((t) => held(h, r, t) > 0).map((t) => [t, held(h, r, t)] as const),
    most: holdsUp(k, i),
    count: r < 0 ? 0 : (h.count[r] ?? 0),
    ...(atOutlet === null ? {} : { atOutlet }),
    making: making ? making.out : null,
    flow,
    ...(desired !== undefined ? { drawing: desired } : {}),
    purpose,
    cause,
    seam: k === GATHERING ? seamAt(w.land, i) : null,
    ...(k === UNPACKER && !S.visiting && !S.alone && !S.inInterior && !deckAt(w.site)
      ? { loadSources: sourcesFor(S.home, w, i) }
      : {}),
    ...madeNow(rate),
    numbers: saysNumbers(w) ? numbersOf(w, i) : [],
    set,
    ...(arm ? { pickup: hopPickup(w, i), reach: hopReach(w, i) } : {}),
    sorts: can ? ALL_ITEMS.filter((t) => can.has(t) || (w.depot[t] ?? 0) > 0 || set === t) : [],
    straight: dirAt(w, i),
    branch: sortSide(w, i),
    but: sendsAllBut(w, i),
    size: isFactory(k) ? null : sizePrint(w, i, k),
    ...(pylon ? { pylon } : {}),
    ...(connection !== undefined ? { connection } : {}),
    studying,
    ...(study && !S.visiting && helpLeft(w) ? { help: helpLeft(w) } : {}),
    research: researchOpen() && S.panel !== "research",
    raise: raise === null ? null : { to: grade + 1, cost: raise, enough: coins() >= raise },
    open: r < 0 || h.open[r] === 1,
    frontInputs: FRONT_INPUTS[k] ? w.ins[i] === 1 : null,
    goods,
    tier: tierOpen() ? w.open.tier : null,
    ...(k === DEPOT && w === S.home && S.visiting === null && shelf.signs?.earned.length ? { signs: true } : {}),
    yardTier: w.open.tier,
    hints: buttonHints(k),
    move: usable("select"),
    clears: clearsAt(i),
    factory: k === BOX ? factoryPrint(w, i) : null,
    ...(isFactory(k) || k === HATCH ? { mill: millPrint(w, i, S.hover) } : {}),
    refund: refundAt(w, i),
    free: w.free[i] === 1,
    // A piece whose ways out its card presses, a step at a time (a splitter's).
    ways: sets(k, "way") ? waysPrint(i) : null,
    mouthIn: mouthInPrint(i, k),
    farOut: farOutPrint(i, k),
    mix: mixAt(k, r),
    counted: countedAt(w, i),
    launch,
    clock: clocks(i, k) ? { ref: clockRef(i), says: mixed ? "mixed" : `${shown(percentAt(w, i))}%` } : null,
    clocked: g ? { draws: rate.draw, gives: null } : clockedPrint(i, k),
    ...sharesOn(i, k),
    // An outpost's house: what its clearing still asks for, and what the carts bring it.
    ...(k === HOUSE ? { house: { asks: stillAsked(w), road: onRoadTo(S.home, w.site), deck } } : {}),
    visiting: S.visiting !== null,
  };
}

/** Whether the yard may set a splitter's shares: where it may put a way first. */
const mayShare = (): boolean => locked(S.world.open, { first: true }) === null;

/**
 * A splitter's shares on its card: their own card and what they are ("1:5:0": ahead, left and right,
 * with a dash for a way that sends nothing), where the yard may set them and this is no visit; locked,
 * the goal that opens them.
 */
function sharesOn(i: number, k: Kind): Pick<StandingPrint, "shares" | "sharesLocked"> {
  const view = S.visiting === null ? sharesView(S.world, i, null) : null;
  if (!view || !hasShares(k)) return { shares: null, sharesLocked: null };
  const by = sharesOpenedBy();
  if (!mayShare()) return { shares: null, sharesLocked: by === null ? null : nodeRef(by) };
  const says = view.set ? view.ways.map((way) => (way.sends ? String(way.share) : "–")).join(":") : null;
  return { shares: { ref: sharesRef(i), says }, sharesLocked: null };
}

/** The member's designs, listed, where designs are offered and this is no visit. */
function designsPrint(): DesignsPrint | null {
  const w = S.world;
  if (S.visiting !== null || !designsLit(w)) return null;
  const rows = designRows(w);
  return {
    card: "designs",
    rows,
    alone: S.alone,
    most: DESIGNS_MOST,
    asking: rows.find((d) => asking(forgetKey(d.id)))?.id ?? -1,
  };
}

/** A splitter's shares' own card, where it has shares to set. */
function sharesPrint(id: string): SharesPrint | null {
  const w = S.world;
  const i = numberIn(id);
  const k = i < 0 ? NONE : (w.kind[i] ?? NONE);
  if (!isKind(k) || sharesOn(i, k).shares === null) return null;
  return { card: "shares", ref: sharesRef(i), of: machinePrint(k, Math.max(1, w.grade[i] ?? 0), w.span[i]) };
}

/** What a piece with a clock other than 100% draws, and a burner gives, at it (the rules' numbers, in power): null at 100%, or with no clock. */
function clockedPrint(i: number, k: Kind): StandingPrint["clocked"] {
  const w = S.world;
  const c = hasClock(k) ? clockAt(w.holders, holderOf(w, i)) : null;
  if (c === null || isFull(c)) return null;
  const burns = BURNS[k];
  return { draws: drawOf(w, i) / POWER, gives: burns ? givesAt(burns.gives, c) / POWER : null };
}

/** Whether the piece on its own tile `i` has a clock to set: a kind with one, in a yard that may set clocks, and not in a visit. */
const clocks = (i: number, k: Kind): boolean =>
  hasClock(k) && holderOf(S.world, i) >= 0 && mayClock(S.world) && S.visiting === null;

/** A clock's own card: a piece's, by its own tile, or the marked area's, where it has anything to set. */
function clockPrint(id: string): ClockPrint | null {
  const w = S.world;
  if (id === "marked") {
    const pieces = S.mark && mayClock(w) && S.visiting === null ? clockedOn(w, S.mark.tiles).length : 0;
    return pieces === 0 ? null : { card: "clock", ref: clockRef("marked"), of: pieces };
  }
  const i = numberIn(id);
  const k = i < 0 ? NONE : (w.kind[i] ?? NONE);
  if (!isKind(k) || !clocks(i, k)) return null;
  return {
    card: "clock",
    ref: clockRef(i),
    of: { ...machinePrint(k, Math.max(1, w.grade[i] ?? 0), w.span[i]), facing: dirAt(w, i) },
  };
}

/** The tips of a standing piece's buttons, each with its key where it has one: Another's only where it can be picked up. */
const buttonHints = (k: Kind): StandingPrint["hints"] => ({
  rotate: WORKS_KEYS.titled("Rotate", "rotate"),
  flip: WORKS_KEYS.titled("Flip", "flip"),
  another: usable(k) ? WORKS_KEYS.titled("Another", "another") : null,
});

function tilePrint(i: number): StandingPrint | GroundPrint | null {
  const w = S.world;
  if (i < 0 || i >= w.kind.length) return null;
  const k = w.kind[i] ?? NONE;
  if (isKind(k)) return standingPrint(i, k);
  if (w.land.water[i] === 1) return { card: "ground", ground: "stream", ford: w.land.ford[i] === 1 };
  if (redwoodAt(w, i)) {
    const x = i % w.land.w;
    const y = Math.floor(i / w.land.w);
    // Fell shows where the rules would let the yard fell it with Coins enough: on its own land, felling
    // studied, and not on a visit. On its own land before felling is studied, the card says so.
    const own = S.visiting === null && fellRefusal(w, x, y, Infinity) === null;
    const lock = own ? locked(w.open, { fell: true }) : null;
    const cost = fellPrice(w);
    const fell = own && lock === null ? { x, y, price: cost, short: Math.max(0, cost - coins()) } : null;
    return { card: "ground", ground: "redwood", fell, locked: lock };
  }
  return null;
}

/** For a piece that breaks a mix, on its holder's row `r`: the place in its mix of the next thing it gives. */
const mixAt = (k: Kind, r: number): number | null => (MIX_OF[k] && r >= 0 ? (S.world.holders.mix[r] ?? 0) : null);

function plotPrint(id: Plot): PlotPrint | null {
  const w = S.world;
  const index = w.land.plots.findIndex((p) => p.plot === id);
  const plot = w.land.plots[index];
  if (!plot) return null;
  const { state, why } = plotState(w, id);
  const cost = plotPrice(w, id);
  const ground = groundOf(w.land)[index];
  if (!ground) return null;
  return {
    card: "plot",
    plot: id,
    name: plot.name,
    why: plot.why,
    purpose: plotPurpose(w, ground.ground),
    price: cost,
    rise: state !== "owned" && plot.step <= w.open.land ? landPriceLine(w, plot) : null,
    state,
    not: why,
    ...ground,
    bare: isBare(w.land, id),
    short: Math.max(0, cost - coins()),
    visiting: S.visiting !== null,
    clearing: state === "owned" || plot.step > w.open.land ? null : clearingPrint(id),
    ...linedPrint(id, plot.step <= w.open.land),
  };
}

/** A plot's place in the line of clearings and whether it can join it (`queue.ts`), for its card; nothing of either in a visit, or for a plot whose step of the land is not open. */
function linedPrint(id: Plot, open: boolean): Pick<PlotPrint, "lined" | "lineUp" | "clerk"> {
  const w = S.world;
  const by = clerkGoal();
  const clerk = by === null ? null : nodeRef(by);
  if (S.visiting !== null || !open) return { lined: null, lineUp: null, clerk };
  const place = placeOf(w, id);
  const waits = queueView(w)?.line.find((l) => l.plot === id && l.is === "lined up")?.waits ?? null;
  const lined = place > 0 ? { place, of: w.clearQueue.length, waits } : null;
  const takes = !w.clearQueue.includes(id) && lineUpRefusal(w, [...w.clearQueue, id]) === null;
  return { lined, lineUp: mayLineUp(w, id) ? "may" : takes && !mayQueue(w) ? "locked" : null, clerk };
}

/** A plot's clearing, for its card: null for a plot Coins alone buy. */
function clearingPrint(id: Plot): ClearingPrint | null {
  const w = S.world;
  const want = clearingWant(w, id);
  const state = clearingState(w, id);
  if (!want || state === "none") return null;
  const filled = state === "clearing" ? w.clearing?.filled : undefined;
  const other = w.clearing?.plot === id ? undefined : w.land.plots.find((q) => q.plot === w.clearing?.plot);
  return {
    state,
    words: goodsText(want),
    ...(state !== "cleared" && !S.visiting && helpLeft(w) ? { help: helpLeft(w) } : {}),
    given: ALL_ITEMS.flatMap((k) => ((want[k] ?? 0) > 0 ? [[k, filled?.[k] ?? 0, want[k] ?? 0] as const] : [])),
    other: other?.name ?? null,
    cart: w.site !== null,
    road: w.site !== null && state === "clearing" ? onRoadTo(S.home, w.site) : [],
  };
}

/** A goal: a lesson, a project, a commission or a piece of research. */
function nodePrint(g: Goal): NodePrint | null {
  const w = S.world;
  const info = GOALS[g];
  if (!info) return null;
  const node = isNode(g);
  const done = w.open.done[g] === 1;
  const inHand = w.hand === g;
  const lined = w.line.includes(g);
  const needs = needsOf(g);
  const studied = needs.find((n) => n.stands === "being studied");
  const far = studied ? given(studied.goal) : { have: 0, of: 0 };
  return {
    card: "node",
    buyer: done && S.visiting === null ? afterGoal(w, g) : null,
    goal: g,
    gives: gives(g),
    done,
    inHand,
    may: node && !done && !inHand && info.kind !== "lesson" && ready(w.open, g),
    study: node || done ? null : lined ? "out" : ready(w.open, g) && w.line.length < LINE ? "in" : null,
    research: researchOpen(),
    lock: lockOf(g),
    wants: givenTo(g),
    needs,
    studied: far,
    visiting: S.visiting !== null,
  };
}

/** A side order's card, by the order's id, or the node in hand's (`story`); nothing for an order no longer on the board. */
function orderPrint(id: string): NodePrint | OrderPrint | null {
  const w = S.world;
  if (id === "story") {
    // With nothing in hand, the goal the corner names as waited on.
    const next = w.hand === -1 ? nextUp() : null;
    return w.hand !== -1 ? nodePrint(w.hand) : next?.is === "locked" ? nodePrint(next.goal) : null;
  }
  const o = orderAt(w, numberIn(id));
  if (!o) return null;
  return {
    card: "order",
    title: o.title,
    from: o.from,
    line: orderLine(o),
    pay: o.pay,
    wants: givenIn(o.want, o.filled),
    full: isFilled(o.want, o.filled),
  };
}

const NUMBERED = ["stops", "crate", "reach", "depot", "span", "ground", "away", "hooks", "range"] as const;
/** The unlocks that are one thing or none: the board, a splitter's flags and its ways in, felling, wide mouths, the order clerk's hand-over. */
const FLAGGED = [
  "board",
  "first",
  "ins",
  "joining",
  "felling",
  "mouths",
  "autohand",
  "tracks",
  "underclock",
  "overclock",
] as const;

/** A kind, or a kind at a grade, or a tunnel at a grade under so many tiles, as `machineRef` names it. */
function machineOf(id: string): MachinePrint | null {
  const [k = "", grade = "1", span = "0"] = id.split(".");
  const kind = numberIn(k);
  if (!isKind(kind)) return null;
  const g = Math.max(1, numberIn(grade));
  if (kind === LEAPFROG && S.tool === kind) {
    return {
      ...machinePrint(kind, g, 0, S.clock ? S.clock.n / S.clock.d : 1),
      arm: { pickup: pickupInHand(), reach: reachInHand(), dir: S.dir },
    };
  }
  return machinePrint(kind, g, Math.max(0, numberIn(span)));
}

/** The unlock a `perk:` reference names, as the rules make it. */
function perkOf(id: string): Unlock | null {
  const [of = "", a = "", b = ""] = id.split(".");
  const flag = FLAGGED.find((f) => f === of);
  if (flag !== undefined) return unlocked({ [flag]: true }, S.world.land)[0] ?? null;
  if (of === "blueprints" && numberIn(a) >= 0 && numberIn(b) >= 0) {
    const u = unlocked({ blueprints: { count: numberIn(a), pieces: numberIn(b) } }, S.world.land)[0];
    return u ? { ...u, says: `${u.says} ${savingPlans()}` } : null;
  }
  if (of === "rocket") return rocketUnlock(numberIn(a), S.world.land);
  if (of === "slots") return numberIn(a) > 0 ? (unlocked({ slots: numberIn(a) }, S.world.land)[0] ?? null) : null;
  const numbered = NUMBERED.find((f) => f === of);
  return numbered !== undefined && numberIn(a) >= 0
    ? (unlocked({ [numbered]: numberIn(a) }, S.world.land)[0] ?? null)
    : null;
}

/** A tier: whether it is open yet. */
const tierPrint = (tier: number): TierPrint => ({ card: "tier", tier, open: tier <= S.world.open.tier });

/** What a finished goal leaves in town, if it leaves anything. */
const giftPrint = (g: Goal): GiftPrint | null => (isNode(g) && NODES[g]?.gift ? { card: "gift", goal: g } : null);

/** A name and picture never need the orders for an item, its deposits, or the progress of a study. */
export function facePrint(kind: string, id: string) {
  const n = numberIn(id);
  if (kind === "item" || kind === "recipe")
    return isItem(n) && (kind === "item" || RECIPE[n]) ? ({ card: "item", item: n } as const) : null;
  if (kind === "node") return isGoal(n) ? ({ card: kind, goal: n, gives: gives(n) } as const) : null;
  if (kind === "plot") {
    const plot = S.world.land.plots.find((p) => p.plot === n);
    return plot ? ({ card: kind, name: plot.name } as const) : null;
  }
  return printOf(`${kind}:${id}`);
}

/** What the card a reference names prints now, or nothing if there is no such card. */
export function printOf(ref: string): Print | null {
  const at = ref.indexOf(":");
  const kind = ref.slice(0, at);
  const id = ref.slice(at + 1);
  const n = numberIn(id);
  switch (kind) {
    case "item":
      return isItem(n) ? itemPrint(n) : null;
    case "step":
      return DEPOT_SHARES[n] === undefined ? null : { card: "step", step: n, tier: S.world.open.tier };
    case "recipe":
      return isItem(n) ? recipePrint(n) : null;
    case "machine":
      return machineOf(id);
    case "tile":
      return tilePrint(n);
    case "plot":
      return isPlot(n) ? plotPrint(n) : null;
    case "node":
      return isGoal(n) ? nodePrint(n) : null;
    case "order":
      return orderPrint(id);
    case "tool": {
      const tool = TOOLS.find((t) => t === id);
      return tool === undefined ? null : { card: "tool", tool };
    }
    case "perk": {
      const unlock = perkOf(id);
      return unlock === null ? null : { card: "perk", unlock };
    }
    case "tier":
      return n >= 0 ? tierPrint(n) : null;
    case "gift":
      return isGoal(n) ? giftPrint(n) : null;
    case "clock":
      return clockPrint(id);
    case "shares":
      return sharesPrint(id);
    case "signs":
      return S.world === S.home && S.visiting === null && shelf.signs?.earned.length
        ? { card: "signs", signs: shelf.signs, names: shelf.towns.map((t) => t.name) }
        : null;
    case "designs":
      return designsPrint();
    default:
      return null;
  }
}

/** Related entries are only needed on the open card. A name in one of its rows costs no further lookups. */
export function related(ref: string, p: Print): readonly Row[] {
  const { land, open } = S.world;
  switch (p.card) {
    case "item":
      return itemRows(land, open, p.item, p.purpose.mentions);
    case "recipe":
      return openedBy(land, open, ref, RECIPE[p.item]?.by);
    case "machine":
      return openedBy(land, open, machineRef(p.kind, p.grade), p.grade > 1 ? p.kind : undefined);
    case "plot":
    case "tool":
    case "perk":
      return openedBy(land, open, ref);
    case "tier":
      return tierRows(land, open, p.tier);
    case "node":
      return goalRows(open, p.goal);
    case "clock":
    case "designs":
    case "gift":
    case "ground":
    case "order":
    case "shares":
    case "signs":
    case "step":
    case "standing":
      return [];
  }
}
