import { type Description, register } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import type { SeatView, SittingView } from "@sequoia-leaf/raid/sitting/view.ts";

import { glyph, roomIcon } from "../art/icons.ts";
import { BENCH_Y, BOARD_H, BOARD_W, GAP } from "../geometry.ts";
import { snd } from "../sounds.ts";
import { boardToPage } from "../stage.ts";
import { pic } from "../ui/cards.ts";
import { headOf } from "../ui/heads.ts";
import { forgetTrack, outcomeOf } from "../ui/rooms.ts";
import { drawTrack, type Slot } from "../ui/tracker.ts";
import { choosingNow, clockLine, placeText, type PlayerRow, playerRows, seatName, waitingLine } from "./reads.ts";
import { bannerOf, type Round, roundsOf, roundTitle, stageClock } from "./rounds.ts";

export interface HudAsks {
  view: () => SittingView | null;
  scouting: () => number | null;
  scout: (seat: number | null) => void;
}

const HUD: {
  asks: HudAsks | null;
  scope: Scope | null;
  say: HTMLElement | null;
  players: HTMLElement | null;
  scouting: HTMLElement | null;
  banner: HTMLElement | null;
  bannerUntil: number;
  bannerOff: (() => void) | null;
  seen: { key: string; at: number; end: number } | null;
} = {
  asks: null,
  scope: null,
  say: null,
  players: null,
  scouting: null,
  banner: null,
  bannerUntil: 0,
  bannerOff: null,
  seen: null,
};

export const BANNER_MS = 900;

export function buildHud(scope: Scope, asks: HudAsks): void {
  HUD.asks = asks;
  HUD.scope = scope;
  const players = el("nav", "k-panel", { id: "live-players", "aria-label": "Players" });
  const say = el("p", "k-tip", { id: "live-say", "aria-hidden": "true" });
  const scouting = el(
    "div",
    "k-plaque",
    { id: "live-scouting", hidden: true, role: "status" },
    el("span", "who"),
    el("button", "k-btn sm", { type: "button", onclick: () => asks.scout(null) }, "Back"),
  );
  const banner = el("div", "k-plaque", { id: "live-banner", hidden: true, "aria-live": "polite" }, el("b"), el("span"));
  document.body.append(players, say, scouting, banner);
  register("round", (id) => roundCard(Number(id)));
  HUD.say = say;
  HUD.players = players;
  HUD.scouting = scouting;
  HUD.banner = banner;
}

function roundPic(round: Round): HTMLCanvasElement {
  if (round.kind === "carousel") return glyph("ring");
  if (round.kind === "spar") return glyph("swords");
  return round.lead ? headOf(round.lead) : roomIcon(round.kind);
}

function roundCard(i: number): Description | null {
  const view = HUD.asks?.view();
  const round = view ? roundsOf(view).rounds[i] : undefined;
  return round ? { ...roundTitle(round), icon: roundPic(round) } : null;
}

const aheadOf = (d: number): string => (d < 0 ? "past" : d === 0 ? "now lit at0" : d <= 3 ? `at${d}` : "later");

function slotOf(view: SittingView, round: Round, i: number, now: number): Slot {
  const outcome = view.run && round.room !== null && i < now ? outcomeOf(view.run, round.room) : "";
  const against = round.against;
  const slot: Slot = {
    pic: roundPic(round),
    cls: `${round.kind} r${i} ${aheadOf(i - now)}${outcome ? ` ${outcome}` : ""}`,
    label: `${round.name}${outcome ? `, ${outcome}` : ""}`,
    ref: `round:${i}`,
    stop: i === now,
  };
  return against === null ? slot : { ...slot, press: () => HUD.asks?.scout(against) };
}

function drainOf(key: string, end: number, most: number | null, now: number): { left: number; full: number } {
  const seen = HUD.seen?.key === key ? HUD.seen : { key, at: now, end };
  HUD.seen = seen;
  return { left: Math.max(0, end - now), full: Math.max(most ?? 0, seen.end - seen.at) };
}

export function renderTracker(view: SittingView, now: number): void {
  const box = document.getElementById("track");
  if (!box) return;
  forgetTrack();
  const { where, rounds, now: at } = roundsOf(view);
  const outcomes = view.run ? view.run.record.map((r) => [r.room, r.result]) : [];
  const key = JSON.stringify([where, rounds.map((r) => [r.kind, r.name, r.lead, r.against]), at, outcomes]);
  const clock = stageClock(view, now);
  const [word, number] = where.startsWith("Round ") ? ["Round ", where.slice(6)] : ["", where];
  drawTrack(box, {
    where: [word, number],
    slots: () => rounds.map((round, i) => slotOf(view, round, i, at)),
    key,
    clock: clock && {
      label: clock.label,
      seconds: clock.seconds,
      ...drainOf(
        `${view.room}:${view.stage.at}:${view.stage.at === "carousel" ? view.stage.open : ""}`,
        clock.end,
        clock.most,
        now,
      ),
    },
  });
}

