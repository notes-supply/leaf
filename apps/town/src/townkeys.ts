import { placeOf } from "@sequoia-leaf/kit/keyboard.ts";
import { forControl, heldAgain, onControl, pressesButtons, typing } from "@sequoia-leaf/kit/keys.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { unlock } from "@sequoia-leaf/kit/sound.ts";

import { TOWN_KEYS } from "./keymap.ts";
import type { Scene } from "./stage.ts";

interface KeysOf {
  readonly away: () => boolean;
  readonly mayAct: () => boolean;
  readonly talkOpen: () => boolean;
  readonly openChat: (mode: "line" | "log") => void;
  readonly closeChat: () => boolean;
  readonly scene: () => Pick<Scene, "act" | "back" | "key">;
  readonly settings: () => void;
}

function use(e: KeyboardEvent, repeated: boolean, scene: Pick<Scene, "act">): void {
  const onButton = onControl(e);
  const presses = pressesButtons(placeOf(e));
  if (!repeated && (!presses || !onButton)) scene.act();
  if (presses && (!onButton || repeated)) e.preventDefault();
}

export const usesKey =
  (done: () => void) =>
  (e: KeyboardEvent): boolean => {
    const key = TOWN_KEYS.of(e);
    if ((key?.id !== "use" && key?.id !== "talk") || key.again || forControl(e)) return false;
    e.preventDefault();
    done();
    return true;
  };

export function listenKeys(scope: Scope, of: KeysOf): Set<string> {
  const down = new Set<string>();
  scope.on(window, "keydown", (e) => {
    unlock();
    if (of.away() || typing(e) || e.defaultPrevented) return;
    const pressed = TOWN_KEYS.of(e)?.id;
    const repeated = heldAgain(e);
    if ((pressed === "chat" || pressed === "talk") && of.talkOpen() && of.mayAct() && !forControl(e)) {
      e.preventDefault();
      down.clear();
      if (!repeated) of.openChat(pressed === "chat" ? "log" : "line");
      return;
    }
    if (pressed === "chat") return;
    const act = pressed === "talk" ? "use" : pressed;
    if (act === "use") return use(e, repeated, of.scene());
    if (act === undefined || !of.mayAct() || forControl(e)) return;
    if (act === "back") {
      if (!repeated && !of.closeChat() && !of.scene().back()) of.settings();
      return;
    }
    if (!repeated && of.scene().key(act)) {
      e.preventDefault();
      return;
    }
    if (!TOWN_KEYS.held(act)) return;
    e.preventDefault();
    down.add(placeOf(e));
  });
  scope.on(window, "keyup", (e) => {
    down.delete(placeOf(e));
  });
  return down;
}
