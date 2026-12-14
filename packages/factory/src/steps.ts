/** A pause exposes no part of the result. The page and the worker finish in
 * one go. Leaf can let other lanes run between steps of the same operation. */
export type Steps<A> = Generator<void, A>;

export function together<A>(steps: Steps<A>): A {
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}
