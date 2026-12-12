/**
 * What a member tells the people who make Leaf from inside a page ("Tell us what broke" in the settings menu): one
 * text, the page it was sent from, and which build and browser, kept by the server and read by staff.
 */
import { DAY_MS } from "./days.ts";

export const FEEDBACK_PATH = "/v1/game/feedback";

/** The longest text a member may send, in characters as a text box counts them. */
export const FEEDBACK_MOST = 1000;

/** The pages that send it: the critters page is the town's, but told apart. */
export const FEEDBACK_PAGES = ["town", "works", "critters", "battler"] as const;
export type FeedbackPage = (typeof FEEDBACK_PAGES)[number];

/** How many one member may send: five an hour and twenty a day, each counted back from now. */
export const FEEDBACK_LIMITS = { hour: { ms: DAY_MS / 24, most: 5 }, day: { ms: DAY_MS, most: 20 } } as const;

/** The server's answer to one over a limit (`code`), which the box says plainly. */
export type FeedbackFull = keyof typeof FEEDBACK_LIMITS;
