/**
 * Each test file of the Works runs on a fresh page: in a global object and module registry of its own
 * (`bun test --isolate`, as `bun run test`, `bun run pins` and `bun run changed` run them). So what one
 * file leaves cannot reach the next: the camera's step, ground and view; you, your trap and the rooms;
 * the hand, the keys and the presses; the floor's window; the zoom's ladder; the origin; the kit's held
 * keys and cards; a window, a document or a clock a file stubbed; fake timers. No test depends on what
 * ran before it, and a test that needs something sets it up itself.
 *
 * Loaded first by `bun test` here (`bunfig.toml`), and from the repository's root too (its own
 * `bunfig.toml`), where a run over the Works' test files by their paths would otherwise share one page: a
 * run that is not isolated (a plain `bun test` over several files) stops at its second file, where either
 * is the Works', and says how to run, rather than failing tests that are not the runner's (on 12-07, a run
 * from the root failed `bare.test.ts` after `input.test.ts`, the camera's picture left by the one bounding
 * the other's zoom). A run from the root of other workspaces' files alone goes on as it did. Bun 1.4 has no hook that resets the page before each file while keeping the rules'
 * macros (a runtime plugin that loads the test files breaks the macros they import from another
 * package), and a reset at a file's first test would undo the file's own set-up: its fresh global
 * object is the way.
 */
import { beforeEach } from "bun:test";

/** The test file this global object has run. */
const ran: { file: string | null } = { file: null };

/** Whether a test file is the Works': under its folder. */
const works = (file: string): boolean => file.includes("/apps/works/");

beforeEach(() => {
  ran.file ??= Bun.main;
  if (ran.file === Bun.main) return;
  // Two files of other workspaces sharing a global, from the repository's root: theirs to judge.
  if (!works(ran.file) && !works(Bun.main)) {
    ran.file = Bun.main;
    return;
  }
  console.error(
    "\nThe Works' tests run each file on a fresh page: `bun run test` in apps/works, or `bun test --isolate`.\n" +
      `This run shares one page between ${ran.file.split("/").at(-1)} and ${Bun.main.split("/").at(-1)}.\n`,
  );
  process.exit(1);
});
