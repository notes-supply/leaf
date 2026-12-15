/** What the yard says in passing: the purse and Coins flying to it, a line of news, and the notice when the node in hand is finished. */

import { type Goal, GOALS, isNode, LOADING, NODES } from "@sequoia-leaf/factory";
import { type Mention, mentions, shown } from "@sequoia-leaf/kit/card.ts";
import { dialogOpen } from "@sequoia-leaf/kit/dialog.ts";
import { amount, el } from "@sequoia-leaf/kit/dom.ts";
import { fly, type PurseBar, purseBar } from "@sequoia-leaf/kit/pursebar.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import { timedTask } from "@sequoia-leaf/kit/scope.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { homeAsked } from "../home/offer.ts";
import { S } from "../state.ts";
import { setTool } from "../tools.ts";
import { coins } from "../yard.ts";
import { afterGoal, offerRows, wants } from "./buyers.ts";
import { placeFeed } from "./feed-place.ts";
import { head, leaves, some, unlocks, wantsIn } from "./goal.ts";
import { $, button, pic, wantWords } from "./parts.ts";
import { itemNames, nodeRef } from "./refs.ts";
import { commissionPurpose } from "./relations.ts";
import { gives, type Next, nextUp, nextWords, savingPlans } from "./standing.ts";

let bar: PurseBar | null = null;

export function initNotes(): void {
  // The Works shows the Coins as Leaf will count them for a price: the purse's, and the till's whole Coins.
  bar = purseBar($("purse"), { coins });
}

export function tickNotes(dt: number): void {
  bar?.tick(dt);
}

/** Where a currency's icon is in the purse, for things to fly to and from. */
export const purseAt = (currency: "leaf" | "coins"): Pt => bar?.at(currency) ?? { x: 30, y: 30 };

/** Coins fly from a spot on the page into the purse. */
export function coinsFrom(from: Pt, pay: number): void {
  fly("coin", from, purseAt("coins"), Math.max(3, Math.min(9, Math.round(pay / 60) + 3)), () => {
    bar?.bump("coins");
  });
}

export type Tone = "gold" | "leaf" | "coral" | "rose";

/** A line of news, said once in the corner and then gone. */
export function feed(text: string, tone: Tone = "gold", names?: readonly Mention[]): void {
  if (!text) return;
  const f = $("feed");
  const row = el("div", tone === "gold" ? "k-toast" : `k-toast ${tone}`);
  if (names) row.append(...mentions(text, names));
  else row.textContent = text;
  f.append(row);
  while (f.children.length > 3) f.firstElementChild?.remove();
  // At the far rungs, clear of the ladder, the key, the bar and a place's card.
  placeFeed();
  setTimeout(
    timedTask("toast", () => row.classList.add("gone")),
    6500,
  );
  setTimeout(
    timedTask("toast", () => row.remove()),
    7500,
  );
}

/** The book owns one slot in the toolbar. Nothing arriving may open it or change a page being read. */
interface Notice {
  readonly commission?: boolean;
  readonly title: string;
  readonly line: string;
  readonly body: (close: () => void) => HTMLElement[];
}
const pending: Notice[] = [];
const delivered: Notice[] = [];
let unread = 0;

export function resetNotices(): void {
  pending.length = delivered.length = unread = 0;
}

export const unreadNotices = (): number => unread;

// The square zooms back in, so leaving the map alone does not mean we're home.
export const inYard = (): boolean =>
  S.visiting === null && !document.body.matches(".on-map,.carded,.c-picking,.at-post,.far,.abroad,.yardless,.bare");

export const canAnnounce = (): boolean =>
  inYard() &&
  !S.panel &&
  !shown() &&
  !dialogOpen() &&
  !homeAsked() &&
  S.world.away === null &&
  $("letter").hidden &&
  $("catsay").hidden === true;

export function deliverNotices(): void {
  if (!pending.length || !canAnnounce()) return;
  unread += pending.length;
  delivered.unshift(...pending.toReversed());
  pending.length = 0;
}

export const noticeTip = (): string => delivered[0]?.line ?? "Lessons, rewards and new things to try this visit.";

export function noticeBook(body: HTMLElement, close: () => void): () => void {
  unread = 0;
  if (!delivered.length) body.append(el("p", "k-read", { text: "Notices from this visit will appear here." }));
  for (const note of delivered) {
    const style = note.commission ? "k-card goal commission" : "k-card goal";
    body.append(el("section", style, {}, el("div", "k-label", { text: note.title }), ...note.body(close)));
  }
  return () => {};
}

/** The head of the notice for a goal finished, by what it was. */
const DONE = { lesson: "Lesson done", project: "Project done", commission: "Commission done" } as const;

/** Record the reward and the next step at the moment the goal is finished. */
export function goalNotice(done: Goal, next: Goal | null): void {
  const info = GOALS[done];
  if (!info) return;
  const node = isNode(done) ? NODES[done] : undefined;
  const title = node ? DONE[node.kind] : "Research known";
  const rewards = gives(done);
  const ask = commissionPurpose(done, false);
  const then = next === null ? undefined : GOALS[next];
  const from = next === null ? undefined : NODES[next]?.from;
  const heading = node ? (then && from ? `Next, from ${from}` : "Next") : "The Study";
  const later = node && !(then && from) ? nextUp() : null;
  const step = later
    ? nextLine(later)
    : node && then
      ? `${then.title}: ${wantWords(then.want)}.`
      : then
        ? `Studied next: ${then.title}.`
        : "Nothing is studied next. Choose in Research.";
  const following = later?.is === "locked" ? later.goal : next;
  const links =
    ask && following !== null
      ? [
          { name: GOALS[following]?.title ?? "", ref: nodeRef(following) },
          ...(then ? wantsIn(then.want).flatMap(([k]) => itemNames(k)) : []),
        ]
      : [];
  const buyer = afterGoal(S.world, done);
  if (buyer) feed(`${wants(buyer)}. See Notices.`, "leaf");
  pending.push({
    title,
    commission: !!ask,
    line: buyer ? wants(buyer) : `${title}: ${info.title}.`,
    body: (close) => [
      head(done, info.pay > 0 ? amount("coin", `+${whole(info.pay)}`) : null),
      ...(ask ? [el("div", "k-read", {}, ...mentions(ask.what, ask.mentions))] : []),
      ...offerRows(afterGoal(S.world, done), (q) => {
        close();
        setTool(LOADING, q);
      }),
      ...some(unlocks(done, rewards, { tierShown: !!ask }), leaves(done)).map((l) => l.node),
      ...(rewards.some((u) => u.is === "blueprints") ? [el("p", "k-read", { text: savingPlans() })] : []),
      el("div", "k-say", {}, el("b", "", { text: heading }), ...mentions(step, links)),
    ],
  });
}

/** Something newly open to the member, with the way there. */
export function tellOpened(
  title: string,
  line: string,
  go: { readonly words: string; readonly act: () => void },
): void {
  pending.push({
    title,
    line: `${title}.`,
    body: (close) => [
      el("p", "k-read", { text: line }),
      button("wide", [go.words], () => {
        close();
        go.act();
      }),
    ],
  });
}

/** With nothing in hand, what comes next in the corner's words, as one line: "Take a project. 3 ready." */
function nextLine(next: Next): string {
  const { title, line } = nextWords(next);
  return `${title}. ${line.endsWith(".") ? line : `${line}.`}`;
}

export { pic };
