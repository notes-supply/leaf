/**
 * Critters, as a screen of the town: a view over the whole window, the town resting under it. A stage in
 * the middle shows where the party is (`stage.ts`); the party stands at one side and the sightings at the
 * other; a dock opens the walk, the hollow, the dex, the bag, the battles and the trades. On a narrow window the stage is on top and
 * the rest are tabs under it. Leaf decides everything: this sends the game's commands and shows what comes back.
 */
import type { Command, CritterView, SightingView } from "@sequoia-leaf/critters";
import { placeOf, PLACES } from "@sequoia-leaf/critters/places.ts";
import type { Habitat, Jar, Match } from "@sequoia-leaf/critters/shapes.ts";
import { SPECIES } from "@sequoia-leaf/critters/species.ts";
import { critterFrames } from "@sequoia-leaf/figures/critterpics.ts";
import { dialog } from "@sequoia-leaf/kit/dialog.ts";
import { amount, el, icon as glyph, keepingFocus, pic } from "@sequoia-leaf/kit/dom.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { waitingLook } from "@sequoia-leaf/kit/play.ts";
import { balance, watch } from "@sequoia-leaf/kit/purse.ts";
import { coinsText } from "@sequoia-leaf/kit/say.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import type { Pt, Rect } from "@sequoia-leaf/kit/util.ts";

import { hooks } from "../game.ts";
import { button } from "../hud.ts";
import { leafNow } from "../players.ts";
import type { Sprites } from "../sprites.ts";
import { type BattlesAt, battlesPanel, fightSheet, type Watching } from "./battles.ts";
import { broughtSheet } from "./brought.ts";
import { type Catch, catchSheet, jarHeld } from "./catching.ts";
import { type HollowUi, makeHollow } from "./hollow.ts";
import { arrive, boop, changeForm, meet, setOff, stepUp, taken } from "./moments.ts";
import {
  bagPanel,
  dexPanel,
  type Host,
  partyHead,
  partyRows,
  sightingRows,
  sightingsHead,
  walkPanel,
} from "./panels.ts";
import { type CrittersPlay, crittersPlay } from "./play.ts";
import { crsfx } from "./sound.ts";
import { type Actor, inTurn, makeStage, type Shown } from "./stage.ts";
import { dockPic, type DockPicture } from "./things.ts";
import { type End, handAt, showInHand, toss } from "./throw.ts";
import {
  asSetOff,
  type Brought,
  broughtOf,
  calledOf,
  formNo,
  ITEM_WORDS,
  jarOpened,
  kindName,
  kindOf,
  minutesIn,
  placeTitle,
  refusedLine,
  stretchTold,
  until,
} from "./told.ts";
import { makeTrades, type TradesUi } from "./trading.ts";
import type { PageNote, PageView } from "./wire.ts";

const on: { view: { close(): void } | null; opening: boolean; shut: (() => void)[] } = {
  view: null,
  opening: false,
  shut: [],
};
export const crittersOpen = (): boolean => on.view !== null;
/** The town rests under this screen, which covers it whole: whoever draws it hears when it may go on. */
export const onCrittersShut = (fn: () => void): void => void on.shut.push(fn);

/** Whether the page was asked for by this screen's own address. */
export const askedFor = (href: string): boolean => new URL(href).searchParams.has("critters");
function address(open: boolean): void {
  const url = new URL(location.href);
  if (open) url.searchParams.set("critters", "");
  else url.searchParams.delete("critters");
  history.replaceState(history.state, "", `${url.pathname}${url.search.replace(/=(?=&|$)/g, "")}${url.hash}`);
}

export function openCritters(sprites: Sprites): void {
  if (on.view || on.opening) return;
  on.opening = true;
  void (async () => {
    const play = await crittersPlay(crittersOpen);
    if (!("trouble" in play)) await artAhead(play.state);
    on.opening = false;
    if ("trouble" in play) hooks.feed("Critters could not be opened. Try again in a moment.", "coral");
    else on.view ??= makeView(play, sprites);
  })();
}

/**
 * Makes the art of every critter the view opens on, a few to a frame, before the view: made as the view drew its
 * party and sightings, it held the opening's one task 15 ms more on a slow machine drawing without a graphics card.
 */
