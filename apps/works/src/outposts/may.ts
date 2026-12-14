import { outpostRefusal, type Yard } from "@sequoia-leaf/factory";

/** The offer, the map and Notices all ask the same rule, leaving just the price to the gate. */
export const mayTakeOutpost = (home: Yard): boolean => outpostRefusal(home, Number.POSITIVE_INFINITY) === null;
