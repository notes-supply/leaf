/**
 * The chooser's panel, beside the map on a wide screen and a sheet under it on a phone: with no site
 * pressed, a line on what this is, the suggestions, "near a friend" and what the colours mean; with a
 * site pressed, the site: whose it is or why it cannot hold the player's yard, its land as it would
 * be for their yard (`land.ts`), its size, plots, way to the square and who is next door, what lies
 * where, the rule about moving, and one gold button that names the site. For a player with a home it
 * moves the home instead: their own site is marked theirs, the button says "Move to site 37", and
 * while Leaf will not let them move (they moved less than a day ago, or their yard holds land of its
 * site's own) the panel says why and the button is not offered.
 *
 * Every word is plain and every number goes through the kit's `say.ts`.
 */
import { OPEN_TOWNS, townNames } from "@sequoia-leaf/country";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { duration, tilesText, whole } from "@sequoia-leaf/kit/say.ts";

import { type Choosing, takeable } from "./choosing.ts";
import type { Preview, Refused } from "./land.ts";
import { CAPITAL, type Move } from "./routes.ts";
import type { Mark, SiteFacts } from "./sites.ts";
import type { nearFriend, Suggestion } from "./suggest.ts";

/** What the panel shows: the state, the town's sites with their marks, the suggestions, a friend's search and a site's land. */
export interface Shown {
  readonly c: Choosing;
  readonly facts: ReadonlyMap<number, SiteFacts>;
  readonly marks: ReadonlyMap<number, Mark>;
  readonly suggestions: readonly Suggestion[];
  readonly friend: { readonly typed: string; readonly found: ReturnType<typeof nearFriend> };
  /** The site's land: made, being made, not made (the yard cannot be placed on it), or none (no site that may be taken). */
  /** The site's land, or why it cannot be had, in words; "making" while it is drawn. */
  readonly preview: Preview | Refused | "making" | null;
  readonly picture: HTMLCanvasElement | null;
  /** The page's clock now, in milliseconds since 1970: when a move is allowed again is said from it. */
  readonly now: number;
  /** Tiles of land the player's yard owns now (0 for no yard), for a site's land to be said beside it. */
  readonly owned: number;
  /** Why the yard in its home stays where it is, in words, where the page can tell (`staysWhy`); null otherwise. */
  readonly stays: string | null;
  /** The other towns that take homes, by name (`otherHomeTowns`): none at launch. */
  readonly others: readonly string[];
}

/** What a press in the panel does. */
export interface Acts {
  pick(site: number | null): void;
  take(): void;
}

/** The rule about moving, as the chooser says it (a home moves once a day while its yard holds none of its site's own plots). */
export const MOVING =
  "You can move your home, once a day, until you buy one of this site's own plots. After that your yard stays here.";

/** Why a home stays, where the page cannot name the plot. */
export const STAYS = "Your yard has one of this site's own plots, so it stays here.";

/** Why a home may not move now, in a player's words; null while it may. Leaf's instant is said as a wait. */
export function moveWords(move: Move | null, now: number, stays: string | null = null): string | null {
  if (move === null || move.allowed) return null;
  if (move.code === "bought_land") return stays ?? STAYS;
  const from = move.from === null ? Number.NaN : Date.parse(move.from);
  if (Number.isFinite(from))
    return `You moved your home less than a day ago. You can move it again in ${duration(Math.max(60, (from - now) / 1000))}.`;
  return "You moved your home less than a day ago, so it cannot move yet.";
}

/** The towns besides the capital that take homes (`OPEN_TOWNS`), by name, from the plan's towns. */
export function otherHomeTowns(towns: Parameters<typeof townNames>[0]): string[] {
  const names = townNames(towns);
  return OPEN_TOWNS.filter((t) => t !== CAPITAL).map((t) => names.get(t) ?? `Town ${whole(t)}`);
}

/** What the chooser says when no site here is free for the yard: so, and where else homes are taken, or that nowhere is yet. */
export function noneFree(others: readonly string[]): string[] {
  const elsewhere =
    others.length === 0
      ? "No other town takes homes yet."
      : `${new Intl.ListFormat("en", { type: "conjunction" }).format(others)} ${others.length === 1 ? "takes" : "take"} homes too.`;
  return ["No site here is free for your yard.", elsewhere];
}

/** "Site 37". */
export const siteName = (f: Pick<SiteFacts, "name">): string => f.name;

/** A site's mark in a few words. */
export function markWords(m: Mark | undefined): string {
  switch (m?.is) {
    case "free":
      return "Free";
    case "taken":
      return m.name === null ? "Somebody's home" : `${m.name}'s home`;
    case "cannot":
      return m.why;
    case "yours":
      return "Your home";
    case "coming":
    case undefined:
      return "Working out whether your yard fits";
  }
}

