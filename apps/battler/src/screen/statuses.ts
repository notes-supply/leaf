import { CREAM, EARTH, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import type { FightEvent } from "@sequoia-leaf/raid";

import { droppedDown } from "./canopy.ts";
import { burst } from "./fx.ts";
import { cracked } from "./litter.ts";
import { LOOKS } from "./looks.ts";
import type { Actor } from "./motion.ts";
import { snd } from "./sounds.ts";
import { wallDown, wallUp } from "./walls.ts";

type Status = Extract<FightEvent, { t: "status" }>;
const UP = -Math.PI / 2;

export function treeStatus(a: Actor, ev: Status, at: number): void {
  if (ev.status === "cracked") cracked(a, ev.amount);
  else if (ev.status === "firewall") wallUp(ev.id, ev.by, at);
  else if (ev.status === "sundered") burst(a.x, a.y - 8, 6, [STONE[2], STONE[3], CREAM], { speed: 30, ttl: 0.35 });
}

export function statusOff(a: Actor, ev: Status, at: number): void {
  if (ev.status === "shield") burst(a.x, a.y - 9, 8, [WATER[3], CREAM], { speed: 34, ttl: 0.35 });
  else if (ev.status === "firewall") wallDown(ev.id);
  else if (ev.status !== "hidden") return;
  else if (droppedDown(a, at) || LOOKS[a.unit.kind]?.hides === "pose") a.hopAt = at;
  else {
    burst(a.x, a.y, 10, [EARTH[1], EARTH[2], EARTH[0]], { speed: 34, ttl: 0.45, toward: UP, spread: 2 });
    a.hopAt = at;
    snd.dig();
  }
}

export function hides(a: Actor, at: number): void {
  if (at < 0 || LOOKS[a.unit.kind]?.hides === "pose") return;
  burst(a.x, a.y, 10, [EARTH[1], EARTH[2], EARTH[0]], { speed: 30, ttl: 0.45, toward: UP, spread: 2 });
  snd.dig();
}
