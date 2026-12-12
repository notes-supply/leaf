import { expect, test } from "bun:test";

import { asNumber, compare, minus, over, pair, plus, ratio, same, shown, sum, times, typed } from "./ratio.ts";

const of = (text: string): string => {
  const s = sum(text);
  return s.ok ? `${s.value.n}/${s.value.d}` : s.why;
};

test("a fraction is kept in lowest terms with its sign on top", () => {
  expect(ratio(50, 100)).toEqual({ n: 1n, d: 2n });
  expect(ratio(3, -6)).toEqual({ n: -1n, d: 2n });
  expect(ratio(0, 7)).toEqual({ n: 0n, d: 1n });
  expect(() => ratio(1, 0)).toThrow();
});

test("arithmetic is exact: a third three times over is 1", () => {
  const third = ratio(1, 3);
  expect(same(plus(plus(third, third), third), ratio(1))).toBe(true);
  expect(times(ratio(100, 3), ratio(3, 10))).toEqual(ratio(10));
  expect(minus(ratio(1, 2), ratio(1, 3))).toEqual(ratio(1, 6));
  expect(over(ratio(1, 2), ratio(1, 4))).toEqual(ratio(2));
  expect(over(ratio(1), ratio(0))).toBeNull();
  expect(compare(ratio(1, 3), ratio(33, 100))).toBeGreaterThan(0);
  expect(asNumber(ratio(75, 2))).toBe(37.5);
});

test("a sum is worked out as a fraction, signs in their order and brackets first", () => {
  expect(of("45/2")).toBe("45/2");
  expect(of("120/140*100")).toBe("600/7");
  expect(of("(30+15)/2")).toBe("45/2");
  expect(of("2+3*4")).toBe("14/1");
  expect(of("10-4-3")).toBe("3/1");
  expect(of("100/3")).toBe("100/3");
  expect(of(" 1 / ( 2 + 1 ) ")).toBe("1/3");
  expect(of("-(2-5)")).toBe("3/1");
});

test("a decimal typed is the fraction it writes, with a point or a comma", () => {
  expect(of("37.5")).toBe("75/2");
  expect(of("37,5")).toBe("75/2");
  expect(of(".25")).toBe("1/4");
  expect(of("5.")).toBe("5/1");
  expect(of("0.1+0.2")).toBe("3/10");
});

test("what is not a sum is bad, and what more typing may finish is unfinished", () => {
  for (const text of ["abc", "1e3", "2)", "1..2", "3 4", "1,2,3", "5%", "2**3", "()", "1 000 000 000 000 x"])
    expect(of(text)).toBe("bad");
  for (const text of ["", "  ", "45/", "(30+15", "1+", "-", "45/0", "1/(2-2)"]) expect(of(text)).toBe("unfinished");
  expect(of("1".repeat(41))).toBe("bad");
});

test("a fraction is shown with its own digits, cut and marked where they go on", () => {
  expect(shown(ratio(75, 2))).toBe("37.5");
  expect(shown(ratio(100, 3))).toBe("33.3333…");
  expect(shown(ratio(200, 3))).toBe("66.6666…");
  expect(shown(ratio(250))).toBe("250");
  expect(shown(ratio(1, 8))).toBe("0.125");
  expect(shown(ratio(1, 32))).toBe("0.0312…");
  expect(shown(ratio(40000, 3))).toBe("13333.33…");
  expect(shown(ratio(-1, 3))).toBe("-0.3333…");
});

test("a fraction is typed back exactly: its digits where they end, else one number over another", () => {
  expect(typed(ratio(75, 2))).toBe("37.5");
  expect(typed(ratio(100, 3))).toBe("100/3");
  expect(of(typed(ratio(600, 7)))).toBe("600/7");
  expect(of(typed(ratio(1, 32)))).toBe("1/32");
});

test("a fraction is a command's two whole numbers only while both are exact", () => {
  expect(pair(ratio(100, 3))).toEqual([100, 3]);
  expect(pair(ratio(2n ** 60n, 3))).toBeNull();
  expect(pair(ratio(1, 2n ** 60n + 1n))).toBeNull();
});
