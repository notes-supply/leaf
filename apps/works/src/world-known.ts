/**
 * The world as the page last had it (`country-behind.ts` tells it as it comes, grown or not): what names your outposts
 * by their towns (`yours.ts`), with nothing of the picture loaded for it.
 */
import type { World } from "@sequoia-leaf/world";

export const worldKnown: { now: World | null } = { now: null };
