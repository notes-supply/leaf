import { describe, expect, test } from "bun:test";

import { beside, type Box, clear, EDGE, GAP, overlaps, type Room, roomiest, sheet } from "./place.ts";

const ROOMS: readonly Room[] = [
  { w: 1280, h: 760 },
  { w: 390, h: 844, floor: 96, ceiling: 120 },
];

const cardW = (room: Room): number => Math.min(440, room.w - 8);

const sizes = (room: Room): { w: number; h: number }[] => [
  { w: 150, h: 56 },
  { w: cardW(room), h: 320 },
  { w: cardW(room), h: 1200 },
];

function things(room: Room): Box[] {
  const out: Box[] = [];
  for (const [w, h] of [
    [8, 8],
    [40, 40],
    [120, 30],
    [200, 200],
  ] as const)
    for (let x = -w / 2; x <= room.w - w / 2; x += room.w / 9)
      for (let y = -h / 2; y <= room.h - h / 2; y += room.h / 11) out.push({ x, y, w, h });
  return out;
}

describe("a box beside a thing", () => {
  test("never overlaps the thing and never leaves the window, at either size, beside or to a side", () => {
    let checked = 0;
    for (const room of ROOMS)
      for (const size of sizes(room))
        for (const thing of things(room))
          for (const side of [false, true]) {
            const p = beside(size, thing, room, { side });
            const shown = { w: size.w, h: Math.min(size.h, p.most) };
            if (!clear(p, shown, thing, room))
              throw new Error(`${JSON.stringify({ room, size, thing, side, p })} overlaps or leaves the window`);
            expect(p.most).toBeGreaterThan(40);
            checked++;
          }
    expect(checked).toBeGreaterThan(2000);
  });

  test("goes above where it fits, else below, and a side first when asked", () => {
    const room = { w: 1280, h: 760 };
    expect(beside({ w: 200, h: 100 }, { x: 600, y: 400, w: 40, h: 40 }, room).side).toBe("above");
    expect(beside({ w: 200, h: 100 }, { x: 600, y: 40, w: 40, h: 40 }, room).side).toBe("below");
    expect(beside({ w: 200, h: 100 }, { x: 600, y: 400, w: 40, h: 40 }, room, { side: true }).side).toBe("right");
    expect(beside({ w: 200, h: 100 }, { x: 1200, y: 400, w: 40, h: 40 }, room, { side: true }).side).toBe("left");
  });

  test("stays on the side it was on while it fits there, and leaves it when it does not", () => {
    const room = { w: 1280, h: 760 };
    const thing = { x: 600, y: 400, w: 40, h: 40 };
    expect(beside({ w: 200, h: 100 }, thing, room, { was: "below" }).side).toBe("below");
    expect(beside({ w: 200, h: 330 }, thing, room, { was: "below" }).side).toBe("above");
  });

  test("where it fits whole nowhere, takes the largest room and is no taller than it", () => {
    const room = { w: 390, h: 844 };
    const p = beside({ w: 382, h: 2000 }, { x: 100, y: 300, w: 40, h: 40 }, room);
    expect(p.side).toBe("below");
    expect(p.most).toBe(844 - EDGE - (340 + GAP));
  });

  test("a thing covering the window leaves no room: the box stays inside the window", () => {
    const room = { w: 390, h: 844 };
    const p = beside({ w: 300, h: 200 }, { x: -10, y: -10, w: 500, h: 900 }, room);
    expect(p.x).toBeGreaterThanOrEqual(EDGE);
    expect(p.y).toBeGreaterThanOrEqual(EDGE);
    expect(p.x + 300).toBeLessThanOrEqual(390 - EDGE);
    expect(p.y + Math.min(200, p.most)).toBeLessThanOrEqual(844 - EDGE);
  });
});

test("a full-width card leaves the top controls clear or covers them completely", () => {
  const room = { w: 412, h: 915 };
  const plot = { x: 180, y: 537, w: 32, h: 32 };
  const purse = { x: 10, y: 10, w: 215, h: 48 };
  const history = { x: 306, y: 10, w: 96, h: 96 };
  for (const h of [300, 410, 430, 485, 510, 650]) {
    const size = { w: room.w - EDGE * 2, h };
    const p = roomiest(size, plot, room, [purse, history]);
    const card = { ...p, w: size.w, h: Math.min(h, p.most) };
    expect(overlaps(card, plot)).toBe(false);
    for (const control of [purse, history]) {
      expect(!overlaps(card, control) || (p.y <= control.y && p.y + card.h >= control.y + control.h)).toBe(true);
    }
    if (h === 300) expect(overlaps(card, history)).toBe(false);
  }
});

