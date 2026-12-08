import { GOLD } from "@sequoia-leaf/kit/palette.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { clamp } from "@sequoia-leaf/kit/util.ts";
import { HOME } from "@sequoia-leaf/town/clock.ts";
import { piece, TRAIL } from "@sequoia-leaf/town/map/map.ts";

import { cheerAll, hop } from "./actors.ts";
import { float, sparkle } from "./fx.ts";
import { type Actor, cue, G, hooks, stepCues, stepLater } from "./game.ts";
import { guild, type Happening, type Person } from "./guild.ts";
import { crownBanner, flown, hangs, landLantern } from "./town.ts";
import { visitorOf } from "./visitors.ts";

export const cheered: { what: string; at: number }[] = [];

const inTownAs = (p: Person): Actor | null => (p.you ? G.player : visitorOf(p));

function cheer(h: Extract<Happening, { at: number }>, at: number): void {
  cheerAll(at);
  for (const p of h.who) {
    const a = inTownAs(p);
    if (a) hop(a, 3, (G.now - at) / 1000);
  }
  cheered.push({ what: h.kind === "party" ? h.raid : h.land, at });
  if (cheered.length > 20) cheered.shift();
}

function realNews(who: Person, h: Happening): void {
  guild.say(h, hooks.feed);
  const a = inTownAs(who);
  if (!a || a.away) return;
  sfx.levelUp();
  sparkle(a.x, a.y - 10, 20, 7);
  if (h.kind === "reached") float(a.x, a.y - 32, `Level ${h.level}!`, GOLD[2], 2.2);
  hop(a, 3);
}

function stage(h: Happening): void {
  if (G.where !== "town") return;
  switch (h.kind) {
    case "war": {
      const { at } = h;
      cue(at, () => {
        sfx.fanfare();
        guild.say(h, hooks.feed);
      });
      cue(at + 700, () => cheer(h, at + 700));
      cue(flown(at)?.full ?? at, crownBanner);
      return;
    }
    case "party": {
      const at = h.at + HOME.cheer;
      cue(at, () => {
        sfx.fanfare();
        guild.say(h, hooks.feed);
        cheer(h, at);
      });
      const hang = h.at + HOME.hang;
      cue(hang, () => {
        if (hangs(hang)) sfx.pop();
      });
      cue(hang + 900, () => landLantern(hang));
      return;
    }
    case "reached":
    case "milestone":
      realNews(h.who, h);
  }
}

let hearing = false;
export function beginEvents(): void {
  if (hearing) return;
  hearing = true;
  guild.hear(stage);
}

export function stepEvents(): void {
  stepLater();
  stepCues();
  const all = G.player ? [G.player, ...G.folk] : [...G.folk];
  const gate = piece("gate");
  for (const a of all) {
    if (a.away) continue;
    a.alpha = a.y < gate.y ? clamp((a.y - TRAIL.out.y) / 12, 0, 1) : 1;
  }
}