async function artAhead(v: PageView): Promise<void> {
  const life = scope();
  const shown = [...v.hollow.filter((c) => v.party.includes(c.n)), ...v.sightings];
  const slice = { since: performance.now() };
  const frame = (): Promise<void> => new Promise((done) => life.frame(() => done()));
  await inTurn(shown, async (c) => {
    if (performance.now() - slice.since > 6) {
      await frame();
      slice.since = performance.now();
    }
    critterFrames(c.species, formNo(c.species, c.level), c.moonlit);
  });
  life.close();
}

type Tab = "party" | "sightings" | "walk" | "hollow" | "dex" | "bag" | "battles" | "trades";
const TABS: readonly { id: Tab; name: string; pic: DockPicture; narrow: boolean }[] = [
  { id: "party", name: "Party", pic: "party", narrow: true },
  { id: "sightings", name: "Sightings", pic: "sightings", narrow: true },
  { id: "walk", name: "Walk", pic: "walk", narrow: false },
  { id: "hollow", name: "Hollow", pic: "hollow", narrow: false },
  { id: "dex", name: "Dex", pic: "dex", narrow: false },
  { id: "bag", name: "Bag", pic: "bag", narrow: false },
  { id: "battles", name: "Battles", pic: "battles", narrow: false },
  { id: "trades", name: "Trades", pic: "trades", narrow: false },
];
const narrow = (): boolean => window.innerWidth < 900;
// In milliseconds.
const ASK_AGAIN = 10_000;
// How often the trades are read again while their sheet is open: an offer made by somebody else comes by asking.
const TRADES_AGAIN = 30_000;
// The longest a match holds the screen, in milliseconds of the real clock: the 15 seconds it may be watched for,
// the walk on, the hop at its end, and room for a machine that draws slowly.
const MATCH_MOST = 22_000;
const starterKey = (species: string): string => `k${species}`;

/** Where a match is played: one of the walks' places, the same each time the match is watched. */
const groundOf = (m: Match): Habitat => PLACES[m.seed % PLACES.length]?.habitat ?? "woods";
const matchKey = (m: Match): string => `${m.at} ${m.seed}`;

const sightingShown = (s: SightingView): Shown => ({
  key: `s${s.n}`,
  species: s.species,
  form: formNo(s.species, s.level),
  moonlit: s.moonlit,
  name: kindName(s.species),
});

