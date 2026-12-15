import { seedOf } from "@sequoia-leaf/country";
import { reachedPlots, type Yard } from "@sequoia-leaf/factory";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { outside } from "@sequoia-leaf/kit/net.ts";
import { report } from "@sequoia-leaf/kit/report.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

/**
 * The chooser: a screen of its own over the yard (the yard's camera does not move) where the player
 * chooses the site their yard will stand on. The map of Guild Town's country
 * (`map.ts`) beside a panel (`panel.ts`); Leaf's word on the sites (`routes.ts`) kept as one value
 * (`choosing.ts`); a site's land made on the page as Leaf will make it (`land.ts`).
 *
 * Opened, it fetches what it needs of the plan from Leaf once for the page's life (the waters, the
 * base, the capital's part and its far map: about 2 MB, kept by the browser for good) and asks Leaf
 * which sites the player may take and who has which. What Leaf is still working out is shown as that
 * and asked again when Leaf says. Taking a site is one press; Leaf's answer opens the page again,
 * on the yard in its home. Closed, it keeps what it fetched and stops asking.
 */
import { wordPixels } from "../map/plates.ts";
import {
  type Bounds,
  kept,
  LAND_LEVEL,
  type MapView,
  panned,
  perTile,
  pinched,
  pixelOf,
  showing,
  stepped,
  tileAt,
} from "../map/zoom.ts";
import { iconButton } from "../ui/parts.ts";
import { type Choosing, type Event, STARTING, step, takeable } from "./choosing.ts";
import { moveMap } from "./gestures.ts";
import { ownedTiles, Previews, staysWhy } from "./land.ts";
import { type Acts, friendBody, legend, listBody, otherHomeTowns, type Shown, siteBody, siteName } from "./panel.ts";
import { CAPITAL, type Choice, type Homes, homesOn } from "./routes.ts";
import { marksOf, reachBox } from "./sites.ts";
import { nearFriend, nextAfter, suggest } from "./suggest.ts";
import { type Saving, takeSite } from "./take.ts";
import { openTown, type Town, withLarger } from "./town.ts";

/** Milliseconds a frame spends on the plan's parts and the sites' rings while the map opens. */
const WORK_MS = 8;
/** Device pixels to a CSS pixel. */
const dpr = (): number => window.devicePixelRatio || 1;
/** The step a site pressed from the panel is shown at, as near as it may be: a street, its name on it. */
const STREET = LAND_LEVEL + 1;
/** CSS pixels round a tap within which a site is pressed: a fingertip. */
const FINGER = 14;
/** Milliseconds the page waits after "Site 37 is your home" before it opens the yard there. */
const OPEN_AFTER = 1200;
/** Milliseconds between asking Leaf who has which site while the chooser is up (Leaf lets a browser keep the answer 5 seconds). */
const CLAIMS_EVERY = 10_000;

/** A home taken: its site's number and name, and the id of the land shown for it beside the one Leaf kept. */
export interface Took {
  readonly number: number;
  readonly name: string;
  readonly shown: string | null;
  readonly leaf: string;
}

/**
 * What the chooser asks of the page: the yard as it is now (null for none), the yard saved before a
 * take (`saveForHome`), and what to do once the player has a home (with what they took, if they took
 * it here) before the page opens again.
 */
export interface ChooserHooks {
  yard(): Yard | null;
  /** The member's id: the suggestions are drawn by it (`seedOf`), the same ones each time. */
  member(): string;
  save(most: number): Promise<Saving>;
  housed(took: Took | null): void;
}