export function renderSay(view: SittingView, now: number): void {
  const say = HUD.say;
  if (!say) return;
  const line = clockLine(view, now);
  if (say.textContent !== line) say.textContent = line;
  const hide = line === "";
  if (say.hidden !== hide) say.hidden = hide;
  const wait = waitingLine(view) !== "";
  if (say.classList.contains("waiting") !== wait) say.classList.toggle("waiting", wait);
  const top = `${Math.round(boardToPage(BOARD_W / 2, (BOARD_H + BENCH_Y) / 2).y)}px`;
  if (say.style.top !== top) say.style.top = top;
}

export const bannerUp = (): boolean => HUD.bannerUntil > performance.now();

export function showBanner(view: SittingView): void {
  const banner = HUD.banner;
  if (!banner || !HUD.scope) return;
  const [head, name] = bannerOf(view);
  const [headEl, nameEl] = [...banner.children];
  if (headEl) headEl.textContent = head;
  if (nameEl) nameEl.textContent = name;
  const at = boardToPage(BOARD_W / 2, (BOARD_H - GAP) / 2);
  banner.style.top = `${Math.round(at.y)}px`;
  banner.hidden = false;
  HUD.bannerUntil = performance.now() + BANNER_MS;
  HUD.bannerOff?.();
  HUD.bannerOff = HUD.scope.after(BANNER_MS, hideBanner);
  snd.round();
}
export function hideBanner(): void {
  HUD.bannerOff?.();
  HUD.bannerOff = null;
  HUD.bannerUntil = 0;
  if (HUD.banner) HUD.banner.hidden = true;
}

function face(seat: SeatView): HTMLElement {
  if (seat.who.is === "regular") return el("span", "face", {}, pic(headOf(seat.who.figure)));
  return el("span", "face member", { text: seatName(seat).charAt(0) });
}

const nameOf = (seat: SeatView, row: PlayerRow): HTMLElement =>
  el("b", seat.who.is === "regular" ? "name folk" : "name", { text: row.name });

function rowOf(view: SittingView, row: PlayerRow, took: HTMLElement | null, choosing: boolean): HTMLElement {
  const seat = view.seats[row.seat];
  if (!seat) return el("span");
  const out = row.place !== null;
  const shown = HUD.asks?.scouting() === row.seat;
  const label = `${row.name}${row.you ? " (you)" : ""}, ${out && row.place !== null ? `out, ${placeText(row.place)}` : `health ${row.resolve}`}`;
  return el(
    "button",
    `player${row.you ? " lit" : ""}${out ? " out" : ""}${row.facing ? " facing" : ""}${shown ? " open" : ""}${choosing ? " choosing" : ""}`,
    {
      type: "button",
      "data-seat": row.seat,
      "aria-label": label,
      "aria-pressed": String(shown),
      onclick: () => HUD.asks?.scout(row.seat),
    },
    face(seat),
    nameOf(seat, row),
    el(
      "span",
      `k-bar hp ${row.you ? "leaf" : "coral"}`,
      {},
      el("i", "", { style: `--v:${Math.round(row.fill * 100)}%` }),
    ),
    el("b", "n", { text: out && row.place !== null ? placeText(row.place).split(" ")[0] : String(row.resolve) }),
    el("span", "eye", { "aria-hidden": "true" }, pic(glyph("eye"))),
    row.facing ? el("span", "vs", {}, pic(glyph("swords"))) : null,
    took,
  );
}

function tookOf(view: SittingView, seat: number): HTMLElement | null {
  if (view.stage.at !== "carousel") return null;
  const offer = view.stage.ring.find((o) => o.by === seat);
  return offer ? el("span", "took", {}, pic(headOf(offer.kind))) : null;
}

export function renderPlayers(view: SittingView): void {
  const box = HUD.players;
  if (!box) return;
  const scouting = HUD.asks?.scouting() ?? null;
  const dataKey = JSON.stringify([view.seats.map((s) => [s.resolve, s.place, s.faces]), view.stage, view.you]);
  if (box.dataset.key !== dataKey) {
    box.dataset.key = dataKey;
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.seat : undefined;
    const choosing = choosingNow(view);
    box.replaceChildren(
      ...playerRows(view).map((row) => rowOf(view, row, tookOf(view, row.seat), choosing.includes(row.seat))),
    );
    if (focused !== undefined)
      box.querySelector<HTMLElement>(`[data-seat="${focused}"]`)?.focus({ preventScroll: true });
    box.dataset.scout = scouting === null ? "" : String(scouting);
    renderScouting(view, scouting);
    return;
  }
  const scoutKey = scouting === null ? "" : String(scouting);
  if (box.dataset.scout === scoutKey) return;
  box.dataset.scout = scoutKey;
  for (const child of box.children) {
    if (!(child instanceof HTMLElement)) continue;
    const on = child.dataset.seat === scoutKey && scoutKey !== "";
    child.classList.toggle("open", on);
    child.setAttribute("aria-pressed", String(on));
  }
  renderScouting(view, scouting);
}

function renderScouting(view: SittingView, seat: number | null): void {
  const strip = HUD.scouting;
  if (!strip) return;
  const them = seat === null ? undefined : view.seats[seat];
  strip.hidden = !them;
  const who = strip.querySelector(".who");
  const text = them ? `Scouting ${seatName(them)}` : "";
  if (who && who.textContent !== text) who.textContent = text;
}

export function markTable(stage: string | null): void {
  if (stage === null) delete document.body.dataset.live;
  else document.body.dataset.live = stage;
}
