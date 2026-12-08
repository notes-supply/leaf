const down = new Map<string, number>();
let presses = 0;
const said = new WeakMap<object, boolean>();

if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => void heldAgain(e), true);
  window.addEventListener("keyup", (e) => {
    down.delete(e.code);
  });
  window.addEventListener("blur", () => {
    down.clear();
  });
}

export function heldAgain(e: Pick<KeyboardEvent, "repeat" | "code">): boolean {
  const known = said.get(e);
  if (known !== undefined) return known;
  const again = e.repeat || down.has(e.code);
  if (!again) down.set(e.code, ++presses);
  said.set(e, again);
  return again;
}

const PRESSES: ReadonlySet<string> = new Set(["Enter", "NumpadEnter", "Space"]);

export const pressesButtons = (code: string): boolean => PRESSES.has(code);

export const CONTROLS = "button, [role='button'], a[href], summary, select";

export const onControl = (e: Pick<Event, "target">): boolean =>
  e.target instanceof HTMLElement && e.target.matches(CONTROLS);

export const forControl = (e: Pick<KeyboardEvent, "code" | "target">): boolean =>
  pressesButtons(e.code) && onControl(e);

export const pressKeysHeld = (): ReadonlyMap<string, number> =>
  new Map([...down].filter(([code]) => PRESSES.has(code)));

export const stillHeld = (then: ReadonlyMap<string, number>): boolean =>
  [...then].some(([code, press]) => down.get(code) === press);

export const typing = (e: Pick<KeyboardEvent, "target">): boolean =>
  typeof HTMLElement !== "undefined" &&
  e.target instanceof HTMLElement &&
  (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement || e.target.isContentEditable);

export const noKeysHeld = (): void => {
  down.clear();
};
