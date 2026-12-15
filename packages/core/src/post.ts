/** A book of fares per member per square. A different passenger list cannot change this promise. */
export const POST = {
  runs: 9,
  boxes: ["Sun", "Moon", "Star"],
  pay: 120,
  firstMark: 10,
  morePerMark: 200,
} as const;
export const POST_RUNS = POST.runs;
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

/** The seal on the envelope names the matching box in the square. */
export const postBox = (from: number, n: number): number => (from + n - 1) % POST.boxes.length;

/** Each mark from goods costs one more cart than the last. Letters earn marks separately. */
export const postGoods = (marks: number): number =>
  POST.firstMark * marks + (POST.morePerMark * marks * (marks - 1)) / 2;

/** Invert the sum above once, independent of how many loads the street has seen. */
export function postMarks(received: number, goods: number): number {
  const b = POST.morePerMark / 2 - POST.firstMark;
  return received + Math.floor((b + Math.sqrt(b * b + 2 * POST.morePerMark * goods)) / POST.morePerMark);
}
