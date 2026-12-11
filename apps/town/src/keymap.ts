import { type ActionOf, keymap, WALKING } from "@sequoia-leaf/kit/keyboard.ts";

export const TOWN_KEYS = keymap("town", {
  ...WALKING,
  use: { shelf: "Doing", does: "Use, talk or sit", keys: ["KeyE", "Space"] },
  chat: { shelf: "Doing", does: "Open chat", keys: ["KeyT"] },
  // Keep the existing binding for a single line. When talk is closed it still acts as Use.
  talk: { shelf: "Doing", does: "Quick chat", keys: ["Enter"] },
  back: { shelf: "Doing", does: "Put away, or this menu", keys: ["Escape"] },
  rotate: { shelf: "Decorating a camp", does: "Rotate", keys: ["KeyR"] },
  stow: { shelf: "Decorating a camp", does: "Put away in Storage", keys: ["Delete", "Backspace"] },
});

export type TownAction = ActionOf<typeof TOWN_KEYS>;
