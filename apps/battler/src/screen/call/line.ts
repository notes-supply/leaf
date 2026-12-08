import { callLine } from "@sequoia-leaf/kit/call.ts";
import { outside } from "@sequoia-leaf/kit/net.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { ROOM_COUNT } from "@sequoia-leaf/raid";
import { CHAIRS } from "@sequoia-leaf/raid/sitting/sitting.ts";
import type { SittingView } from "@sequoia-leaf/raid/sitting/view.ts";

import { tablesWhy } from "../live/listing.ts";
import { clockText, placeText } from "../live/reads.ts";
import { liveLine, liveView } from "../live/seated.ts";

export function tableLine(view: SittingView | null, now: number, why: string | null): string {
  if (view === null) return why ?? "Finding this call's table";
  const { stage } = view;
  if (stage.at === "open") return `${clockText(view, now)} · ${stage.sat.length} of ${CHAIRS} seated`;
  const place = view.you === null ? null : (view.seats[view.you]?.place ?? null);
  if (stage.at === "over")
    return place === null ? clockText(view, now) : `${clockText(view, now)} · ${placeText(place)}`;
  const room = view.room < ROOM_COUNT ? `Room ${view.room + 1} of ${ROOM_COUNT}` : `Room ${view.room + 1}`;
  return `${room} · ${clockText(view, now)}`;
}

export function openCallLine(scope: Scope): void {
  callLine(scope, () => tableLine(liveView(), liveLine()?.now() ?? outside.now(), tablesWhy()));
}
