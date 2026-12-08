import { pressedTwice, type Spend } from "@sequoia-leaf/kit/dom.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import type { Quest } from "./guild.ts";
import { notesAt } from "./notes.ts";

const setOf = (ids: readonly string[]): string => [...new Set(ids)].toSorted((a, b) => a.localeCompare(b)).join("\n");

export function redrawn(ids: () => readonly string[], draw: () => () => void): () => void {
  let shown = setOf(ids());
  let update = draw();
  return () => {
    const now = setOf(ids());
    if (now !== shown) {
      shown = now;
      update = draw();
    }
    update();
  };
}

export const SEEN = "town.notes.seen";

export function unread(now: number): boolean {
  const newest = notesAt(now)[0];
  return newest !== undefined && newest.id !== keptText(SEEN);
}

export function readNews(now: number): void {
  if (unread(now)) keepText(SEEN, notesAt(now)[0]?.id ?? null);
}

export const TABS = ["Quests", "News"] as const;

export const openingTab = (now: number): (typeof TABS)[number] => (unread(now) ? "News" : "Quests");

export const rerollSpend = (id: string, cost: number): Spend => ({ on: `reroll:${id}`, price: cost });

export interface QuestBoard {
  show(to: (typeof TABS)[number]): void;
  reroll(q: Pick<Quest, "id" | "reroll">, redraw: () => void): boolean;
}

// A free Reroll goes ahead at once; one that costs Leaf only on its second press, for that quest at that price, while Quests stays on show.
export function questBoard(life: Scope, now: () => number): QuestBoard {
  const onShow = life.turns();
  let tab: (typeof TABS)[number] = openingTab(now());
  return {
    show(to: (typeof TABS)[number]): void {
      tab = to;
      onShow(to);
      if (to === "News") readNews(now());
    },
    reroll(q: Pick<Quest, "id" | "reroll">, redraw: () => void): boolean {
      const cost = q.reroll;
      if (cost === null) return false;
      return cost === 0 || pressedTwice(onShow(tab), rerollSpend(q.id, cost), redraw);
    },
  };
}

const KINDS: Readonly<Record<string, string>> = {
  daily: "Daily",
  weekly: "Weekly",
  timed: "Timed",
  repeatable: "Endless",
};

export function kindLine(q: Pick<Quest, "slot" | "ends">, now: number, zone?: string): string {
  const kind = KINDS[q.slot] ?? q.slot;
  if (q.ends === null) return kind;
  const as = (o: Intl.DateTimeFormatOptions, at: number): string =>
    new Intl.DateTimeFormat("en-GB", { ...o, timeZone: zone }).format(at);
  const time = as({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, q.ends);
  const day = as({ weekday: "long" }, q.ends);
  const today = as({ dateStyle: "short" }, q.ends) === as({ dateStyle: "short" }, now);
  return `${kind} · Until ${today ? time : time === "00:00" ? day : `${day} ${time}`}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

export function noteWhen(at: string, zone?: string): string {
  if (at.includes("T"))
    return new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: zone,
    }).format(new Date(at));
  const [, month, date] = at.split("-");
  return `${Number(date)} ${MONTHS[Number(month) - 1] ?? ""}`;
}