/**
 * What the card says of the site it showed that somebody else took meanwhile (`Choosing.lost`), over
 * the next suggestion's: by their name once the claims say it.
 */
export function justTaken(f: Pick<SiteFacts, "name"> | undefined, m: Mark | undefined): string {
  const name = f === undefined ? "That site" : siteName(f);
  return m?.is === "taken" && m.name !== null ? `${name} was just taken by ${m.name}.` : `${name} was just taken.`;
}

/** The line over the card or the list for a site taken from under its card; none for none. */
const lostLine = (s: Shown): HTMLElement[] =>
  s.c.lost === null
    ? []
    : [el("p", "k-coral choose-lost", { text: justTaken(s.facts.get(s.c.lost), s.marks.get(s.c.lost)) })];

/** A row that names a site and why, pressed to show it. */
function siteRow(f: SiteFacts, why: string, acts: Acts): HTMLElement {
  return el(
    "button",
    "k-btn wood choose-row",
    { type: "button", onClick: () => acts.pick(f.site) },
    el("b", "k-name", { text: siteName(f) }),
    el("span", "", { text: why }),
    el("span", "k-s k-dim", { text: `${tilesText(f.road)} from the square` }),
  );
}

/** The panel with no site pressed: what this is, the suggestions and what the colours mean. */
export function listBody(s: Shown, acts: Acts): HTMLElement[] {
  const free = [...s.marks.values()].filter((m) => m.is === "free").length;
  const home = s.c.home === null ? undefined : s.facts.get(s.c.home);
  const out: HTMLElement[] = [
    ...lostLine(s),
    el("p", "k-read", {
      text: s.c.moving
        ? `Your yard stands on ${home === undefined ? "its site" : siteName(home)}. Press another site to see your yard there: it moves with everything in it.`
        : "Your yard will stand on a site of its own beside Guild Town, with everything in it. Press a site to see its land.",
    }),
  ];
  const why = moveWords(s.c.move, s.now, s.stays);
  if (why !== null) out.push(el("p", "k-coral", { text: why }));
  if (s.c.choices === null)
    out.push(el("p", "k-dim", { text: "Working out which sites your yard fits on. This takes a few seconds." }));
  else if (free === 0) out.push(...noneFree(s.others).map((text) => el("p", "", { text })));
  else out.push(el("p", "", { text: `${whole(free)} of ${whole(s.facts.size)} sites are free for you.` }));
  if (s.suggestions.length > 0) {
    out.push(el("p", "k-label", { text: "Suggested" }));
    out.push(el("div", "choose-rows", {}, ...s.suggestions.map((g) => siteRow(g.site, g.why, acts))));
  }
  return out;
}

/** What the friend's search found, under its field. */
export function friendBody(s: Shown, acts: Acts): HTMLElement[] {
  const { typed, found } = s.friend;
  if (typed.trim() === "") return [];
  if (found === null) return [el("p", "k-dim", { text: `Nobody called ${typed.trim()} has a home yet.` })];
  const head = `${found.friend}'s home is ${siteName(found.theirs)}.`;
  if (found.free.length === 0) return [el("p", "", { text: `${head} No free site is next door.` })];
  return [
    el("p", "", { text: `${head} Free next door:` }),
    el("div", "choose-rows", {}, ...found.free.map((f) => siteRow(f, `Next to ${found.friend}`, acts))),
  ];
}

/** What the colours on the map mean. */
export const legend = (): HTMLElement =>
  el(
    "div",
    "choose-legend k-s",
    {},
    ...(
      [
        ["free", "Free"],
        ["taken", "Somebody's"],
        ["cannot", "Your yard does not fit"],
        ["picked", "Picked"],
      ] as const
    ).map(([k, words]) => el("span", "", {}, el("i", `swatch ${k}`), words)),
  );

/** Who is next door, in words: owners by name, then how many are free. */
function nextDoor(f: SiteFacts, s: Shown): string {
  const names: string[] = [];
  let free = 0;
  for (const id of f.next) {
    const m = s.marks.get(id);
    if (m?.is === "taken") names.push(m.name ?? "somebody");
    else if (m?.is === "free" || m?.is === "cannot" || m?.is === "coming") free++;
  }
  const empty = free === 0 ? [] : [`${whole(free)} free site${free === 1 ? "" : "s"}`];
  return [...names, ...empty].join(", ") || "Nobody";
}

