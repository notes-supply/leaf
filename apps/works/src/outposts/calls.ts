/**
 * What the page asks of Leaf about outposts, as one interface: the public list of held gates (whose each one is), taking
 * a gate at the price shown, and giving one up. Leaf's routes: `POST /v1/game/world/outposts` `{ site, price }` and
 * `DELETE /v1/game/world/outposts/:site`, each answering the caller's outposts; the world's answer carries every held
 * gate and `my_outposts`, whose `open` (`WORLD_OUTPOSTS`) is what keeps outposts dark (`open.ts`).
 */
import { ask, isRecord } from "@sequoia-leaf/kit/net.ts";

import { refreshClaims } from "../country/claims.ts";

/** What is said where Leaf could not be asked. */
export const UNASKED = "Leaf could not be asked. Try again in a moment.";

/** A gate somebody holds: its site, and its holder's name as the map names holders. */
export interface HeldGate {
  readonly site: number;
  readonly holder: string;
}

/** What taking a gate came to: yours (your yard is read again), taken by somebody else meanwhile, refused in Leaf's words, not open yet, or no answer. */
export type Taking =
  | { readonly is: "taken" }
  | { readonly is: "gone"; readonly holder: string }
  | { readonly is: "refused"; readonly why: string }
  | { readonly is: "closed" }
  | { readonly is: "failed" };

/** What giving a gate up came to. */
export type Releasing =
  | { readonly is: "released" }
  | { readonly is: "refused"; readonly why: string }
  | { readonly is: "closed" }
  | { readonly is: "failed" };

/** Leaf's outposts: the held gates (none where Leaf could not say), a take at the price the page showed, a release. */
export interface OutpostCalls {
  held(): Promise<readonly HeldGate[] | null>;
  take(site: number, price: number): Promise<Taking>;
  release(site: number): Promise<Releasing>;
}

/** Each refusal of a take or a give-up (Leaf's `OutpostRefused`), in one plain line for the gate's card. */
export const REFUSED: Readonly<Record<string, string>> = {
  outposts_shut: "Outposts are not open yet.",
  not_outpost: "That is a home site, not an outpost gate.",
  taken: "Somebody else holds this gate.",
  gone: "This account was joined to another. Open the page again.",
  no_home: "Your yard is not on its home's land yet.",
  too_many: "You hold as many outposts as may be held.",
  not_yet: "Finish the commission shown on the gate before taking it.",
  price_moved: "The price has changed. Look at it again.",
  not_enough_coins: "Not enough Coins for this gate.",
  no_room: "This gate's land could not be made.",
  not_laid: "Its land is still being made. Try again in a moment.",
  not_yours: "That outpost is not yours.",
  not_bare: "Take up everything on it but its house first.",
};

/** A refusal's code, where an answer is one (409 with a code). */
const refusalOf = (status: number, body: unknown): string | null =>
  status === 409 && isRecord(body) && typeof body.code === "string" ? body.code : null;

/** What Leaf last said of outposts in the world's answer: every held gate, and whether new takes are open; none before it has said. */
const heard: { held: HeldGate[] | null; open: boolean } = { held: null, open: false };

/** The held gates of the world's answer (`outposts`, in a home claim's shape), or none where it has none. */
function heldOf(body: unknown): HeldGate[] | null {
  if (!isRecord(body) || !Array.isArray(body.outposts)) return null;
  return body.outposts.flatMap((c): HeldGate[] =>
    isRecord(c) && typeof c.site === "number"
      ? [{ site: c.site, holder: typeof c.name === "string" && c.name !== "" ? c.name : "Somebody" }]
      : [],
  );
}

/** The world's answer read for outposts, wherever the page asks for it (`country/wired.ts`): the held gates, and whether new takes are open. */
export function heardWorld(body: unknown): void {
  const held = heldOf(body);
  const mine = isRecord(body) && isRecord(body.my_outposts) ? body.my_outposts : null;
  if (held === null || mine === null) return;
  Object.assign(heard, { held, open: mine.open === true });
}

/** Who holds the gate on `site`, as Leaf last said; none for a free gate, or before Leaf has said. */
export const gateHolder = (site: number): string | null => heard.held?.find((g) => g.site === site)?.holder ?? null;

/** Whether Leaf says new outposts may be taken. */
export const outpostsOpen = (): boolean => heard.open;

/** Leaf's routes for outposts. */
export const leafCalls: OutpostCalls = {
  held: async () => heldOf(await refreshClaims()),
  take: async (site, price) => {
    const a = await ask("/v1/game/world/outposts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ site, price }),
    });
    if (a.status === 200) return { is: "taken" };
    const code = refusalOf(a.status, a.body);
    // Taken since the page last heard: who holds it now, asked again.
    if (code === "taken") {
      const held = await leafCalls.held();
      if (held === null && !gateHolder(site)) heard.held = [...(heard.held ?? []), { site, holder: "Somebody" }];
      return { is: "gone", holder: held?.find((h) => h.site === site)?.holder ?? "Somebody" };
    }
    if (code === "outposts_shut") return { is: "closed" };
    // The rules know how many gates the member holds, even if the page is a step behind.
    if (code === "not_yet" && isRecord(a.body) && typeof a.body.message === "string" && a.body.message)
      return { is: "refused", why: `${a.body.message}.` };
    return code === null ? { is: "failed" } : { is: "refused", why: REFUSED[code] ?? "Leaf would not take it." };
  },
  release: async (site) => {
    const a = await ask(`/v1/game/world/outposts/${site}`, { method: "DELETE" });
    if (a.status === 200) {
      if (heard.held) heard.held = heard.held.filter((g) => g.site !== site);
      return { is: "released" };
    }
    const code = refusalOf(a.status, a.body);
    if (code === "outposts_shut") return { is: "closed" };
    return code === null ? { is: "failed" } : { is: "refused", why: REFUSED[code] ?? "Leaf would not give it up." };
  },
};

/** The calls the page makes (a test's own, where it gives some). */
export const outpostCalls: { now: OutpostCalls } = { now: leafCalls };
