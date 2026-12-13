/**
 * The names the Clock goes by on the page, for whoever points at it from outside the section (the
 * guide's "Show me"). They are part of its contract: none changes with what the clock is.
 *
 * - `CLOCK_ID`: the id of the Clock section's own element (`section.ts`). One is on the page at a time:
 *   on the piece's card where a card has the room, else on the clock's own card (`ui/clocks.ts`).
 * - `PERCENT_ID`: the id of its percent field.
 * - `CLOCK_BUTTON`: the class of the button on a piece's card that opens the clock's own card, where
 *   the section does not stand on the piece's card (a phone's sheet). Its words say the clock
 *   ("Clock 100%", "Clock 37.5%"); its class does not.
 * - `MATCH_ID`: the id of the section's Match button, there whether or not it has anything to set.
 */
export const CLOCK_ID = "clock";
export const PERCENT_ID = "clock-percent";
export const CLOCK_BUTTON = "clk-open";
export const MATCH_ID = "clock-match";
