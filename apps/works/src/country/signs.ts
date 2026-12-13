/** The shop shelf as Leaf last said it. The page never adds a sign to it. */
import { SHOPS, type ShopSign, type Signs } from "@sequoia-leaf/core/keepers.ts";
import { ask, isRecord } from "@sequoia-leaf/kit/net.ts";
import type { Town } from "@sequoia-leaf/world";

export function isSign(v: unknown): v is ShopSign {
  return (
    isRecord(v) &&
    typeof v.town === "number" &&
    Number.isSafeInteger(v.town) &&
    v.town >= 0 &&
    typeof v.shop === "number" &&
    Number.isSafeInteger(v.shop) &&
    !!SHOPS[v.shop]
  );
}
function isShelf(v: unknown): v is Signs {
  return isRecord(v) && Array.isArray(v.earned) && v.earned.every(isSign) && (v.hung === null || isSign(v.hung));
}
export const shelf: {
  signs: Signs | null;
  towns: readonly Town[];
  version: number;
  busy: boolean;
} = { signs: null, towns: [], version: 0, busy: false };

/** A board read begun before or during a change must not put yesterday's sign back. */
export function hearSigns(body: unknown, towns: readonly Town[], version: number): void {
  if (version !== shelf.version || shelf.busy || !isRecord(body) || !isShelf(body.signs)) return;
  shelf.towns = towns;
  shelf.signs = body.signs;
}

export type Choice =
  ({ action: "finish"; moves: readonly number[] } & ShopSign) | ({ action: "hang" } & ShopSign) | { action: "clear" };

export async function chooseSign(choice: Choice): Promise<string | null> {
  const retry = "Try again in a moment.";
  if (shelf.busy) return retry;
  shelf.busy = true;
  shelf.version++;
  try {
    const answer = await ask("/v1/game/world/keeper", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(choice),
    });
    if (answer.status === 200 && isShelf(answer.body)) {
      shelf.signs = answer.body;
      return null;
    }
    const code = isRecord(answer.body) ? answer.body.code : null;
    if (code === "away") return "Ride to this square and finish any letter first.";
    if (code === "shop_shut") return "This shop is closed.";
    if (code === "not_earned") return "Earn this sign at the shop first.";
    return retry;
  } finally {
    shelf.busy = false;
    shelf.version++;
  }
}
