import { SETTLED_ROOM } from "@sequoia-leaf/country";

/** A return has its own fit check. Only a new home needs the extra room. */
export const ROOM_TO_MOVE = `After you buy land, a new site needs at least ${Math.round((SETTLED_ROOM - 1) * 100)}% more room than your land covers.`;
