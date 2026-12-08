import { fixedKeymap } from "@sequoia-leaf/kit/keyboard.ts";

export const RAID_KEYS = fixedKeymap({
  buttons: { shelf: "At the table", does: "Go from button to button, and press one", keys: ["Tab", "Enter"] },
  rooms: {
    shelf: "At the table",
    does: "Go from room to room on the track of rooms, and from tab to tab",
    keys: ["ArrowLeft", "ArrowRight"],
  },
  back: {
    shelf: "At the table",
    does: "Put down, put away, back to your own board, or this menu",
    keys: ["Escape"],
  },
  scout: {
    shelf: "At a live table",
    does: "See a player's board, in the order of the list",
    keys: ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8"],
    each: "Player",
  },
  home: { shelf: "At a live table", does: "Back to your own board", keys: ["Space"] },
});
