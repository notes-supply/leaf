/** A worker for the tests of Leaf's workers (`workers.test.ts`): it runs, and never says a word, as one Bun leaves silent does. */
if (!Bun.isMainThread) setInterval(() => undefined, 1000);
