/** A synthetic company for the walking and renovation tests. No new player
 * starts in this building. Real companies start with a single office. */
import { type Building, DAMAGE, hang, item, type Room, suite } from "../src/interiors.ts";

const hangFixtures = (r: Room): Room => ({ ...r, mounts: hang(r.kind, r.plot.w) });

export function exampleOffice(): Building {
  return {
    rooms: [
      suite("hall", -1, "south", { x: 0, y: 0, w: 18, h: 12, level: 0 }, { x: 9, y: 12, span: 1 }, [
        item("rug", 7, 4),
        item("desk", 8, 4, true),
        item("chair", 8, 3),
        item("chair", 9, 6),
        item("globe", 6, 4),
        item("lamp", 10, 4, true),
        item("bookcase", 4, 1),
        item("fern", 1, 2),
        item("citrus", 16, 2, true),
        item("runner", 2, 6, false, true),
        item("sofa", 2, 6),
        item("tea", 3, 8, true),
        item("lamp", 1, 6, true),
        item("cat", 5, 6),
        item("desk", 13, 6),
        item("chair", 13, 7),
        item("easel", 15, 5, true),
        item("roses", 15, 9, true),
        item("gramophone", 12, 4),
      ]),
      {
        ...suite("archive", 0, "west", { x: -17, y: 0, w: 16, h: 10, level: 0 }, { x: -1, y: 3, span: 3 }, [
          item("bookcase", 1, 2),
          item("bookcase", 1, 4),
          item("bookcase", 1, 6),
          item("bookcase", 13, 2),
          item("bookcase", 13, 4),
          item("bookcase", 13, 6),
          item("runner", 7, 3),
          item("desk", 7, 3, true),
          item("lamp", 8, 2, true),
          item("chair", 7, 4),
          item("globe", 10, 2),
          item("sofa", 4, 6),
          item("cat", 6, 7),
        ]),
        shut: true,
      },
      {
        ...suite("glasshouse", 0, "east", { x: 19, y: -1, w: 16, h: 12, level: 0 }, { x: 18, y: 4, span: 4 }, [
          item("fern", 2, 1),
          item("fern", 1, 3),
          item("citrus", 13, 2),
          item("roses", 2, 9),
          item("roses", 12, 9),
          item("aquarium", 7, 2),
          item("chair", 5, 7),
        ]),
        damage: [...DAMAGE],
      },

      {
        ...suite("observatory", 1, "north", { x: -15, y: -13, w: 11, h: 9, level: 0 }, { x: -11, y: -4, span: 3 }, [
          item("scope", 6, 1, true),
          item("orrery", 4, 4),
          item("bookcase", 1, 1),
          item("trunk", 1, 6),
          item("fern", 9, 6),
          item("standard", 9, 1),
          item("lamp", 2, 3),
        ]),
        seal: "hidden" as const,
        shut: true,
      },
      suite("corridor", 0, "up", { x: 5, y: -1, w: 16, h: 5, level: 1 }, { x: 12, y: 0, span: 2 }, [
        item("runner", 2, 2, false, true),
        item("clock", 1, 0, true),
        item("fern", 5, 0),
        item("lantern", 13, 0, true),
        item("bench", 10, 3),
      ]),
      suite("bedroom", 4, "west", { x: -5, y: -2, w: 9, h: 8, level: 1 }, { x: 4, y: 0, span: 3 }, [
        item("rug", 3, 3),
        item("bed", 1, 1),
        item("lamp", 3, 1, true),
        item("trunk", 1, 5),
        item("locker", 5, 0),
        item("cat", 4, 4),
        item("fern", 7, 6),
      ]),
    ].map(hangFixtures),
  };
}