function makeView(play: CrittersPlay, sprites: Sprites): { close(): void } {
  const life = scope();
  const at = {
    tab: null as Tab | null,
    picked: null as string | null,
    catch: null as Catch | null,
    brought: null as Brought | null,
    /** Those of a walk's party whose change of form has been played. */
    changed: new Set<number>(),
    /** A moment has the stage: the view does not set its scene until it is over. */
    playing: false,
    /** Commands on their way to Leaf: the scene waits for their answers, so what an answer starts is played where it began. */
    sending: 0,
    dex: { id: null as string | null },
    /** A match on the stage: being played, or over and told. */
    fight: null as Watching | null,
    battles: { picking: false, find: "", board: null } as BattlesAt,
    asked: 0,
    /** When Leaf was last asked for what its clock had made due. */
    refreshed: 0,
    /** When Leaf was last asked for the trades. */
    traded: 0,
  };

  const canvas = el("canvas", "cr-stage", { "aria-hidden": "true" });
  const back = button("wood sm", [glyph("back"), "Back to town"], () => close());
  const purse = el("div", "k-plaque cr-purse");
  const top = el(
    "header",
    "cr-top",
    {},
    back,
    el("h1", "k-title big k-over", { text: "Critters" }),
    el("span", "k-grow"),
    purse,
  );
  const free = el("div", "cr-free");
  const party = el("aside", "k-panel cr-side cr-party", { "aria-label": "Party" });
  const sights = el("aside", "k-panel cr-side cr-sights", { "aria-label": "Sightings" });
  const sheet = el("section", "k-panel cr-sheet");
  const ribbon = el("div", "cr-ribbon");
  const told = el("div", "cr-told", { role: "status" });
  const over = el("div", "cr-over", {}, ribbon, told);
  const dock = el("nav", "k-shelf cr-dock", { "aria-label": "Critters" });
  const root = el("div", "", { id: "critters" }, canvas, top, free, party, sights, sheet, over, dock);

  const view = (): PageView => play.state;
  const hollowOf = (n: number): CritterView | undefined => view().hollow.find((c) => c.n === n);

  function say(text: string, tone: "gold" | "coral" | "leaf" = "gold"): void {
    const line = el("div", tone === "gold" ? "k-toast" : `k-toast ${tone}`, { text });
    told.replaceChildren(line);
    life.after(4200, () => line.remove());
  }

  // ---------- the stage ----------

  const stage = makeStage(life, canvas, sprites, {
    free(): Rect {
      const [a, b] = [free.getBoundingClientRect(), canvas.getBoundingClientRect()];
      return { x: a.left - b.left, y: a.top - b.top, w: Math.max(40, a.width), h: Math.max(40, a.height) };
    },
    pressed(a: Actor) {
      if (a.role === "starter") pick(a.species);
      else if (a.role === "critter" && !at.playing) void boop(stage.rig, a);
    },
  });
  const { rig } = stage;

  /** A critter of the party as the stage shows it: as it set off, until its walk is welcomed and its change played. */
  function partyShown(c: CritterView): Shown {
    const v = view();
    const grown = at.brought?.grown.find((g) => g.n === c.n);
    const was = grown && !at.changed.has(c.n) ? grown.from : v.walk ? asSetOff(c, v.walk) : null;
    return {
      key: `c${c.n}`,
      species: c.species,
      form: was?.form ?? formNo(c.species, c.level),
      moonlit: c.moonlit,
      name: was && !c.name ? was.name : calledOf(c),
    };
  }
  function setScene(): void {
    if (at.playing || at.sending > 0) return;
    const v = view();
    const asked = ++at.asked;
    const here = v.party.flatMap((n) => hollowOf(n) ?? []).map(partyShown);
    if (v.hollow.length === 0) {
      void stage.show({
        at: "start",
        starters: v.starters.map((id) => ({
          key: starterKey(id),
          species: id,
          form: 1,
          moonlit: false,
          name: kindName(id),
        })),
      });
    } else if (at.fight) {
      const m = at.fight.match;
      void stage.show({ at: "fight", habitat: groundOf(m), key: matchKey(m), seed: m.seed, stand: at.fight.stand });
    } else if (at.catch) {
      const c = at.catch;
      const habitat = placeOf(c.sighting.place)?.habitat ?? "woods";
      void (async () => {
        await stage.show({ at: "catch", habitat, sighting: sightingShown(c.sighting), seed: c.sighting.n });
        const jar = jarHeld(c, view().bag);
        if (asked !== at.asked || at.catch !== c || c.busy || (c.came && c.came.is !== "slipped")) return;
        if (jar) inHand(c, jar);
        else rig.draws(null);
      })();
    } else if (v.walk && v.walk.home === null) {
      void stage.show({ at: "walk", habitat: placeOf(v.walk.place)?.habitat ?? "woods", party: here });
    } else void stage.show({ at: "home", party: here });
  }

  /** The jar waits in the hand, and may be picked up and flung: it goes where it is carried, and flies from where it is let go. */
  function inHand(c: Catch, jar: Jar): void {
    const honey = c.honey && view().bag.honey > 0;
    const drag = { from: null as Pt | null, at: null as Pt | null, far: 0 };
    showInHand(rig, jar, honey, () => drag.at);
    rig.grabs((kind, p) => {
      if (kind === "down") {
        const hand = handAt(rig);
        if (c.busy || Math.abs(p.x - hand.x) > 12 || p.y < hand.y - 22 || p.y > hand.y + 8) return false;
        Object.assign(drag, { from: p, at: p, far: 0 });
        sfx.pop();
        return true;
      }
      if (!drag.from) return false;
      drag.far = Math.max(drag.far, Math.hypot(p.x - drag.from.x, p.y - drag.from.y));
      drag.at = p;
      rig.wake();
      if (kind === "up") {
        const flung = drag.far > 8 && p.y < drag.from.y - 4;
        Object.assign(drag, { from: null, at: null });
        if (flung) void throwNow(p);
      }
      return true;
    });
  }

  // ---------- commands ----------

  async function send(
    command: Command,
    onButton: HTMLElement | null = null,
    coins = 0,
    predict?: (v: PageView) => PageView,
  ): Promise<readonly PageNote[] | null> {
    at.sending++;
    const answer = await waitingLook(onButton, play.send(command, predict, coins)).finally(() => at.sending--);
    if ("refused" in answer) {
      sfx.no();
      say(await refusedLine(answer.refused), "coral");
      render();
      return null;
    }
    for (const note of answer.notes) heard(note);
    render();
    return answer.notes;
  }

  function heard(note: PageNote): void {
    if (note.t === "set_off") void leaving();
    else if (note.t === "home") void homecoming(note);
    else if (note.t === "matched") void showMatch(note.match);
    else if (note.t === "bought") {
      sfx.buy();
      say(`Bought ${note.count} ${ITEM_WORDS[note.item].name.toLowerCase()} for ${coinsText(note.coins)}.`);
    } else if (note.t === "freed") say("It has gone back to the woods.", "leaf");
  }

  async function during(moment: () => Promise<void>): Promise<void> {
    at.playing = true;
    try {
      await moment();
    } finally {
      at.playing = false;
      if (!life.closed) {
        render();
        void stage.resize();
      }
    }
  }

  /** The sheet has changed what is free of the stage: the stage fits itself again before anything is played on it. */
  async function settled(): Promise<void> {
    renderSheet();
    await stage.resize();
  }

  const leaving = (): Promise<void> =>
    during(async () => {
      at.tab = null;
      await settled();
      if (stage.scene() === "home") await setOff(rig);
    });

  /** A walk welcomed home: the party comes in as it left, what it brought is told, and each change of form is played. */
  const homecoming = (note: Extract<PageNote, { t: "home" }>): Promise<void> =>
    during(async () => {
      const brought = broughtOf(note.walk, view());
      Object.assign(at, { brought, changed: new Set<number>(), tab: null, catch: null });
      const here = view()
        .party.flatMap((n) => hollowOf(n) ?? [])
        .map(partyShown);
      renderSides();
      await settled();
      await stage.show({ at: "home", party: here });
      await arrive(rig);
      const changing = brought.grown.filter((g) => g.to.form !== g.from.form);
      await inTurn(changing, async (g) => {
        if (life.closed) return;
        await rig.after(0.9);
        await changeForm(rig, `c${g.n}`, g.to.form, hollowOf(g.n)?.name?.text ?? g.to.name);
        at.changed.add(g.n);
        render();
      });
      for (const g of brought.grown) at.changed.add(g.n);
    });

  /**
   * A match takes the stage, just fought or one of the last watched again: both parties come on and the fight is
   * played from what the match keeps. Its result is told at the end, whatever was skipped and whatever went wrong.
   */
  const showMatch = (match: Match): Promise<void> =>
    during(async () => {
      const asked = { skip: false };
      const w: Watching = {
        match,
        over: false,
        skip: () => {
          asked.skip = true;
        },
        stand: () => {},
      };
      Object.assign(at, { fight: w, tab: null, catch: null, brought: null });
      at.battles.picking = false;
      try {
        // The sheet under a match is laid out first: the stage measures what it leaves free as it shows the match.
        render();
        const playing = (async () => {
          const { watchMatch } = await import("./fightplay.ts");
          if (life.closed || at.fight !== w) return;
          const played = watchMatch(rig, match);
          Object.assign(w, { stand: played.stand, skip: played.skip });
          if (asked.skip) played.skip();
          await stage.show({
            at: "fight",
            habitat: groundOf(match),
            key: matchKey(match),
            seed: match.seed,
            stand: w.stand,
          });
          await played.run();
        })();
        // Whatever the stage does, a match reaches its end: past its time on the real clock it is skipped and told.
        // Its playing is waited for no longer, and whatever becomes of it after that is let be.
        void playing.then(undefined, () => undefined);
        const timer = { off: (): void => {} };
        const late = new Promise<"late">((done) => {
          timer.off = life.after(MATCH_MOST, () => done("late"));
        });
        if ((await Promise.race([playing, late])) === "late") w.skip?.();
        timer.off();
        if (!life.closed && at.fight === w) crsfx.matched(match.result);
      } finally {
        w.over = true;
        w.skip = null;
      }
    });

  function endFight(): void {
    at.fight = null;
    at.tab = "battles";
    sfx.close();
    render();
  }

  function pick(species: string): void {
    if (at.playing || view().hollow.length > 0) return;
    at.picked = species;
    sfx.tap();
    const rest = rig.hollow()?.fore.y;
    if (rest !== undefined) stepUp(rig, starterKey(species), rest);
    render();
  }

  const take = (b: HTMLElement): Promise<void> =>
    during(async () => {
      const species = at.picked;
      if (species === null) return;
      const answer = await waitingLook(b, play.send({ do: "start", species }));
      if ("refused" in answer) {
        sfx.no();
        say(await refusedLine(answer.refused), "coral");
        return;
      }
      renderSheet();
      await taken(rig, starterKey(species));
      at.picked = null;
    });

  // ---------- catching ----------

  function catching(n: number): void {
    const s = view().sightings.find((x) => x.n === n);
    if (!s || at.playing || at.catch?.busy) return;
    at.catch = { sighting: s, jar: jarOpened(n, at.catch), honey: false, busy: false, came: null };
    at.brought = null;
    at.fight = null;
    sfx.open();
    render();
  }

  /** Throws the jar in hand, from where a hand let it go if it was flung. */
  async function throwNow(from: Pt | null = null): Promise<void> {
    const c = at.catch;
    const v = view();
    const jar = c && jarHeld(c, v.bag);
    const target = c && rig.actor(`s${c.sighting.n}`);
    if (!c || !jar || !target || c.busy || at.playing) return;
    const honey = c.honey && v.bag.honey > 0;
    const isNew = !v.caught.includes(c.sighting.species);
    c.busy = true;
    c.came = null;
    at.playing = true;
    render();
    const thrown = toss(rig, target, jar, honey, from);
    const answer = await play.send({ do: "throw", sighting: c.sighting.n, jar, honey });
    const note = "notes" in answer ? answer.notes.find((x) => x.t === "caught" || x.t === "slipped") : undefined;
    const end: End =
      note?.t === "caught"
        ? { is: "caught", feel: note.critter.moonlit ? "moonlit" : isNew ? "new" : "catch" }
        : note?.t === "slipped"
          ? { is: note.throwsLeft > 0 ? "slipped" : "gone" }
          : { is: "refused" };
    thrown.end(end);
    await thrown.done;
    if ("refused" in answer) {
      sfx.no();
      say(await refusedLine(answer.refused), "coral");
    }
    c.busy = false;
    at.playing = false;
    if (life.closed) return;
    if (note?.t === "caught")
      c.came = {
        is: "caught",
        critter: note.critter,
        feel: end.is === "caught" ? end.feel : "catch",
        caught: view().caught.length,
      };
    else if (note?.t === "slipped" && note.throwsLeft > 0) c.came = { is: "slipped", left: note.throwsLeft };
    else if (note?.t === "slipped") c.came = { is: "gone", name: kindName(c.sighting.species) };
    render();
  }

  async function leave(b: HTMLElement): Promise<void> {
    const n = at.catch?.sighting.n;
    if (n !== undefined && (await send({ do: "leave", sighting: n }, b))) endCatch();
  }

  function endCatch(): void {
    if (at.catch?.busy) return;
    at.catch = null;
    sfx.close();
    render();
  }

  // ---------- what stands round the stage ----------

  const host: Host = {
    life,
    view,
    now: leafNow,
    send,
    catching,
    critter: (n) => hollow.open(n),
    render: () => render(),
  };
  const hollow: HollowUi = makeHollow(host, root, {
    show() {
      at.tab = "hollow";
      if (at.fight?.over) at.fight = null;
      render();
    },
    walking: () => view().walk !== null && view().walk?.home === null,
  });
  const trades: TradesUi = makeTrades(
    { ...host, me: () => member()?.id ?? "", say, refresh: () => void play.refresh() },
    root,
  );

  type Sheet = "start" | "fight" | "catch" | "brought" | Tab | null;
  function sheetNow(): Sheet {
    if (view().hollow.length === 0 || at.picked !== null) return "start";
    if (at.fight) return "fight";
    if (at.catch) return "catch";
    if (at.brought) return "brought";
    const tab = at.tab !== null && (narrow() || !TABS.find((t) => t.id === at.tab)?.narrow) ? at.tab : null;
    return tab ?? (narrow() ? "party" : null);
  }

  function starters(): HTMLElement[] {
    const cards = view().starters.flatMap((id) => {
      const kind = kindOf(id);
      if (!kind) return [];
      const card = el(
        "button",
        "k-card cr-starter",
        { type: "button", "aria-pressed": String(at.picked === id) },
        el("b", "k-title", { text: kind.name }),
        el("span", "k-read", { text: kind.is }),
        el("span", "k-d", { text: kind.quip }),
      );
      card.dataset.keep = id;
      life.on(card, "click", () => pick(id));
      return [card];
    });
    const name = at.picked === null ? null : kindName(at.picked);
    const mine = view().hollow.length > 0;
    const go = button("wide", [name === null ? "Pick one" : mine ? `${name} is yours` : `Take ${name}`], (b) => {
      if (!mine) void take(b);
    });
    if (name === null || mine) go.classList.add("off");
    return [el("div", "k-title big", { text: "Pick your first critter" }), el("div", "cr-starters", {}, ...cards), go];
  }

  function sheetBody(kind: Exclude<Sheet, null>): { title: string | null; body: (HTMLElement | null)[] } {
    switch (kind) {
      case "start":
        return { title: null, body: starters() };
      case "fight":
        return {
          title: null,
          body: at.fight
            ? fightSheet(at.fight, {
                skip: () => at.fight?.skip?.(),
                done: endFight,
                again() {
                  if (at.fight && !at.playing) void showMatch(at.fight.match);
                },
              })
            : [],
        };
      case "catch":
        return at.catch
          ? {
              title: null,
              body: catchSheet(host, at.catch, {
                throw: () => void throwNow(),
                leave: (b) => void leave(b),
                back: endCatch,
                next() {
                  const next = view().sightings[0];
                  at.catch = null;
                  if (next) catching(next.n);
                  else render();
                },
                see(n) {
                  at.catch = null;
                  hollow.open(n);
                },
                bag() {
                  at.catch = null;
                  at.tab = "bag";
                  render();
                },
              }),
            }
          : { title: null, body: [] };
      case "brought":
        return at.brought
          ? {
              title: null,
              body: broughtSheet(host, at.brought, at.changed, () => {
                at.brought = null;
                render();
              }),
            }
          : { title: null, body: [] };
      case "party":
        return { title: null, body: [partyHead(view()), el("div", "k-body k-scroll", {}, ...partyRows(host))] };
      case "sightings":
        return { title: null, body: [sightingsHead(view()), el("div", "k-body k-scroll", {}, ...sightingRows(host))] };
      case "walk":
        return { title: "Walk", body: walkPanel(host) };
      case "hollow":
        return { title: "Hollow", body: hollow.panel() };
      case "dex":
        return { title: "Dex", body: dexPanel(host, at.dex) };
      case "bag":
        return { title: "Bag", body: bagPanel(host) };
      case "trades":
        return { title: "Trades", body: trades.panel() };
      case "battles":
        return {
          title: "Battles",
          body: battlesPanel(host, at.battles, {
            watch(m) {
              if (!at.playing) void showMatch(m);
            },
          }),
        };
    }
  }

  const drawn = { sheet: "", sides: "", dock: "" };
  function renderSheet(): void {
    const kind = sheetNow();
    sheet.hidden = kind === null;
    root.dataset.sheet = kind ?? "";
    root.classList.toggle("moment", kind === "start" || kind === "fight" || kind === "catch" || kind === "brought");
    // An offer is made at a table as wide and tall as the hollow's sheet.
    root.classList.toggle("tabling", kind === "trades" && trades.atTable());
    if (kind === null) {
      drawn.sheet = "";
      sheet.replaceChildren();
      return;
    }
    // What scrolls in the sheet stays where it was scrolled to while the sheet shows the same thing.
    const scrollers = (): Element[] => [...sheet.querySelectorAll(".k-scroll, .cr-shelf")];
    const scrolled = drawn.sheet === kind ? scrollers().map((n) => n.scrollTop) : [];
    drawn.sheet = kind;
    keepingFocus(sheet, () => {
      const { title, body } = sheetBody(kind);
      const kids = body.filter((n) => n !== null);
      if (title === null) sheet.replaceChildren(...kids);
      else {
        const x = el("button", "k-btn wood icon sm cr-x", { type: "button", "aria-label": "Close" }, glyph("close"));
        life.on(x, "click", () => openTab(null));
        sheet.replaceChildren(
          el("header", "k-head", {}, el("h2", "k-title", { text: title }), x),
          el("div", "k-body k-scroll", {}, ...kids),
        );
      }
    });
    scrollers().forEach((n, i) => {
      n.scrollTop = kind === "walk" && view().walk && i === 0 ? n.scrollHeight : (scrolled[i] ?? 0);
    });
  }

  function renderSides(): void {
    const v = view();
    const started = v.hollow.length > 0 && at.picked === null;
    party.hidden = sights.hidden = !started;
    if (!started) return;
    // Drawn again only when what they show has changed: a row under a press stays the row that was pressed.
    const key = JSON.stringify([
      v.party.map((n) => hollowOf(n)).map((c) => [c?.n, c?.xp, c?.name?.text]),
      v.walk && [v.walk.n, v.walk.stretches.length, v.walk.home?.at],
      v.sightings.map((x) => [x.n, x.throws]),
      v.caught.length,
      at.brought === null,
      [...at.changed],
    ]);
    if (key === drawn.sides) return;
    drawn.sides = key;
    party.replaceChildren(partyHead(v), el("div", "k-body k-scroll", {}, ...partyRows(host)));
    sights.replaceChildren(sightingsHead(v), el("div", "k-body k-scroll", {}, ...sightingRows(host)));
  }

  /** Over the stage while a walk is out: where, and how long is left; once it is back, the way to welcome it. */
  function renderRibbon(): void {
    const walk = view().walk;
    // A sheet as tall as the stage (the hollow, the dex) would lie under it, and the trading table leaves the stage
    // no room for it on any window: it waits for the sheet to shut.
    const kind = sheetNow();
    const table = kind === "trades" && trades.atTable();
    const tall = table || (!narrow() && (kind === "hollow" || kind === "dex"));
    const shows = walk !== null && !at.catch && !at.brought && !at.playing && !at.fight && !tall;
    ribbon.hidden = !shows;
    if (!walk || !shows) return;
    const place = placeOf(walk.place);
    const name = el("b", "cr-name", { text: place ? placeTitle(place) : "A walk" });
    if (walk.home === null) {
      const left = el("span", "k-gold", { text: `${until(walk.until, leafNow())} left` });
      left.dataset.until = String(walk.until);
      const last = walk.stretches.at(-1);
      const news = last
        ? el("div", "k-toast cr-last", {
            text: `${minutesIn(last.at, walk.from)} in. ${stretchTold(last).lines.join(" ")}`,
          })
        : null;
      ribbon.replaceChildren(el("div", "k-plaque cr-out", {}, name, left), ...(news ? [news] : []));
      return;
    }
    const welcome = button("", ["Welcome them home"], (b) => void send({ do: "home" }, b));
    welcome.dataset.keep = "welcome";
    ribbon.replaceChildren(
      el("div", "k-plaque cr-out", {}, el("span", "", { text: "Your party is back from" }), name),
      welcome,
    );
  }

  function dockSub(id: Tab): string {
    const v = view();
    if (id === "walk") return v.walk ? (v.walk.home ? "Home" : until(v.walk.until, leafNow())) : "";
    if (id === "hollow") return String(v.hollow.length);
    if (id === "dex") return `${v.caught.length}/${SPECIES.length}`;
    if (id === "party") return String(v.party.length);
    if (id === "sightings") return String(v.sightings.length);
    // The rating, once a match has moved it; not while a match is being played, which it would give away.
    const playing = at.fight !== null && !at.fight.over;
    if (id === "battles" && !playing && v.battles.won + v.battles.lost + v.battles.drawn > 0)
      return String(v.battles.rating);
    // The offers that wait for this player's answer.
    if (id === "trades" && trades.waiting() > 0) return String(trades.waiting());
    return "";
  }
  function renderDock(): void {
    const v = view();
    dock.hidden = v.hollow.length === 0 || at.picked !== null;
    const now = sheetNow();
    dock.replaceChildren(
      ...TABS.map((t) => {
        const waits =
          (t.id === "walk" && v.walk?.home != null) ||
          (t.id === "sightings" && v.sightings.length > 0) ||
          (t.id === "trades" && trades.waiting() > 0);
        const b = el(
          "button",
          `k-btn wood cr-tab${t.narrow ? " narrow" : ""}${waits ? " waits" : ""}`,
          { type: "button", "aria-pressed": String(now === t.id), "aria-label": t.name },
          pic(dockPic(t.pic), 2),
          el("span", "cr-tabname", { text: t.name }),
          el("span", "cr-tabsub", { text: dockSub(t.id) }),
        );
        b.dataset.keep = t.id;
        b.dataset.tab = t.id;
        life.on(b, "click", () => openTab(now === t.id && !narrow() ? null : t.id));
        return b;
      }),
    );
  }

  function openTab(tab: Tab | null): void {
    if (at.catch?.busy || at.playing) return;
    at.catch = null;
    at.brought = null;
    at.fight = null;
    at.tab = tab;
    if (tab === "trades") readTrades();
    if (tab === null) sfx.close();
    else sfx.tap();
    render();
  }

  function render(): void {
    const v = view();
    root.classList.toggle("starting", v.hollow.length === 0 || at.picked !== null);
    renderSides();
    keepingFocus(dock, renderDock);
    renderSheet();
    keepingFocus(ribbon, renderRibbon);
    setScene();
  }

  function tick(): void {
    const now = leafNow();
    const v = view();
    for (const node of root.querySelectorAll<HTMLElement>("[data-until]")) {
      const at2 = Number(node.dataset.until);
      if (at2 > 0) node.textContent = `${until(at2, now)} left`;
    }
    const walkTab = dock.querySelector<HTMLElement>('[data-tab="walk"] .cr-tabsub');
    if (walkTab) walkTab.textContent = dockSub("walk");
    if (sheetNow() === "trades" && !document.hidden && performance.now() - at.traded > TRADES_AGAIN) readTrades();
    // A walk comes home, and a clay jar back, by Leaf's clock: once it should have, Leaf is asked.
    const due = (v.walk && v.walk.home === null && now >= v.walk.until) || (v.clay.next !== null && now >= v.clay.next);
    if (!due || at.playing || document.hidden || performance.now() - at.refreshed < ASK_AGAIN) return;
    at.refreshed = performance.now();
    void play.refresh();
  }

  function readTrades(): void {
    at.traded = performance.now();
    void trades.load();
  }

  function purseNow(): void {
    purse.replaceChildren(amount("coin", balance().coins));
  }

  // ---------- the view ----------

  function back1(): void {
    if (hollow.back()) return;
    if (at.fight?.over) endFight();
    else if (at.fight) at.fight.skip?.();
    else if (at.catch) endCatch();
    else if (at.brought && !at.playing) {
      at.brought = null;
      render();
    } else if (sheetNow() === "trades" && trades.back()) return;
    else if (at.tab !== null && !narrow()) openTab(null);
    else close();
  }
  function close(): void {
    done();
    stage.close();
    life.close();
    root.remove();
    on.view = null;
    address(false);
    sfx.close();
    for (const fn of on.shut) fn();
  }

  // Filled before it is shown, so the page lays it out once, as it takes the focus, not again for the stage's size.
  render();
  purseNow();
  document.body.append(root);
  const done = dialog(root, "Critters", back1, (e) => {
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    return step !== 0 && !e.shiftKey && !(e.target instanceof HTMLInputElement) && hollow.step(step);
  });
  address(true);
  life.hold(
    watch(() => {
      purseNow();
      if (sheetNow() === "bag") renderSheet();
    }),
  );
  const seen = { walk: view().walk?.n ?? 0, stretches: view().walk?.stretches.length ?? 0 };
  life.hold(
    play.onState((v) => {
      const walk = v.walk;
      const more = walk !== null && walk.n === seen.walk && walk.stretches.length > seen.stretches;
      Object.assign(seen, { walk: walk?.n ?? 0, stretches: walk?.stretches.length ?? 0 });
      // A meeting that falls while the walk is watched is played on the way, once. It takes the stage before the
      // view is drawn again, so the scene is not set anew under it.
      const meeting = more ? walk.stretches.at(-1)?.meeting : null;
      if (meeting && !at.playing && at.sending === 0 && stage.scene() === "walk" && !at.catch) {
        const wild = meeting.wild.map((w, i) => ({
          key: `w${i}`,
          species: w.species,
          form: formNo(w.species, w.level),
          moonlit: false,
          name: kindName(w.species),
        }));
        void during(() => meet(rig, wild, meeting.won));
      }
      render();
    }),
  );
  // Whatever changes the free part of the stage (the window, a moment's sheet coming or going) has it fit itself again.
  life.observe([free, canvas], "size", () => {
    if (!at.playing) void stage.resize();
  });
  life.on(window, "resize", () => render());
  life.every(1000, tick);
  void stage.resize();
  sfx.open();
  void play.refresh();
  // Read once as the screen opens, for the offers that wait: the dock says how many.
  readTrades();
  return { close };
}
