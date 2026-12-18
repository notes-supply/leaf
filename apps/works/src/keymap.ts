/** What each key does in the Works (`keyboard.ts` in the kit). */
import { type ActionOf, keymap, WALKING } from "@sequoia-leaf/kit/keyboard.ts";

export const WORKS_KEYS = keymap("works", {
  // In somebody else's yard, where there is no figure of yours, the walking keys move the view.
  ...WALKING,
  home: { shelf: "Walking", does: "Bring the view back to you", keys: ["Space"] },
  // Only on a yard on its site, outside the fence.
  trap: { shelf: "Walking", does: "Call the pony trap, or get down", keys: ["KeyV"] },
  zoomIn: { shelf: "Looking about", does: "Zoom in", keys: ["Shift+Equal", "NumpadAdd"], repeats: true },
  zoomOut: { shelf: "Looking about", does: "Zoom out", keys: ["Shift+Minus", "NumpadSubtract"], repeats: true },
  // Only on a yard in the country: out to the whole of it, your home marked; Yard in the corner, where Map was, brings you back.
  map: { shelf: "Looking about", does: "The map", keys: ["KeyN"] },
  borders: { shelf: "Looking about", does: "Plot borders", keys: ["KeyB"] },
  bare: { shelf: "Looking about", does: "Hide the interface", keys: ["KeyH"] },
  // The nth slot picks the nth tool in the toolbar, whichever key the player has put in it.
  tool: {
    shelf: "Building",
    does: "Pick a tool, in toolbar order",
    each: "Tool",
    keys: [
      "Digit1",
      "Digit2",
      "Digit3",
      "Digit4",
      "Digit5",
      "Digit6",
      "Digit7",
      "Digit8",
      "Digit9",
      "Digit0",
      "Minus",
      "Equal",
    ],
  },
  rotate: { shelf: "Building", does: "Rotate", keys: ["KeyR"] },
  flip: { shelf: "Building", does: "Flip a sorter", keys: ["KeyX"] },
  grade: { shelf: "Building", does: "Change the grade", keys: ["KeyG"] },
  another: { shelf: "Building", does: "Pick the piece pointed at", keys: ["KeyQ"] },
  remove: { shelf: "Building", does: "Remove", keys: ["KeyE"] },
  undo: { shelf: "Building", does: "Undo", keys: ["Ctrl+z", "KeyZ"], repeats: true },
  redo: { shelf: "Building", does: "Redo", keys: ["Ctrl+Shift+z", "Ctrl+y"], repeats: true },
  select: { shelf: "An area", does: "Select", keys: ["KeyF"] },
  move: { shelf: "An area", does: "Move what is marked; with nothing marked, the yard", keys: ["KeyM"] },
  paint: { shelf: "An area", does: "Copy what is marked; with nothing marked, paint a line", keys: ["KeyC"] },
  clear: { shelf: "An area", does: "Remove what is marked", keys: ["Delete"] },
  orders: { shelf: "Panels", does: "Orders", keys: ["KeyO"] },
  board: { shelf: "Panels", does: "Top yards", keys: ["KeyT"] },
  tier: { shelf: "Panels", does: "This tier", keys: ["KeyP"] },
  research: { shelf: "Panels", does: "Research", keys: ["KeyL"] },
  equipment: { shelf: "Panels", does: "Equipment and hunts", keys: ["KeyJ"] },
  depot: { shelf: "Panels", does: "The depot", keys: ["KeyI"] },
  back: { shelf: "Panels", does: "Put away, or this menu", keys: ["Escape"] },
});

/** One of the Works' actions. */
export type WorksAction = ActionOf<typeof WORKS_KEYS>;

/** What the keys that turn a piece in hand do, after what a line says: " R rotates it, X flips it." (flips for a sorter); nothing for a key the player has left empty. */
export function turns(flips = false): string {
  const said = [
    [WORKS_KEYS.name("rotate"), "rotates it"],
    [flips ? WORKS_KEYS.name("flip") : null, "flips it"],
  ].flatMap(([key, does]) => (key ? [`${key} ${does}`] : []));
  return said.length === 0 ? "" : ` ${said.join(", ")}.`;
}