describe("a piece with two ends", () => {
  test("a tunnel's card clears both mouths where an ordinary card would hide the exit", () => {
    const room = { w: 1440, h: 900 };
    const size = { w: 440, h: 558 };
    const exit = { x: 680, y: 450, w: 80, h: 80 };
    const entrance = { ...exit, y: 610, keep: { partner: exit } };
    expect(overlaps({ ...beside(size, entrance, room), ...size }, exit)).toBe(true);
    const hud = [
      { x: 8, y: 8, w: 230, h: 62 },
      { x: 246, y: 8, w: 215, h: 62 },
      { x: 8, y: 86, w: 262, h: 76 },
      { x: 790, y: 8, w: 642, h: 42 },
      { x: 86, y: 810, w: 1268, h: 82 },
    ];
    const card = { ...roomiest(size, entrance, room, hud), ...size };
    expect([entrance, exit, ...hud].some((b) => overlaps(card, b))).toBe(false);
  });

  test("uses the space between the ends, then favours the far one if neither side fits both", () => {
    const size = { w: 392, h: 330 };
    const far = { x: 100, y: 80, w: 32, h: 32 };
    const near = { ...far, y: 510, keep: { partner: far } };
    // The toolbar reaches into the only gap. Sacrifice the toolbar before either end.
    const bar = { x: 0, y: 430, w: 400, h: 56 };
    const between = { ...roomiest(size, near, { w: 400, h: 600 }, [bar]), ...size };
    expect([overlaps(between, near), overlaps(between, far)]).toEqual([false, false]);
    const close = { ...near, y: 270 };
    const card = { ...roomiest(size, close, { w: 400, h: 480 }, []), ...size };
    expect([overlaps(card, close), overlaps(card, far)]).toEqual([true, false]);
  });

  test("a tall touch sheet lets its middle scroll before covering either mouth", () => {
    const room = { w: 412, h: 915, ceiling: 198, floor: 118 };
    const a = { x: 190, y: 214, w: 32, h: 32 };
    const b = { ...a, y: 278 };
    for (const [near, far] of [
      [a, b],
      [b, a],
    ] as const) {
      const s = sheet(558, { ...near, keep: { partner: far } }, room);
      const y = s.edge === "top" ? room.ceiling : room.h - room.floor - s.most;
      const card = { x: 0, y, w: room.w, h: s.most };
      expect([overlaps(card, near), overlaps(card, far)]).toEqual([false, false]);
      expect(s.most).toBeGreaterThanOrEqual(room.h / 3);
    }
  });

  test("the sheet changes edges to leave both ends clear, or the far end if it must", () => {
    const room = { w: 412, h: 915, ceiling: 170, floor: 120 };
    const far = { x: 190, y: 620, w: 32, h: 32 };
    const near = { ...far, y: 470, keep: { partner: far } };
    expect(sheet(240, near, room).edge).toBe("top");
    expect(sheet(240, { ...near, y: 260 }, room).edge).toBe("top");
  });
});

describe("a sheet under a finger", () => {
  test("goes along the bottom, or the top where the bottom would cover the thing, and covers it from neither", () => {
    for (const room of ROOMS) {
      const floor = room.floor ?? 0;
      const ceiling = room.ceiling ?? 0;
      for (const h of [120, 400, 900])
        for (const thing of things(room)) {
          const s = sheet(h, thing, room);
          const tall = Math.min(h, s.most);
          const top = s.edge === "top" ? ceiling : room.h - floor - tall;
          const t0 = Math.max(0, thing.y);
          const t1 = Math.min(room.h, thing.y + thing.h);
          const apart = top + tall <= t0 || top >= t1;
          if (!apart && t1 > t0) throw new Error(`${JSON.stringify({ room, h, thing, s })} covers the thing`);
          expect(top).toBeGreaterThanOrEqual(s.edge === "top" ? ceiling : 0);
          expect(top + tall).toBeLessThanOrEqual(room.h - (s.edge === "bottom" ? floor : 0));
        }
    }
  });

  test("is at the bottom for a thing at the top, at the top for a thing at the bottom, and at the bottom for no thing", () => {
    const room = { w: 390, h: 844, floor: 96 };
    expect(sheet(300, { x: 100, y: 80, w: 40, h: 40 }, room).edge).toBe("bottom");
    expect(sheet(300, { x: 100, y: 640, w: 40, h: 40 }, room).edge).toBe("top");
    expect(sheet(300, null, room).edge).toBe("bottom");
  });
});

