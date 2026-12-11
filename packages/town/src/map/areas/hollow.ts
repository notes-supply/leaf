/**
 * The Hollow's nook, in the woods east of the Grove's glade: where the way down from the fire comes out
 * of the trees it forks at the lantern, west to the Grove and east to the great fallen log critters are
 * kept in. The log lies along the nook's north side, its door towards the fork; a critter idles before
 * it, and what grows round it is what grows round it on the Critters screen.
 */

import type { Area } from "../rows.ts";

export const HOLLOW: Area = {
  pieces: [
    // The log, by the foot of its door.
    // It lies just far enough east that none of it shows from the Grove's stone on a wide screen.
    { id: "hollow", kind: "hollow", x: 356, y: 408 },
    { id: "hollow-critter", kind: "critter", piece: "hollow", x: 46, y: 10 },
    { id: "rock-hollow", kind: "rock", piece: "hollow", x: 93, y: 4, look: 0 },
    { id: "mushroom-hollow", kind: "mushroom", piece: "hollow", x: -34, y: 13, look: 0 },
    {
      id: "ferns-hollow",
      kind: "fern",
      piece: "hollow",
      points: [
        [-25, 2, 0],
        [80, 9, 1],
      ],
    },
    {
      id: "flowers-hollow",
      kind: "flower",
      piece: "hollow",
      points: [
        [24, 26, 0],
        [30, 29, 1],
        [19, 30, 2],
        [26, 34, 0],
        [35, 25, 2],
      ],
    },
    // The young trees along the nook's edge, from the gap it is come in by round to the log's far end.
    {
      id: "firs-hollow",
      kind: "fir",
      points: [
        [298, 388, 1],
        [332, 452, 2],
        [384, 462, 0],
        [418, 450, 1],
        [456, 430, 2],
      ],
    },
  ],
  places: [
    {
      id: "hollow",
      name: "The Hollow",
      about: "Critters live here. Catch them, send them on walks and look after them.",
      piece: "hollow",
      // Beside the door, looking in: the door and its lantern stay in sight of whoever stands there.
      stand: { x: -14, y: 6 },
      face: 2,
      // Over the twig and the lantern, clear of the log.
      prompt: { x: 0, y: -68 },
    },
  ],
  clearings: [{ piece: "hollow", x: -9, y: 8, r: 11 }],
  paths: [
    [246, 398, 290, 411, 5], // east off the way, under the lantern
    [290, 411, 344, 416, 5], // and along to the log's door
  ],
};
