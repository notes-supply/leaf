/**
 * Tunnel mouth controls on a card (`mouthInWays` and `farOutWays`): every side sits in its world
 * direction around the mouth's picture, owner buttons invoke the right toggle or exit callback, and
 * visitors see read-only badges with no buttons.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { type Dir, LAND } from "@sequoia-leaf/factory";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { drawInto } from "@sequoia-leaf/kit/into.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { aPage } from "@sequoia-leaf/kit/standin.ts";

import { makeArt } from "../art/index.ts";
import { farOutWays, mouthInWays } from "./splitter.ts";

const away = { take: (): void => undefined };
let art: ReturnType<typeof makeArt>;
beforeAll(() => {
  const dropCanvas = standInCanvases(new FakeCard());
  art = makeArt(LAND);
  dropCanvas();
  away.take = aPage().done;
});
afterAll(() => away.take());

const textOf = (node: Element): string => [...node.childNodes].map((k) => k.textContent ?? "").join("");
const click = (node: Element | undefined): void => void node?.dispatchEvent(new Event("click"));

describe("tunnel mouth card controls", () => {
  test("mouthInWays renders all four sides around the entrance and toggles In/Shut on click; visitor mode has no buttons", () => {
    const calls: [Dir, boolean][] = [];
    const box = mouthInWays(art, 1, { arms: 0, dir: 0, tint: 0, open: [false, true, true, true] }, (dir, open) =>
      calls.push([dir, open]),
    );
    const buttons = [...box.querySelectorAll("button")];
    expect(buttons.map((b) => [b.getAttribute("aria-label"), textOf(b)])).toEqual([
      ["Ahead: Shut", "Shut"],
      ["Left: In", "In"],
      ["Right: In", "In"],
      ["Behind: In", "In"],
    ]);
    click(buttons[0]);
    click(buttons[1]);
    expect(calls).toEqual([
      [0, true],
      [3, false],
    ]);

    const visit = mouthInWays(art, 1, { arms: 0, dir: 0, tint: 0, open: [false, true, true, true] }, null);
    expect(visit.querySelectorAll("button").length).toBe(0);
    expect([...visit.querySelectorAll("span")].map((s) => [s.getAttribute("aria-label"), textOf(s)])).toEqual([
      ["Ahead: Shut", "Shut"],
      ["Left: In", "In"],
      ["Right: In", "In"],
      ["Behind: In", "In"],
    ]);
  });

  test("farOutWays separates In/Shut toggling from Out redirection on each non-output side; visitor mode has read-only badges", () => {
    const outs: Dir[] = [];
    const ins: [Dir, boolean][] = [];
    const box = farOutWays(
      art,
      1,
      { arms: 0, dir: 0, out: 0, tint: 0, shut: [false, true, false] },
      (dir) => outs.push(dir),
      (dir, open) => ins.push([dir, open]),
    );
    const buttons = [...box.querySelectorAll("button")];
    expect(buttons.map((b) => [b.getAttribute("aria-label"), textOf(b)])).toEqual([
      ["Ahead: Out", "Out"],
      ["Left: Shut", "Shut"],
      ["Send left", "Out"],
      ["Right: In", "In"],
      ["Send right", "Out"],
    ]);
    // Clicking Left: Shut reopens left without redirecting Out; clicking Send left redirects Out to north (3).
    click(buttons[1]);
    click(buttons[3]);
    click(buttons[2]);
    expect(ins).toEqual([
      [3, true],
      [1, false],
    ]);
    expect(outs).toEqual([3]);

    const visit = farOutWays(art, 1, { arms: 0, dir: 0, out: 0, tint: 0, shut: [false, true, false] }, null, null);
    expect(visit.querySelectorAll("button").length).toBe(0);
    expect([...visit.querySelectorAll("span")].map((s) => [s.getAttribute("aria-label"), textOf(s)])).toEqual([
      ["Ahead: Out", "Out"],
      ["Left: Shut", "Shut"],
      ["Right: In", "In"],
    ]);
  });

  test("redirecting a far mouth keeps keyboard focus on that side's Out control across card refresh", () => {
    const outs: Dir[] = [];
    const ins: [Dir, boolean][] = [];
    const host = el("div");
    document.body.append(host);
    const draw = (out: Dir, shut: readonly [boolean, boolean, boolean]): HTMLElement =>
      el(
        "div",
        "",
        {},
        farOutWays(
          art,
          1,
          { arms: 0, dir: 0, out, tint: 0, shut },
          (dir) => outs.push(dir),
          (dir, open) => ins.push([dir, open]),
        ),
      );
    // Start with an east-facing far mouth turned left (north = 3).
    drawInto(host, draw(3, [false, false, false]));
    const sendAhead = [...host.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Send ahead");
    sendAhead?.focus();
    click(sendAhead);
    expect(outs).toEqual([0]);
    // Refresh card with exit now pointing ahead (east = 0): focus must stay on Ahead: Out, not jump to Left: In.
    drawInto(host, draw(0, [false, false, false]));
    const afterRedirect = document.activeElement;
    expect(afterRedirect?.getAttribute("aria-label")).toBe("Ahead: Out");
    click(afterRedirect ?? undefined);
    expect(ins).toEqual([]);
    expect(outs).toEqual([0, 0]);
    // Toggling Left: In -> Left: Shut keeps focus on Left: Shut across refresh.
    const leftIn = [...host.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Left: In");
    leftIn?.focus();
    click(leftIn);
    expect(ins).toEqual([[3, false]]);
    drawInto(host, draw(0, [false, true, false]));
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Left: Shut");
  });
});
