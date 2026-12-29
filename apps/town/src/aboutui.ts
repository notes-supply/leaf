import { WORKS_STATS } from "@sequoia-leaf/factory/stats.ts";
import { close, link } from "@sequoia-leaf/kit/card.ts";
import { el, icon as glyph } from "@sequoia-leaf/kit/dom.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { ask, isRecord } from "@sequoia-leaf/kit/net.ts";
import { known, people } from "@sequoia-leaf/kit/person.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";
import { RAID_STATS } from "@sequoia-leaf/raid/stats.ts";
import { TOWN_STATS } from "@sequoia-leaf/town/stats.ts";

import { type About, type AboutRow, ALONE, held, partsOf, whoIsAbout } from "./about.ts";
import { openCollection, showcaseBlocks } from "./collection.ts";
import { faceFor } from "./faces.ts";
import { type Actor, G, hooks } from "./game.ts";
import { guild } from "./guild.ts";
import { $, closePanel, openPanel, pic, when } from "./hud.ts";
import { leafNow } from "./players.ts";
import { openThanks } from "./thanks.ts";
import { drawnAs, visitorOf } from "./visitors.ts";

export const ABOUT = "about";

const myId = (): string => member()?.id ?? "you";

function aboutNow(): About {
  const me = guild.me();
  return whoIsAbout({
    me: { id: myId(), name: me.name, rank: me.rank === "" ? null : me.rank },
    all: guild.whereabouts(),
    now: leafNow(),
  });
}

const pictures = new WeakMap<HTMLCanvasElement, number>();
let picturesSeen = 0;
const pictureNo = (c: HTMLCanvasElement): number => {
  let n = pictures.get(c);
  if (n === undefined) pictures.set(c, (n = ++picturesSeen));
  return n;
};

const figureOf = (r: AboutRow): Actor | null => (r.you ? G.player : drawnAs(r.id));

const faceOf = (r: AboutRow): HTMLCanvasElement => figureOf(r)?.body?.face ?? faceFor(r.id, r.name, !r.you);

const rowKey = (r: AboutRow): string => `${r.id}/${r.name}/${r.line}/${pictureNo(faceOf(r))}/${r.gone ? "gone" : ""}`;

const keyOf = (a: About): string =>
  partsOf(a)
    .map((p) => `${p.title}|${p.rows.map(rowKey).join("|")}`)
    .join("|");

export function personRow(
  r: Pick<AboutRow, "id" | "name" | "line" | "you" | "gone">,
  face: HTMLCanvasElement,
): HTMLElement {
  const b = el(
    "button",
    r.gone ? "k-thing about-row gone" : "k-thing about-row",
    { type: "button" },
    el("span", "k-thing-pic", {}, pic(face, 2)),
    el(
      "span",
      "about-who",
      {},
      el("b", "k-thing-name member", { text: r.name }),
      r.line === "" ? null : el("span", "k-dim", { text: r.line }),
    ),
    r.you ? el("span", "k-info-tagged", { text: "You" }) : null,
  );
  known({ id: r.id, name: r.name, line: r.line, face });
  link(b, `person:${r.id}`, { side: true });
  return b;
}

let rows = new Map<string, HTMLElement>();

function fill(list: HTMLElement, a: About): void {
  const was = rows;
  rows = new Map();
  if (a.alone) {
    list.replaceChildren(el("div", "k-dim", { text: ALONE }));
    return;
  }
  const row = (r: AboutRow): HTMLElement => {
    const b = was.get(rowKey(r)) ?? personRow(r, faceOf(r));
    rows.set(rowKey(r), b);
    return b;
  };
  list.replaceChildren(
    ...partsOf(a).flatMap((p) => [
      el("div", "k-label", { text: p.title }),
      el("div", "about-part", {}, ...p.rows.map(row)),
    ]),
  );
}

const away = (then: () => void) => (): void => {
  close();
  closePanel();
  then();
};

function initPeople(locate: (a: Actor) => void): void {
  people({
    stats: { works: WORKS_STATS, raid: RAID_STATS, town: TOWN_STATS },
    more: showcaseBlocks,
    actions: (p) => {
      const you = p.id === myId();
      const inTown = aboutNow().rows.get(p.id)?.part === "In town";
      const a = inTown ? (you ? G.player : visitorOf({ id: p.id, name: p.name, you })) : null;
      return [
        ...(you ? [{ label: "Collection", on: away(openCollection) }] : []),
        ...(a ? [{ label: "Find in town", on: away(() => locate(a)) }] : []),
        ...(p.games?.works?.placed && !you
          ? [{ label: "Visit yard", on: away(() => hooks.go({ to: "game", game: "works", toward: { of: p.id } })) }]
          : []),
        ...(p.games?.town?.placed && !you
          ? [{ label: "Visit camp", on: away(() => hooks.go({ to: "camp", of: p.id, name: p.name })) }]
          : []),
      ];
    },
  });
}

export function openAbout(): void {
  openPanel({
    id: ABOUT,
    title: "Who is about",
    art: glyph("visit"),
    build(body) {
      const list = el("div", "about");
      body.append(
        el("button", "k-btn wood wide", {
          type: "button",
          text: "Thank-you board",
          onclick: () => {
            closePanel();
            void openThanks(scope(), async (site) => {
              const { body } = await ask("/v1/game/world");
              if (!isRecord(body) || !Array.isArray(body.claims)) return;
              const claim: unknown = body.claims.find((row: unknown) => isRecord(row) && row.site === site);
              if (isRecord(claim) && typeof claim.player === "string")
                hooks.go({ to: "game", game: "works", toward: { of: claim.player } });
            });
          },
        }),
        list,
      );
      let shown = aboutNow();
      return when(
        () => {
          shown = held(shown, aboutNow());
          return keyOf(shown);
        },
        () => {
          fill(list, shown);
        },
      );
    },
  });
}

let button: HTMLButtonElement | null = null;
let count: HTMLElement | null = null;
let recount = 0;

export function initAbout(locate: (a: Actor) => void): void {
  initPeople(locate);
  count = el("span", "", { text: "1" });
  button = el(
    "button",
    "k-btn wood about-btn",
    { type: "button", id: "about", "aria-label": "Who is about" },
    glyph("visit"),
    count,
  );
  button.addEventListener("click", () => {
    if (G.panel === ABOUT) closePanel();
    else openAbout();
  });
  tip(button, "Who is about");
  $("purse").after(button);
  stepAbout(1);
}

export function stepAbout(dt: number): void {
  if (!button || !count) return;
  const inTown = G.where === "town";
  if (button.hidden === inTown) button.hidden = !inTown;
  if (!inTown) {
    if (G.panel === ABOUT) closePanel();
    return;
  }
  recount -= dt;
  if (recount > 0) return;
  recount = 0.3;
  const n = String(aboutNow().count);
  if (count.textContent !== n) {
    count.textContent = n;
    button.setAttribute("aria-label", `Who is about: ${n} in the game`);
  }
}
