/**
 * How large the far rungs' markers are (`markers.ts`): pixels of the page's words (`plates.ts`) to a
 * pixel of a marker, and how far one reaches from its middle, for the names to keep clear of (your
 * home's plate, `country.ts`). Its own module, so the map's drawing reads it without the markers'.
 */

/** Pixels of the page's words to a pixel of a marker: so it stands about two lines of the interface's text tall, as large on a phone as on a large screen. */
export const MARKER_PX = 2;

/** How far a marker reaches from its middle, with its nose, in its own pixels: across, and up and down. */
export const REACH = { across: 5, down: 6 } as const;

/** How far a marker reaches up or down from its middle, in screen pixels at `u` screen pixels to a pixel of the words. */
export const markerReach = (u: number): number => REACH.down * u * MARKER_PX;