/** A site's land in tiles, as land to buy plot by plot (none of it given), beside what the yard owns now. */
export function landWords(area: number, owned: number): string {
  const buy = `${tilesText(area)} to buy, plot by plot.`;
  return owned > 0 ? `${buy} Your yard owns ${tilesText(owned)} now.` : buy;
}

/** The site's facts, a line each. */
function factLines(f: SiteFacts, s: Shown): HTMLElement {
  const pv = s.preview === null || s.preview === "making" || "refused" in s.preview ? null : s.preview;
  const lines: [string, string][] = [
    ["Land", landWords(f.area, s.owned)],
    ["From the square", `${tilesText(f.road)} by road`],
    ["Next door", nextDoor(f, s)],
  ];
  if (pv !== null) lines.splice(1, 0, ["Plots", `${whole(pv.plots)}, ${whole(pv.yours)} of them yours already`]);
  return el(
    "div",
    "choose-facts",
    {},
    ...lines.map(([k, v]) => el("p", "", {}, el("span", "k-dim", { text: `${k}: ` }), v)),
  );
}

/** What lies where, a thing a line, in its own colour. */
function liesLines(pv: Preview): HTMLElement {
  return el(
    "ul",
    "choose-lies",
    {},
    ...pv.lies.map((l) =>
      el(
        "li",
        "",
        {},
        el("i", "swatch", { style: `background:${l.colour}` }),
        el("b", "k-name", { text: l.name }),
        ` ${whole(l.plots)} plot${l.plots === 1 ? "" : "s"}, ${l.where}`,
      ),
    ),
  );
}

/** The site's land, or a place for it while it is made. */
function landPart(s: Shown): HTMLElement {
  if (s.picture !== null) return el("div", "choose-land", {}, s.picture);
  const text =
    s.preview === "making"
      ? "Drawing the land..."
      : s.preview !== null && "refused" in s.preview
        ? s.preview.refused
        : "";
  return el("div", "choose-land empty k-dim", { text });
}

/** The gold button, or what stands in its place while a take is under way or done. */
function takePart(f: SiteFacts, s: Shown, acts: Acts): HTMLElement {
  const { stage } = s.c;
  const name = siteName(f);
  if (stage.is === "taking")
    return el("button", "k-btn gold wide", {
      type: "button",
      disabled: true,
      text: !stage.saved ? "Saving your yard..." : s.c.moving ? `Moving to ${name}...` : `Taking ${name}...`,
    });
  const can = takeable(s.c, f.site);
  return el("button", "k-btn gold wide choose-take", {
    type: "button",
    disabled: !can,
    onClick: () => acts.take(),
    text: s.c.moving ? `Move to ${name}` : `Make ${name} my home`,
    "data-site": String(f.site),
  });
}

/** The panel with a site pressed: what scrolls, and what stays under it (what went wrong, the rule about moving, the buttons). */
export function siteBody(f: SiteFacts, s: Shown, acts: Acts): { body: HTMLElement[]; foot: HTMLElement[] } {
  const m = s.marks.get(f.site);
  const open = m?.is === "free" || s.c.stage.is === "taking";
  const said = f.larger ? `${markWords(m)}. A larger site.` : markWords(m);
  const body: HTMLElement[] = [
    ...lostLine(s),
    el("p", open ? "k-leafy" : m?.is === "taken" ? "" : "k-dim", { text: said }),
  ];
  const foot: HTMLElement[] = [];
  if (s.c.said !== null) foot.push(el("p", "k-coral choose-said", { text: s.c.said }));
  if (open) openParts(f, s, acts, body, foot);
  else body.push(factLines(f, s));
  const back = el("button", "k-btn wood", { type: "button", onClick: () => acts.pick(null), text: "Back" });
  foot.push(el("div", "choose-acts", {}, ...(open ? [foot.pop() ?? back, back] : [back])));
  return { body, foot };
}

/** A site that may be taken, or is being: its land, facts and what lies where; under them the rule (or why a move is not allowed) and the button. */
function openParts(f: SiteFacts, s: Shown, acts: Acts, body: HTMLElement[], foot: HTMLElement[]): void {
  // The land is shown where it is being or was made: not for a site that may not be taken now (a move not allowed).
  if (s.preview !== null) body.push(landPart(s));
  body.push(factLines(f, s));
  const pv = s.preview === null || s.preview === "making" || "refused" in s.preview ? null : s.preview;
  if (pv !== null && pv.lies.length > 0) body.push(el("p", "k-label", { text: "What lies here" }), liesLines(pv));
  const why = moveWords(s.c.move, s.now, s.stays);
  foot.push(el("p", why === null ? "k-read k-dim" : "k-coral", { text: why ?? MOVING }), takePart(f, s, acts));
}
