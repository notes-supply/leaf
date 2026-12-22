export const FIRST_MARK = 10;
export const MORE_PER_MARK = 200;

export const goodsForMarks = (marks: number): number => FIRST_MARK * marks + (MORE_PER_MARK * marks * (marks - 1)) / 2;

export function marksForGoods(goods: number): number {
  const b = MORE_PER_MARK / 2 - FIRST_MARK;
  return Math.floor((b + Math.sqrt(b * b + 2 * MORE_PER_MARK * goods)) / MORE_PER_MARK);
}
