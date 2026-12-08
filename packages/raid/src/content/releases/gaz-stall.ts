// The eras before this one are live at no moment, so their stored runs keep it to whoever pulled it.
import type { Patch } from "../patch.ts";

export const GAZ_STALL: Patch = {
  release: "gaz-stall",
  figures: {
    change: {
      "banner-1": {
        mana: [30, 90],
        ability: {
          name: "I heard you weren't graiding.",
          shape: "bolt",
          text: "Picks the enemy who has taken the least damage so far, wherever they are, and stuns them for {stun} seconds. If several have taken the same, it picks the one who has dealt the least. One second later, {damage} magic damage to them and to every enemy touching them.",
          n: { stun: [1.5, 2, 3], damage: [370, 640, 1450] },
          short: "Stuns enemy with least damage taken {stun}s. 1s later, {damage} magic to them and those touching.",
        },
      },
    },
  },
};
