import { type ActionOf, keymap, WALKING } from "@sequoia-leaf/kit/keyboard.ts";

export const TOWN_KEYS = keymap("town", {
  ...WALKING,
  use: { shelf: "Doing", does: "Use, talk or sit", keys: ["KeyE", "Space"] },
  // While chat is closed, it uses, as it always did.
  talk: { shelf: "Doing", does: "Chat", keys: ["Enter"] },
  back: { shelf: "Doing", does: "Put away, or this menu", keys: ["Escape"] },
  rotate: { shelf: "Decorating a camp", does: "Rotate", keys: ["KeyR"] },
  stow: { shelf: "Decorating a camp", does: "Put away in Storage", keys: ["Delete", "Backspace"] },
});

export type TownAction = ActionOf<typeof TOWN_KEYS>;
