/**
 * Taking a site, in order: the yard saved first (it takes no command from the press on, and every
 * command it sent is answered: `saveForHome` in `yard.ts`), so none reaches Leaf after the yard is set
 * on its new land; then Leaf asked, and asked again after the seconds it says while it makes the land;
 * the state moved by each step (`choosing.ts`). A take refused, given up or not saved in time lets the
 * yard take commands again as it was; a home taken keeps it still until the page opens again there.
 */
import type { Choosing, Event } from "./choosing.ts";
import type { Taking } from "./routes.ts";

/** Milliseconds a take waits for the yard's own commands to be answered before it gives up. */
export const SAVE_MOST = 20_000;

/** The yard saved for a take, or not within the time allowed; either way, what lets it take commands again. */
export interface Saving {
  readonly saved: boolean;
  readonly letGo: () => void;
}

/** What a take needs: the yard saved, Leaf asked, a wait, and the state now and a step of it. */
export interface Taker {
  save(most: number): Promise<Saving>;
  take(site: number): Promise<Taking>;
  wait(seconds: number): Promise<void>;
  now(): Choosing;
  do(e: Event): void;
}

/** Leaf asked to take the site, and asked again while it makes the land, until it answers otherwise. */
async function ask(t: Taker): Promise<void> {
  for (;;) {
    const { stage } = t.now();
    if (stage.is !== "taking") return;
    // oxlint-disable-next-line no-await-in-loop -- one take at a time, asked again only when Leaf says
    const answer = await t.take(stage.site);
    t.do({ do: "taking", answer });
    const { again } = t.now();
    if (t.now().stage.is !== "taking" || again === null) return;
    // oxlint-disable-next-line no-await-in-loop -- as above
    await t.wait(again);
  }
}

/** Takes the site pressed: one press, the yard saved first, Leaf asked again while it makes the land. */
export async function takeSite(t: Taker): Promise<void> {
  t.do({ do: "take" });
  if (t.now().stage.is !== "taking") return;
  const saving = await t.save(SAVE_MOST);
  t.do({ do: "saved", ok: saving.saved });
  if (saving.saved) await ask(t);
  // In its home (taken here, or Leaf says it has one), the page opens again there: the yard stays still till then.
  const end = t.now().stage.is;
  if (end !== "taken" && end !== "home") saving.letGo();
}
