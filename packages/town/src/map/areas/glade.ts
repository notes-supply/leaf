/**
 * The Grove's glade, in the woods south of the square: the way down to it from the fire, between the
 * lantern post and the Tally; the young sequoia with its lanterns, the Grove's standing stone before
 * it, the ring of low stones round them, and the young trees along the glade's edge.
 */

import type { Area } from "../rows.ts";

export const GLADE: Area = {
  pieces: [
    // The great trunks in the town's new corners.
    { id: "trunk-glade-west", kind: "trunk", x: -14, y: 478, look: 6 },
    { id: "trunk-glade-east", kind: "trunk", x: 526, y: 482, look: 7 },
    // The woods' own growth, painted on the ground once: by where the woods are, not by this point.
    { id: "thicket", kind: "thicket", x: 256, y: 344 },
    // The tree, by the middle of its foot, and the stone before it.
    { id: "grove-tree", kind: "grove-tree", x: 176, y: 404 },
    { id: "grove", kind: "grove", x: 176, y: 421 },
    // A lantern where the way comes out of the trees.
    { id: "post-glade", kind: "post", x: 268, y: 394 },
    // The ring of low stones, evenly round the tree and the stone: open to the south, where the member stands.
    {
      id: "stones-grove",
      kind: "rock",
      piece: "grove",
      points: [
        [-31, 9, 1],
        [-37, -4, 1],
        [-29, -16, 1],
        [29, -16, 1],
        [37, -4, 1],
        [31, 9, 1],
      ],
    },
    // The young trees that stand where the glade meets the woods, west round to east.
    {
      id: "firs-glade",
      kind: "fir",
      points: [
        [112, 414, 1],
        [108, 440, 2],
        [130, 462, 0],
        [226, 468, 1],
        [286, 452, 2],
        [296, 422, 1],
        [286, 398, 0],
      ],
    },
    {
      id: "flowers-glade-west",
      kind: "flower",
      points: [
        [134, 432, 0],
        [140, 435, 1],
        [129, 436, 2],
        [136, 440, 0],
        [145, 431, 2],
      ],
    },
    {
      id: "flowers-glade-east",
      kind: "flower",
      points: [
        [244, 446, 2],
        [250, 449, 0],
        [239, 450, 1],
        [246, 454, 2],
        [255, 445, 1],
      ],
    },
    {
      id: "ferns-glade",
      kind: "fern",
      points: [
        [234, 356, 1],
        [270, 372, 0],
        [152, 398, 2],
        [202, 396, 0],
      ],
    },
    { id: "mushroom-glade", kind: "mushroom", x: 262, y: 426, look: 1 },
  ],
  places: [
    {
      id: "grove",
      name: "The Grove",
      about: "Pull prizes for Leaf.",
      piece: "grove",
      stand: { x: 0, y: 14 },
      face: 3,
      // Over the tree's top, so the tag never lies across the lit tree behind the stone.
      prompt: { x: 0, y: -120 },
    },
  ],
  clearings: [{ piece: "grove", x: 0, y: 15, r: 13 }],
  paths: [
    [249, 296, 252, 350, 6], // on south from the square, into the trees
    [252, 350, 246, 394, 6],
    [246, 394, 206, 430, 6], // and round to the stone
    [206, 430, 182, 436, 6],
  ],
};
