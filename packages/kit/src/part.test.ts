import { expect, test } from "bun:test";

import type { Notice } from "./live.ts";
import { partLoader } from "./part.ts";

test("a missing piece keeps play open and never reloads over an unanswered edit", async () => {
  const notices: Notice[] = [];
  let reloads = 0;
  let saving = true;
  const load = partLoader(
    (n) => notices.push(n),
    () => reloads++,
  );
  const late = () => load(Promise.reject(new TypeError("import failed")), "Headquarters", () => saving);
  const press = (word: string) => {
    const button = notices.at(-1)?.buttons.find((b) => b.word === word);
    if (!button) throw Error("No " + word);
    button.go(() => notices.pop());
  };
  expect(await load(Promise.resolve(42), "the map")).toBe(42);
  expect(notices).toHaveLength(0);
  expect(await Promise.all([late(), late()])).toEqual([null, null]);
  expect(notices).toHaveLength(1);
  press("Stay here");
  expect(notices).toHaveLength(0);
  await late();
  press("Reload");
  expect(reloads).toBe(0);
  expect(notices).toHaveLength(1);
  saving = false;
  press("Reload");
  expect(reloads).toBe(1);
  expect(notices).toHaveLength(0);
});
