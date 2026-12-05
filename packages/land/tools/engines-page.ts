/**
 * The page `tools/engines.ts` opens in a headless browser: it asks which seed to work out (`/seed`),
 * works out the land's numbers (`test/engines.ts`) and posts them, or why it could not, to `/result`.
 */
import { engineNumbers } from "../test/engines.ts";

const said = await fetch("/seed")
  .then(async (answer) => engineNumbers(Number(await answer.text())))
  .then(
    (numbers) => JSON.stringify(numbers),
    (error: unknown) => JSON.stringify({ error: String(error) }),
  );
await fetch("/result", { method: "POST", body: said });
