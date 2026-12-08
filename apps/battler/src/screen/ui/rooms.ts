import { type Description, register } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import {
  chairsOf,
  chairsOn,
  ECONOMY,
  ENDLESS,
  fieldCap,
  isHeld,
  lastRoom,
  type Room,
  ROOM_COUNT,
  roomAt,
  roomOf,
  roomsFought,
  type RoomSpec,
  type RunView,
} from "@sequoia-leaf/raid";
import { nowCalled, regularOf } from "@sequoia-leaf/raid/content/rooms.ts";

import { glyph, roomIcon } from "../art/icons.ts";
import { acrossName } from "../logic.ts";
import { LIVE, S } from "../state.ts";
import { pic } from "./cards.ts";
import { ruleRow } from "./rulecards.ts";
import { drawTrack, type Slot } from "./tracker.ts";

export function roomsShown(run: Pick<RunView, "room">): number[] {
  const first = Math.floor(run.room / ROOM_COUNT) * ROOM_COUNT;
  return Array.from({ length: ROOM_COUNT }, (_, i) => first + i);
}

export function outcomeOf(run: Pick<RunView, "record">, room: number): "won" | "lost" | "drawn" | "" {
  const record = run.record.findLast((r) => r.room === room);
  return record ? (record.result === "win" ? "won" : record.result === "loss" ? "lost" : "drawn") : "";
}

function pipClass(run: RunView, i: number, room: RoomSpec, fights: boolean): string {
  const state = outcomeOf(run, i);
  const here = fights && i === run.room && run.stage.phase !== "over" && state !== "won";
  const wing = i % ROOM_COUNT > 0 && roomAt(i - 1)?.wing !== room.wing ? " wing" : "";
  return `${room.kind} ${here ? "here lit" : state}${wing}${i === run.room ? " now" : ""}`.trim();
}

export function pipsOf(run: RunView): HTMLElement[] {
  return roomsShown(run).flatMap((i) => {
    const room = roomAt(i);
    return room ? [el("span", `k-slot pip ${pipClass(run, i, room, false)}`, {}, pic(roomIcon(room.kind)))] : [];
  });
}

function slotsOf(run: RunView): Slot[] {
  return roomsShown(run).flatMap((i): Slot[] => {
    const room = roomAt(i);
    if (!room) return [];
    const state = outcomeOf(run, i);
    return [
      {
        pic: roomIcon(room.kind),
        cls: pipClass(run, i, room, true),
        label: `Room ${i + 1}${state ? `, ${state}` : ""}`,
        ref: `room:${i}`,
        stop: i === run.room && run.stage.phase !== "over",
      },
    ];
  });
}

const drawn = { key: "" };
export const forgetTrack = (): void => void (drawn.key = "");

export function trackPlaque(): HTMLElement {
  register("room", (id) => (S.run ? roomDesc(Number(id), S.run) : null));
  return el("div", "k-plaque hung", {
    id: "track",
    onkeydown: (e: Event) => {
      const key = "key" in e ? e.key : "";
      const step = key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0;
      const pips = [
        ...(e.currentTarget instanceof HTMLElement ? e.currentTarget.querySelectorAll<HTMLElement>(".pip") : []),
      ];
      const next = pips[pips.findIndex((p) => p === document.activeElement) + step];
      if (step === 0 || !next) return;
      e.preventDefault();
      next.focus();
    },
  });
}

export function renderTrack(run: RunView): void {
  const track = document.getElementById("track");
  if (!track || LIVE.seat) return;
  const key = `${S.runs}:${run.way.course.id}:${run.room}:${run.stage.phase}:${roomsFought(run)}`;
  if (key === drawn.key) return;
  drawn.key = key;
  const where = run.room >= ROOM_COUNT ? (["Room ", String(run.room + 1)] as const) : null;
  drawTrack(track, { where, slots: slotsOf(run), key, clock: null });
}

export function chairsTaken(run: RunView): HTMLElement {
  const free = run.board.filter((p) => p !== null).length - chairsOn(run);
  const extra = free > 0 ? [el("span", "stowed", { text: `+${free}` })] : [];
  return el("span", "k-dim fielded", {}, pic(glyph("figure")), `${chairsOn(run)}/${fieldCap(run)}`, ...extra);
}

function across(run: RunView): string {
  if (regularOf(run.foe)) return `${acrossName(run.foe)} ${run.foe.title}.`;
  if (isHeld(run, run.room))
    return run.foe.by === member()?.id
      ? "Held by you: your board at this room."
      : `Held by ${run.foe.who}: ${run.foe.title}.`;
  return `${acrossName(run.foe)}${run.foe.title ? `: ${nowCalled(run.foe.title)}` : ""}.`;
}

const pastFifteen = (run: RunView, index: number): boolean => lastRoom(run) === Infinity && index >= ROOM_COUNT;

function gives(index: number, room: Room, run: RunView): string {
  const lose = `Lose: 1 of ${ECONOMY.componentsLost}.`;
  if (room.kind === "spar" && isHeld(run, index))
    return `${index === run.room ? "" : "Held by the last member to win it this week, or a regular while nobody has. "}Win it, and your board holds it.`;
  if (room.kind === "spar") return "A regular's party. It gives no components.";
  if (room.kind === "trouble") return `Win: pick 1 of ${ECONOMY.componentsWon} components. ${lose}`;
  if (index === lastRoom(run)) return "The last room. It is fought again until it is won or health runs out.";
  const chair = pastFifteen(run, index) && chairsOf(run) < ENDLESS.chairs ? " Win: 1 more chair." : "";
  return `Win: pick 1 of ${ECONOMY.componentsWon} components, twice. ${lose}${chair}`;
}

function roomDesc(index: number, run: RunView): Description | null {
  const spec = roomAt(index);
  if (!spec || index > lastRoom(run)) return null;
  const room = roomOf(run, index);
  const state = outcomeOf(run, index);
  const here = run.room === index && run.stage.phase !== "over";
  const kind = room.kind === "spar" ? "Sparring" : room.kind === "boss" ? "A boss" : "Trouble";
  const lines = [
    here ? across(run) : null,
    state === "won" ? "Won." : state === "lost" ? "Lost." : state === "drawn" ? "A draw." : gives(index, room, run),
    ECONOMY.boonRooms.some((r) => r === index) ? "A boon after it, won or lost." : null,
    pastFifteen(run, index) && room.kind !== "spar" ? `+${Math.round(room.might - 100)}% health and attack.` : null,
  ];
  const rules = room.named.map((rule) => ({ body: ruleRow(rule) }));
  return {
    name: `Room ${index + 1}`,
    icon: roomIcon(room.kind),
    tag: `${kind}, wing ${spec.wing}.`,
    blocks: [{ body: lines.filter((l) => l !== null).join(" ") }, ...rules],
  };
}
