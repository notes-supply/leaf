export const FIRST_MARK = 10;
export const MORE_PER_MARK = 200;

export const goodsForMarks = (marks: number): number => FIRST_MARK * marks + (MORE_PER_MARK * marks * (marks - 1)) / 2;

export function marksForGoods(goods: number): number {
  const b = MORE_PER_MARK / 2 - FIRST_MARK;
  return Math.floor((b + Math.sqrt(b * b + 2 * MORE_PER_MARK * goods)) / MORE_PER_MARK);
}

type Goods = Readonly<Record<string, number>>;
const goods = (xs: Goods = {}) => Object.values(xs).reduce((a, b) => a + b, 0);

interface Deliveries {
  readonly built?: { readonly all: Goods };
  readonly streetCredit?: number;
  readonly orderGoods?: number;
  readonly order: { readonly given: Goods } | null;
}

const ordered = (board?: Deliveries) => board?.orderGoods ?? goods(board?.order?.given);

const delivered = (board?: Deliveries) => goods(board?.built?.all) + ordered(board) + (board?.streetCredit ?? 0);

export function marksAt(board?: Deliveries): number {
  return marksForGoods(delivered(board));
}

export function nextMark(board?: Deliveries): number {
  const total = delivered(board);
  return goodsForMarks(marksForGoods(total) + 1) - total;
}
