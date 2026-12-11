// bun apps/api/scripts/discord-commands.ts [dry]
// Registers Leaf's commands (`COMMANDS` in `discord/pulls.ts`: `/leaf`, `/pull` and Critters') as Leaf's bot, for
// servers and as a user's own app, in servers and DMs. It reads `LEAF_ACTIVITY_CLIENT_ID` and `LEAF_ACTIVITY_BOT_TOKEN`.
// Each is created, or changed if it is there: no other command of the app is touched. They are sent one at a time, as
// Discord limits how fast an app registers: a command Discord answers 429 is sent again once its `retry_after` has
// passed, a few times, and the run fails naming any command still not registered. It ends by saying which commands
// Discord holds.
import { DISCORD_API } from "../src/config.ts";
import { COMMANDS } from "../src/discord/pulls.ts";

if (process.argv.includes("dry")) {
  console.log(JSON.stringify(COMMANDS, null, 2));
  process.exit(0);
}
const app = process.env["LEAF_ACTIVITY_CLIENT_ID"];
const token = process.env["LEAF_ACTIVITY_BOT_TOKEN"];
if (app === undefined || token === undefined) {
  console.error(
    "Set LEAF_ACTIVITY_CLIENT_ID and LEAF_ACTIVITY_BOT_TOKEN, then: bun apps/api/scripts/discord-commands.ts",
  );
  process.exit(2);
}

const COMMANDS_URL = `${DISCORD_API}/applications/${app}/commands`;
const HEADERS = { authorization: `Bot ${token}`, "content-type": "application/json" };
/** Times one command is sent before the run gives up on it. */
const MOST_TRIES = 5;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** How long a 429 says to wait, in ms: its body's `retry_after` (seconds), else its Retry-After header, and a little more. */
function waitOf(response: Response, body: unknown): number {
  const said =
    isRecord(body) && typeof body.retry_after === "number"
      ? body.retry_after
      : Number(response.headers.get("retry-after"));
  return Math.ceil((Number.isFinite(said) && said > 0 ? said : 5) * 1000) + 250;
}

/** Sends one command, again after each 429 while tries are left: whether Discord took it. */
async function register(command: (typeof COMMANDS)[number], tried = 1): Promise<boolean> {
  const response = await fetch(COMMANDS_URL, { method: "POST", headers: HEADERS, body: JSON.stringify(command) });
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) {
    console.log(`/${command.name} registered`);
    return true;
  }
  if (response.status === 429 && tried < MOST_TRIES) {
    const wait = waitOf(response, body);
    console.log(`/${command.name}: Discord asked to wait, sending it again in ${(wait / 1000).toFixed(1)} s`);
    await Bun.sleep(wait);
    return register(command, tried + 1);
  }
  console.error(`Discord answered ${response.status} for /${command.name}: ${JSON.stringify(body)}`);
  return false;
}

// One after another, never together.
const missing = await COMMANDS.reduce<Promise<string[]>>(
  async (before, command) => [...(await before), ...((await register(command)) ? [] : [command.name])],
  Promise.resolve([]),
);

const held = await fetch(COMMANDS_URL, { headers: HEADERS });
const list: unknown = await held.json().catch(() => null);
const names = Array.isArray(list)
  ? list.flatMap((c) => (isRecord(c) && typeof c.name === "string" ? [`/${c.name}`] : []))
  : [];
console.log(
  held.ok ? `Discord holds: ${names.join(", ")}` : `Discord answered ${held.status} for the list of commands`,
);
if (missing.length > 0) {
  console.error(`Not registered: ${missing.map((name) => `/${name}`).join(", ")}`);
  process.exit(1);
}
