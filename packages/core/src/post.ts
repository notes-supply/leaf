/** A book of fares per member per square. No reset. The missing passenger signs last in the capital. */
export const POST = {
  passenger: "Crab",
  numbers: [1, 2, 3, 4, 5, 6, 8, 9, 7],
  boxes: ["Sun", "Moon", "Star"],
  pay: 120,
  goodsPerMark: 10,
  marksPerOrder: 9,
} as const;
export const POST_RUNS = POST.numbers.length;
export const POST_PAY = POST.pay;

/** Each round sends riders on a different circuit. A stride coprime to the town count visits every
 * square before coming home, including towns added later. A run already on the road keeps its address. */
export function postTo(from: number, n: number, towns: number): number {
  if (towns < 2) return -1;
  let step = 1 + (Math.floor((n - 1) / 2) % (towns - 1));
  while (step > 1) {
    let a = towns;
    let b = step;
    while (b > 0) [a, b] = [b, a % b];
    if (a === 1) break;
    step--;
  }
  return (from + (n % 2 === 1 ? step : -step) + towns) % towns;
}

/** Each square sends the same cast in its own order. */
export const postPassenger = (from: number, n: number): number => POST.numbers[(from + n - 1) % POST_RUNS] ?? 1;

/** The seal on the envelope names the matching box in the square. */
export const postBox = (from: number, n: number): number => (from + n - 1) % POST.boxes.length;

/** Paid order goods stay on the street once the next order opens. A part load
 * carries over, even across a sale to the building. A full order earns its own marks too. */
export function postMarks(received: number, built: number, filled: number, orderGoods: number): number {
  return received + Math.floor((built + orderGoods) / POST.goodsPerMark) + filled * POST.marksPerOrder;
}
