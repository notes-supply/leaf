/**
 * Tunnel mouth controls on a card (`mouthInWays` and `farOutWays`): every side sits in its world
 * direction around the mouth's picture, owner buttons invoke the right toggle or exit callback, and
 * visitors see read-only badges with no buttons.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { at, type Dir, LAND, sideName, turn } from "@sequoia-leaf/factory";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { drawInto } from "@sequoia-leaf/kit/into.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { aPage } from "@sequoia-leaf/kit/standin.ts";

import { sharesYard, SPLITTER } from "../../test/shares-yard.ts";
import { makeArt } from "../art/index.ts";
import { sharesView } from "../shares/shares.ts";
import { farOutWays, mouthInWays, splitterWays } from "./splitter.ts";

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

test("turning a splitter keeps the shares and every spoken outlet on the same side of the picture", () => {
  const y = sharesYard();
  const names = new Map([
    ["2 / 3", "East"],
    ["3 / 2", "South"],
    ["2 / 1", "West"],
    ["1 / 2", "North"],
  ]);
  for (const dir of [1, 2, 3, 0] as const) {
    expect(turn(y, ...SPLITTER, dir)).toBe(true);
    const shares = sharesView(y, at(y, ...SPLITTER), null);
    const card = splitterWays(
      art,
      1,
      {
        arms: 0,
        dir,
        tint: 0,
        shut: [],
        ins: [],
        tile: at(y, ...SPLITTER),
        fed: false,
        led: [true, true, true],
        beside: [],
        first: -1,
        shares: null,
      },
      () => {},
    );
    const controls = [...card.querySelectorAll("button")];
    const sides = controls.map((b) => names.get(b.parentElement?.style.gridArea ?? "") ?? "missing side");
    expect(shares?.sides.map(sideName)).toEqual(sides);
    expect(controls.map((b) => b.getAttribute("aria-label"))).toEqual(sides.map((side) => `${side}: Open`));
  }
});

describe("tunnel mouth card controls", () => {
  test("mouthInWays renders all four sides around the entrance and toggles In/Shut on click; visitor mode has no buttons", () => {
    const calls: [Dir, boolean][] = [];
    const box = mouthInWays(
      art,
      1,
      { tile: 1, arms: 0, dir: 0, tint: 0, open: [false, true, true, true] },
      (dir, open) => calls.push([dir, open]),
    );
    const buttons = [...box.querySelectorAll("button")];
    expect(buttons.map((b) => [b.getAttribute("aria-label"), textOf(b)])).toEqual([
      ["East: Shut", "Shut"],
      ["North: In", "In"],
      ["South: In", "In"],
      ["West: In", "In"],
    ]);
    click(buttons[0]);
    click(buttons[1]);
    expect(calls).toEqual([
      [0, true],
      [3, false],
    ]);

    const visit = mouthInWays(art, 1, { tile: 1, arms: 0, dir: 0, tint: 0, open: [false, true, true, true] }, null);
    expect(visit.querySelectorAll("button").length).toBe(0);
    expect([...visit.querySelectorAll("span")].map((s) => [s.getAttribute("aria-label"), textOf(s)])).toEqual([
      ["East: Shut", "Shut"],
      ["North: In", "In"],
      ["South: In", "In"],
      ["West: In", "In"],
    ]);
  });

  test("farOutWays separates In/Shut toggling from Out redirection on each non-output side; visitor mode has read-only badges", () => {
    const outs: Dir[] = [];
    const ins: [Dir, boolean][] = [];
    const box = farOutWays(
      art,
      1,
      { tile: 1, arms: 0, dir: 0, out: 0, tint: 0, shut: [false, true, false] },
      (dir) => outs.push(dir),
      (dir, open) => ins.push([dir, open]),
    );
    const buttons = [...box.querySelectorAll("button")];
    expect(buttons.map((b) => [b.getAttribute("aria-label"), textOf(b)])).toEqual([
      ["East: Out", "Out"],
      ["North: Shut", "Shut"],
      ["Send north", "Out"],
      ["South: In", "In"],
      ["Send south", "Out"],
    ]);
    // Clicking North: Shut reopens left without redirecting Out; clicking Send north redirects Out to north (3).
    click(buttons[1]);
    click(buttons[3]);
    click(buttons[2]);
    expect(ins).toEqual([
      [3, true],
      [1, false],
    ]);
    expect(outs).toEqual([3]);

    const visit = farOutWays(
      art,
      1,
      { tile: 1, arms: 0, dir: 0, out: 0, tint: 0, shut: [false, true, false] },
      null,
      null,
    );
    expect(visit.querySelectorAll("button").length).toBe(0);
    expect([...visit.querySelectorAll("span")].map((s) => [s.getAttribute("aria-label"), textOf(s)])).toEqual([
      ["East: Out", "Out"],
      ["North: Shut", "Shut"],
      ["South: In", "In"],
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
          { tile: 1, arms: 0, dir: 0, out, tint: 0, shut },
          (dir) => outs.push(dir),
          (dir, open) => ins.push([dir, open]),
        ),
      );
    // Start with an east-facing far mouth turned left (north = 3).
    drawInto(host, draw(3, [false, false, false]));
    const sendAhead = [...host.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Send east");
    sendAhead?.focus();
    click(sendAhead);
    expect(outs).toEqual([0]);
    // Refresh card with exit now pointing ahead (east = 0): focus must stay on East: Out, not jump to North: In.
    drawInto(host, draw(0, [false, false, false]));
    const afterRedirect = document.activeElement;
    expect(afterRedirect?.getAttribute("aria-label")).toBe("East: Out");
    click(afterRedirect ?? undefined);
    expect(ins).toEqual([]);
    expect(outs).toEqual([0, 0]);
    // Toggling North: In -> North: Shut keeps focus on North: Shut across refresh.
    const leftIn = [...host.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "North: In");
    leftIn?.focus();
    click(leftIn);
    expect(ins).toEqual([[3, false]]);
    drawInto(host, draw(0, [false, true, false]));
    expect(document.activeElement?.getAttribute("aria-label")).toBe("North: Shut");
  });
});
