/**
 * A field on a card that is typed in (a clock's, a splitter's share): what holds for each, whatever
 * its number means.
 *
 * - While it is typed in, the field is what Escape puts away, before the card it is on
 *   (`dialog.ts`): what was typed is dropped (`dropped`), and the layer let go first, so the focus is
 *   not given back to the field.
 * - No key of it reaches the yard, and Enter is its own (`done`).
 * - A card put away with the field still typed in tells the field nothing: the layer goes with the
 *   field's own scope.
 * - A phone's keyboard coming up leaves less of the screen: the field typed in stays in view.
 */
import { layer } from "@sequoia-leaf/kit/dialog.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

/** What a field does as it is typed in: entered (it takes the keyboard), typed, done (Enter), dropped (Escape), and left. */
export interface Typing {
  entered(): void;
  typed(): void;
  done(): void;
  dropped(): void;
  left(): void;
}

/** Makes `input` a typed field for as long as `own` lasts. */
export function typedField(own: Scope, input: HTMLInputElement, on: Typing): void {
  const typing: { over: () => void } = { over: () => undefined };
  own.hold(() => typing.over());
  own.on(input, "focus", () => {
    on.entered();
    typing.over();
    typing.over = layer(
      () => null,
      () => {
        on.dropped();
        typing.over();
        input.blur();
      },
    );
  });
  own.on(input, "input", () => on.typed());
  own.on(input, "keydown", (e) => {
    e.stopPropagation();
    if (e.key !== "Enter") return;
    on.done();
    e.preventDefault();
  });
  own.on(input, "blur", () => {
    typing.over();
    on.left();
  });
  const screen = typeof visualViewport === "undefined" ? null : visualViewport;
  if (screen)
    own.on(screen, "resize", () => {
      if (document.activeElement === input) input.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
}