export class Chooser {
  readonly #hooks: ChooserHooks;
  readonly #homes: Homes;
  readonly #root: HTMLElement;
  readonly #canvas: HTMLCanvasElement;
  readonly #main: HTMLElement;
  readonly #friendBox: HTMLElement;
  readonly #found: HTMLElement;
  readonly #foot: HTMLElement;
  readonly #title: HTMLElement;
  #life: Scope | null = null;
  #town: Town | null = null;
  #loading: Promise<void> | null = null;
  #c: Choosing = STARTING;
  #view: MapView = { x: 0, y: 0, level: 0, w: 1, h: 1 };
  /** A pinch's or the wheel's factor gathered toward the next step. */
  #held = 1;
  #friend = "";
  readonly #previews: Previews;
  /** Milliseconds from the chooser first opening to the town on its map, every outline made; null until then. */
  #openedMs: number | null = null;
  #openedAt = 0;
  /** What was shown last, and for which state, yard and changes to it. */
  #lastShown: {
    readonly c: Choosing;
    readonly yard: Yard | null;
    readonly key: string;
    readonly shown: Shown;
  } | null = null;
  /** The record id of the land shown for the site taken, and the one Leaf answered the take with. */
  #checked: { readonly shown: string; readonly leaf: string } | null = null;
  #framed = false;
  /** The other towns that take homes, by name: worked out once, the first time the panel is shown. */
  #others: readonly string[] | null = null;
  /** Whether what the map shows changed since it was last drawn (a pan, a step, a mark); a picture made draws it again too. */
  #stale = true;

  constructor(hooks: ChooserHooks, homes: Homes = homesOn()) {
    this.#hooks = hooks;
    this.#homes = homes;
    this.#previews = new Previews(() => hooks.yard());
    this.#canvas = el("canvas", "choose-map", { "aria-label": "Map of the sites" });
    // A yard that stands on a land of its own is in its home: the chooser moves it.
    const yard = hooks.yard();
    this.#c = { ...STARTING, moving: yard !== null && yard.land.id !== undefined };
    this.#title = el("h2", "k-title", { id: "choose-title", text: this.#heading() });
    this.#main = el("div", "choose-main");
    this.#found = el("div", "choose-found");
    this.#foot = el("div", "choose-foot");
    const input = el("input", "k-field", {
      type: "text",
      placeholder: "A friend's name",
      "aria-label": "A friend's name",
    });
    this.#friendBox = el("div", "choose-friend", {}, el("p", "k-label", { text: "Near a friend" }), input);
    const close = iconButton("wood sm", icon("close"), "Later", () => this.close());
    const zoom = el(
      "div",
      "choose-zoom",
      {},
      el("button", "k-btn wood sm", {
        type: "button",
        "aria-label": "Nearer",
        text: "+",
        onClick: () => this.#zoomBy(1.6),
      }),
      el("button", "k-btn wood sm", {
        type: "button",
        "aria-label": "Further",
        text: "-",
        onClick: () => this.#zoomBy(1 / 1.6),
      }),
    );
    const side = el(
      "aside",
      "choose-side k-panel",
      {},
      el("header", "k-head", {}, this.#title, close),
      el("div", "k-body k-scroll", {}, this.#main, this.#friendBox, this.#found, legend()),
      this.#foot,
    );
    this.#root = el(
      "div",
      "choose",
      { role: "dialog", "aria-labelledby": "choose-title", tabindex: "-1", hidden: true },
      el("div", "choose-mapbox", {}, this.#canvas, zoom),
      side,
    );
    const page = scope();
    page.on(input, "input", () => {
      this.#friend = input.value;
      this.#redraw();
    });
    // Keys pressed in the chooser are its own: the yard's, heard on the window, never hear them.
    page.on(this.#root, "keydown", (e) => {
      e.stopPropagation();
      this.#key(e);
    });
  }

  /** Whether it is up. */
  get open(): boolean {
    return this.#life !== null;
  }

  /** What a review page reads of it: the view, the site pressed by its number, the stage, what is said, and how many sites have each mark. */
  get seen(): {
    view: MapView;
    picked: number | null;
    stage: string;
    said: string | null;
    marks: Record<string, number>;
    checked: { readonly shown: string; readonly leaf: string } | null;
    timings: { readonly opened: number | null; readonly land: number | null };
  } {
    const town = this.#town;
    const marks: Record<string, number> = {};
    if (town !== null) for (const m of this.#shown(town).marks.values()) marks[m.is] = (marks[m.is] ?? 0) + 1;
    const picked = this.#c.picked === null ? null : (town?.byId.get(this.#c.picked)?.number ?? null);
    const land = this.#previews.lastMs;
    return {
      view: this.#view,
      picked,
      stage: this.#c.stage.is,
      said: this.#c.said,
      marks,
      checked: this.#checked,
      timings: { opened: this.#openedMs, land },
    };
  }

  /** Whether the town is open on the map, every picture its view shows made. */
  get ready(): boolean {
    return this.#town?.drawing.made(this.#view) === true;
  }

  /** Presses a site by its number in the town, as the panel's list does (null lets go). */
  press(number: number | null): void {
    const f = number === null ? undefined : this.#town?.facts.find((x) => x.number === number);
    this.#pick(f?.site ?? null);
  }

  /** The number of the first site (the nearest the square) with a mark; null for none. */
  firstWith(mark: string): number | null {
    const town = this.#town;
    if (town === null) return null;
    const marks = this.#shown(town).marks;
    return town.facts.find((f) => marks.get(f.site)?.is === mark)?.number ?? null;
  }

  /** Where a site's middle is on the canvas, in CSS pixels, by its number; null for none. */
  whereIs(number: number): { x: number; y: number } | null {
    const f = this.#town?.facts.find((x) => x.number === number);
    if (f === undefined) return null;
    const at = pixelOf(this.#view, f.x + f.w / 2, f.y + f.h / 2);
    return { x: at.x / dpr(), y: at.y / dpr() };
  }

  /** Moves the map to look at a tile at a step of its zoom (`LEVELS`), kept to the town. */
  look(x: number, y: number, level: number): void {
    this.#move({ ...this.#view, x, y, level });
  }

  /** Paints the map now, for a review page that times frames from inside its own frame loop; says how many milliseconds it took. */
  paintTimed(): number {
    const began = performance.now();
    this.#paint();
    return performance.now() - began;
  }

  /** Puts the chooser up over the yard, opening the town the first time. */
  show(): void {
    if (this.#life !== null) return;
    const life = scope();
    this.#life = life;
    if (!this.#root.isConnected) document.body.append(this.#root);
    this.#root.hidden = false;
    document.body.classList.add("choosing");
    sfx.open();
    life.observe(this.#canvas, "size", () => this.#fit());
    moveMap(life, this.#canvas, {
      pan: (dx, dy) => this.#move(panned(this.#view, dx * dpr(), dy * dpr(), this.#bounds())),
      zoom: (by, sx, sy) => this.#pinch(by, sx * dpr(), sy * dpr()),
      tap: (sx, sy) => this.#tap(sx * dpr(), sy * dpr()),
    });
    // A key pressed with nothing of the chooser focused is the chooser's too.
    life.on(
      window,
      "keydown",
      (e) => {
        if (e.target instanceof Node && this.#root.contains(e.target)) return;
        e.stopPropagation();
        this.#key(e);
      },
      { capture: true },
    );
    this.#root.focus({ preventScroll: true });
    this.#fit();
    if (this.#loading === null) this.#openedAt = performance.now();
    this.#loading ??= this.#load();
    void this.#loading.then(() => this.#ask());
    // Who has which, asked again while the chooser is up: a site somebody takes meanwhile is marked theirs.
    life.every(
      CLAIMS_EVERY,
      () => {
        if (this.#town !== null) void this.#homes.claims(CAPITAL).then((claims) => this.#do({ do: "claims", claims }));
      },
      "site claims",
    );
    this.#redraw();
  }

  /** Opens the chooser at a site (pressed on the far map, `ui/place-card.ts`): picked once its town is in. */
  showAt(site: number): void {
    this.show();
    void this.#loading?.then(() => this.#pick(site));
  }

  /** Takes the chooser down; what it fetched is kept for the next time. */
  close(): void {
    if (this.#life === null || this.#c.stage.is === "taking") return;
    this.#life.close();
    this.#life = null;
    this.#framed = false;
    this.#root.hidden = true;
    document.body.classList.remove("choosing");
    sfx.close();
  }

  /** The keys the yard would hear are the chooser's while it is up: Escape steps back, plus and minus zoom. */
  #key(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement && e.key !== "Escape") return;
    if (e.key === "Escape") {
      e.preventDefault();
      if (this.#c.picked !== null) this.#do({ do: "pick", site: null });
      else this.close();
    } else if (e.key === "+" || e.key === "=") this.#zoomBy(1);
    else if (e.key === "-") this.#zoomBy(-1);
  }

  #bounds(): Bounds {
    return this.#town?.drawing.bounds ?? { x0: 0, y0: 0, x1: 1, y1: 1 };
  }

  /** A step nearer (1) or further (-1) about the middle. */
  #zoomBy(steps: number): void {
    this.#move(stepped(this.#view, steps, this.#view.w / 2, this.#view.h / 2, this.#bounds()));
  }

  /** A pinch or the wheel: whole steps, once the factor gathered reaches the next. */
  #pinch(by: number, sx: number, sy: number): void {
    const p = pinched(this.#view, this.#held, by);
    this.#held = p.held;
    if (p.steps !== 0) this.#move(stepped(this.#view, p.steps, sx, sy, this.#bounds()));
  }

  /**
   * A view kept to the town: its middle on the town, and never further out than the nearest step that
   * holds the whole town (further, the town would be a speck in the middle of the screen).
   */
  #kept(v: MapView): MapView {
    const least = showing(v, this.#bounds(), this.#bounds(), undefined, undefined, 1).level;
    return kept({ ...v, level: Math.max(least, v.level) }, this.#bounds());
  }

  #move(v: MapView): void {
    this.#view = this.#kept(v);
    this.#frame();
  }

  /** The canvas sized to its box, in device pixels; the view keeps its middle. */
  #fit(): void {
    const r = this.#canvas.getBoundingClientRect();
    const [w, h] = [Math.max(1, Math.round(r.width * dpr())), Math.max(1, Math.round(r.height * dpr()))];
    if (this.#canvas.width !== w) this.#canvas.width = w;
    if (this.#canvas.height !== h) this.#canvas.height = h;
    this.#view = this.#kept({ ...this.#view, w, h });
    this.#frame();
  }

  /** Opens the capital on the map; the panel says so meanwhile, and where it does not open. */
  async #load(): Promise<void> {
    this.#town = await openTown();
    if (this.#town === null) {
      // Tried again the next time the chooser opens.
      this.#loading = null;
      this.#main.replaceChildren(el("p", "k-coral", { text: "The map did not open. Try again later." }));
      return;
    }
    this.#view = showing(this.#view, this.#bounds(), this.#bounds());
    this.#frame();
  }

  /** Asks Leaf which sites the player may take and who has which; again when Leaf says, while the chooser is up. */
  async #ask(): Promise<void> {
    if (this.#life === null || this.#town === null) return;
    const [choices, claims] = await Promise.all([this.#homes.choices(CAPITAL), this.#homes.claims(CAPITAL)]);
    this.#do({ do: "claims", claims });
    if (choices.is === "chosen") await this.#takeInLarger(choices.sites);
    this.#do({ do: "choices", answer: choices, now: outside.now() });
    const again = this.#c.again;
    if (again !== null && this.#life !== null) this.#life.after(again * 1000, () => void this.#ask(), "site choice");
  }

  /** The larger sites further out that Leaf offers (a yard few home sites hold) shown on the map with the rest, fetched the first time. */
  async #takeInLarger(sites: readonly Choice[]): Promise<void> {
    if (this.#town === null || !sites.some((c) => c.kind === "second")) return;
    this.#main.replaceChildren(el("p", "k-dim", { text: "Finding the larger sites further out..." }));
    this.#town = await withLarger(this.#town, sites);
    this.#lastShown = null;
    this.#move(this.#view);
  }

  #do(e: Event): void {
    const was = this.#c;
    this.#c = step(this.#c, e);
    if (this.#c === was) return;
    this.#instead(was);
    if (this.#c.ask && !was.ask) {
      this.#c = step(this.#c, { do: "asked" });
      void this.#ask();
    }
    if (this.#c.stage.is === "home" && was.stage.is !== "home") this.#reopen(null);
    this.#redraw();
  }

  /**
   * The site whose card is open taken by somebody else meanwhile (marked theirs by the claims, or a
   * take of it refused so): no refusal to read and back out of, but the next suggestion pressed in its
   * place, one press from a take, its card saying who took the other (`Choosing.lost`, `nextAfter`);
   * none leaves the list, saying so.
   */
  #instead(was: Choosing): void {
    const town = this.#town;
    const { picked } = this.#c;
    if (town === null || picked === null || picked !== was.picked || this.#c.stage.is !== "looking") return;
    if (!takeable(was, picked) && was.stage.is !== "taking") return;
    const before = this.#lastShown?.c === was ? this.#lastShown.shown.suggestions : [];
    const now = this.#shown(town);
    if (now.marks.get(picked)?.is !== "taken") return;
    this.#c = step(this.#c, { do: "instead", site: nextAfter(before, now.suggestions, picked) });
  }

  /** A tap on the map presses the site under it (or near it, for a finger), or lets go of the one pressed. */
  #tap(sx: number, sy: number): void {
    const town = this.#town;
    if (town === null) return;
    const at = tileAt(this.#view, sx, sy);
    const site = town.drawing.siteAt(at.x, at.y, (FINGER * dpr()) / perTile(this.#view), perTile(this.#view));
    this.#do({ do: "pick", site });
  }

  /** Presses a site from the panel, bringing it and its neighbours into view. */
  #pick(site: number | null): void {
    this.#do({ do: "pick", site });
    const f = site === null ? undefined : this.#town?.byId.get(site);
    if (f === undefined) return;
    const room = Math.max(f.w, f.h);
    const box = { x0: f.x - room, y0: f.y - room, x1: f.x + f.w + room, y1: f.y + f.h + room };
    this.#move(showing(this.#view, box, this.#bounds(), STREET));
  }

  /** Makes the land of the site pressed for the player's yard, where it may be taken. */
  #makePreview(): void {
    const site = this.#c.picked;
    const town = this.#town;
    const life = this.#life;
    if (site === null || town === null || life === null || !takeable(this.#c, site)) return;
    const p = town.sites.get(site);
    if (p !== undefined) this.#previews.make(p, town.country.region, life, () => this.#redraw());
  }

  /** Takes the site pressed (`take.ts`): one press, the yard saved first, asked again while Leaf makes its land. */
  async #take(): Promise<void> {
    await takeSite({
      save: (most) => this.#hooks.save(most),
      take: (site) => this.#homes.take(site),
      wait: (seconds) => new Promise<void>((go) => scope().after(seconds * 1000, go, "site take")),
      now: () => this.#c,
      do: (e) => this.#do(e),
    });
    if (this.#c.stage.is === "taken") this.#opened(this.#c.stage.site, this.#c.stage.land);
  }

  /**
   * A home taken: the land shown is checked against Leaf's record at once (Leaf may open the page
   * again as soon as the yard changes), and the yard opened in its home.
   */
  #opened(site: number, land: string): void {
    const pv = this.#previews.of(site);
    const shown = pv !== undefined && !("refused" in pv) ? (this.#previews.idOf(pv) ?? null) : null;
    this.#checked = shown === null ? null : { shown, leaf: land };
    if (shown !== null && shown !== land)
      report("error", `home: the land shown for site ${site} is not Leaf's (${shown} against ${land})`);
    const f = this.#town?.byId.get(site);
    this.#reopen({ number: f?.number ?? 0, name: f?.name ?? "The site", shown, leaf: land });
  }

  /** The player has a home: the page opens again a moment later, on the yard there. */
  #reopen(took: Took | null): void {
    this.#hooks.housed(took);
    scope().after(OPEN_AFTER, () => outside.reload(), "site reload");
  }

  /** The chooser's title: choosing a home, or moving one. */
  #heading(): string {
    return this.#c.moving ? "Move your home" : "Choose your home";
  }

  /** The panel and the map brought up to date with what the chooser holds. */
  #redraw(): void {
    const town = this.#town;
    if (town === null) {
      if (this.#loading !== null)
        this.#main.replaceChildren(el("p", "k-dim", { text: "Opening the map of Guild Town..." }));
      return;
    }
    this.#makePreview();
    const s = this.#shown(town);
    const acts: Acts = { pick: (site) => this.#pick(site), take: () => void this.#take() };
    const f = this.#c.picked === null ? undefined : town.byId.get(this.#c.picked);
    const { stage } = this.#c;
    if (stage.is === "taken" || stage.is === "home") {
      const name = siteName(town.byId.get(stage.site) ?? { name: "The site" });
      this.#title.textContent = `${name} is your home`;
      const line = this.#c.said ?? "Your yard stands there now.";
      this.#main.replaceChildren(
        el("p", "k-leafy", { text: line }),
        el("p", "k-dim", { text: "Opening your yard there..." }),
      );
      this.#foot.replaceChildren();
    } else if (f === undefined) {
      this.#title.textContent = this.#heading();
      this.#main.replaceChildren(...listBody(s, acts));
      this.#foot.replaceChildren(...(this.#c.said === null ? [] : [el("p", "k-coral", { text: this.#c.said })]));
    } else {
      this.#title.textContent = siteName(f);
      const { body, foot } = siteBody(f, s, acts);
      this.#main.replaceChildren(...body);
      this.#foot.replaceChildren(...foot);
    }
    this.#foot.hidden = this.#foot.childElementCount === 0;
    this.#friendBox.hidden = f !== undefined || stage.is === "taken" || stage.is === "home";
    this.#found.replaceChildren(...(this.#friendBox.hidden ? [] : friendBody(s, acts)));
    this.#frame();
  }

  /** What the panel and the map show now: worked out once for each state, friend's name, land made and yard as it is (`rev`, plots owned). */
  #shown(town: Town): Shown {
    const yard = this.#hooks.yard();
    const key = `${this.#friend}|${this.#previews.count}|${yard?.rev ?? 0}|${yard?.plots.length ?? 0}`;
    const last = this.#lastShown;
    if (last !== null && last.c === this.#c && last.yard === yard && last.key === key) return last.shown;
    const shown = this.#showing(town);
    this.#lastShown = { c: this.#c, yard, key, shown };
    return shown;
  }

  #showing(town: Town): Shown {
    const yard = this.#hooks.yard();
    const box = reachBox(yard === null ? [] : reachedPlots(yard));
    const marks = marksOf(town.facts, this.#c.choices, this.#c.claims, box);
    const picked = this.#c.picked;
    // A site's land is shown while it may be taken, or is being taken: not once it is somebody's.
    const open = picked !== null && (takeable(this.#c, picked) || this.#c.stage.is === "taking");
    const pv = open ? this.#previews.of(picked) : undefined;
    return {
      c: this.#c,
      facts: town.byId,
      marks,
      suggestions: suggest(town.facts, marks, seedOf(this.#hooks.member())),
      friend: { typed: this.#friend, found: nearFriend(town.facts, marks, this.#friend) },
      preview: pv === undefined ? (open ? "making" : null) : pv,
      picture: pv !== undefined && !("refused" in pv) ? this.#previews.picture(pv) : null,
      now: outside.now(),
      owned: yard === null ? 0 : ownedTiles(yard),
      stays: yard !== null && this.#c.moving ? staysWhy(yard) : null,
      others: (this.#others ??= otherHomeTowns(town.country.region.layout.towns)),
    };
  }

  /** A frame of the map before the next the browser draws, once however often it is asked for. */
  #frame(redraw = true): void {
    this.#stale ||= redraw;
    const life = this.#life;
    if (life === null || this.#framed) return;
    this.#framed = true;
    life.frame(() => {
      this.#framed = false;
      this.#paint();
    });
  }

  #paint(): void {
    const town = this.#town;
    const g = this.#canvas.getContext("2d");
    if (town === null || g === null) return;
    // The land's pictures this view wants are made a few milliseconds a frame, the map drawn again as each is made.
    const made = town.drawing.prepare(this.#view, WORK_MS, () => performance.now());
    if (town.drawing.made(this.#view)) this.#openedMs ??= performance.now() - this.#openedAt;
    else this.#frame(false);
    if (!made && !this.#stale) return;
    this.#stale = false;
    const s = this.#shown(town);
    const lit = new Set(
      this.#c.picked === null
        ? [...s.suggestions.map((x) => x.site.site), ...(s.friend.found?.free.map((f) => f.site) ?? [])]
        : [],
    );
    town.drawing.draw(
      g,
      this.#view,
      { marks: s.marks, facts: town.byId, picked: this.#c.picked, lit },
      wordPixels(dpr()),
    );
  }
}