describe("a card asking for the most room, clear of what stands over the canvas (a place on a map)", () => {
  test("a linked card scrolls between the order and tools so pressing Back again cannot take a project", () => {
    const screen = { w: 1920, h: 1080 };
    const size = { w: 660, h: 781 };
    const order = { x: 12, y: 126, w: 396, h: 132 };
    const tools = { x: 12, y: 858, w: 1896, h: 210 };
    const copper = { x: 1148, y: 334, w: 132, h: 45 };
    const machine = { x: 912, y: 432, w: 96, h: 96, keep: { partner: copper, preferBeside: true } };
    const p = roomiest(size, machine, screen, [order, tools]);
    const card = { ...p, w: size.w, h: Math.min(p.most, size.h) };
    expect([order, tools, copper, machine].some((b) => overlaps(card, b))).toBe(false);
    expect(card.h).toBeGreaterThanOrEqual(tools.y - order.y - order.h - GAP * 2);
  });

  test("a linked card can overlap an Arm's sweep but leaves the press, base and top controls clear", () => {
    const room = { w: 1920, h: 1080 };
    const size = { w: 660, h: 1072 };
    const gear = { x: 1787, y: 622, w: 72, h: 30 };
    const arm = { x: 916, y: 515, w: 64, h: 64 };
    const top = { x: 879, y: 12, w: 1029, h: 60 };
    const tools = { x: 86, y: 924, w: 1749, h: 144 };
    const sweep = { x: 660, y: 259, w: 576, h: 576, keep: { partner: gear, preferBeside: true } };
    const p = roomiest(size, sweep, room, [arm, top, tools]);
    const card = { ...p, w: size.w, h: Math.min(p.most, size.h) };
    expect([arm, top, tools, gear].some((b) => overlaps(card, b))).toBe(false);
    expect(card.h).toBeGreaterThanOrEqual(tools.y - top.y - top.h - GAP * 2);
  });

  test("a tall card borrows the quiet message strip before it covers the tools", () => {
    const screen = { w: 1920, h: 1080 };
    const piece = { x: 624, y: 552, w: 96, h: 96, keep: { preferBeside: true } };
    const tools = { x: 85, y: 924, w: 1750, h: 144 };
    const message = { x: 85, y: 843, w: 1750, h: 96, reserve: true };
    const top = { x: 12, y: 12, w: 1896, h: 60 };
    for (const h of [490, 781]) {
      const size = { w: 660, h };
      const card = { ...roomiest(size, piece, screen, [top, message, tools]), ...size };
      expect([piece, top, tools].some((b) => overlaps(card, b))).toBe(false);
      expect(overlaps(card, message)).toBe(h === 781);
    }
  });

  const room: Room = { w: 1000, h: 600 };
  const size = { w: 200, h: 150 };

  test("goes to the side with the most room, never over the thing", () => {
    const top: Box = { x: 450, y: 50, w: 60, h: 40 };
    const left: Box = { x: 60, y: 280, w: 60, h: 40 };
    const [p, q] = [roomiest(size, top, room, []), roomiest(size, left, room, [])];
    expect([p.side, q.side]).toEqual(["below", "right"]);
    expect([clear(p, size, top, room), clear(q, size, left, room)]).toEqual([true, true]);
  });

  test("slides along that side clear of what stands over the canvas, and stays clear of the thing", () => {
    const thing: Box = { x: 400, y: 100, w: 60, h: 40 };
    const bar: Box = { x: 300, y: 140, w: 300, h: 200 };
    const p = roomiest(size, thing, room, [bar]);
    const box = { x: p.x, y: p.y, w: size.w, h: size.h };
    const meets = box.x < bar.x + bar.w && bar.x < box.x + box.w && box.y < bar.y + bar.h && bar.y < box.y + box.h;
    expect([meets, clear(p, size, thing, room)]).toEqual([false, true]);
  });

  test("under a finger, a sheet along the bottom whatever it covers: the game moves what is under it", () => {
    const low: Box = { x: 100, y: 500, w: 40, h: 40, keep: { foot: true } };
    expect(sheet(200, low, room).edge).toBe("bottom");
    expect(sheet(200, { ...low, keep: {} }, room).edge).toBe("top");
  });
});
