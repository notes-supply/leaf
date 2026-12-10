// bun apps/api/scripts/discord-commands.ts [dry]
// Registers Leaf's commands (`/leaf`, `/pull`: `discord/pulls.ts`) as Leaf's bot, for servers and as a user's own app,
// in servers and DMs. It reads `LEAF_ACTIVITY_CLIENT_ID` and `LEAF_ACTIVITY_BOT_TOKEN`. Each is created, or changed
// if it is there: no other command of the app is touched.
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
await Promise.all(
  COMMANDS.map(async (command) => {
    const response = await fetch(`${DISCORD_API}/applications/${app}/commands`, {
      method: "POST",
      headers: { authorization: `Bot ${token}`, "content-type": "application/json" },
      body: JSON.stringify(command),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok)
      throw new Error(`Discord answered ${response.status} for /${command.name}: ${JSON.stringify(body)}`);
    console.log(`/${command.name} registered`);
  }),
);
