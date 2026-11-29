/**
 * Puts Leaf's message in the guild's Discord, for whoever can run commands beside the server (it
 * reads `LEAF_ACTIVITY_CLIENT_ID` and `LEAF_ACTIVITY_BOT_TOKEN` as Leaf does):
 *
 *     bun apps/api/scripts/leaf-role-message.ts channel=<id> text=<file> [image=<png>]... [edit=<message id>] [dry]
 *
 * It makes Leaf's `/leaf` command (or brings it up to date), then posts the message as Leaf's bot:
 * the text, the pictures, and three buttons, Play Leaf, Get the role and Remove the role, which Leaf
 * answers on its gateway session (`src/discord/interactions.ts`). With `edit` it changes that message
 * instead, keeping its pictures unless new ones are given. It pings nobody. Prints the message's id.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";

import { DISCORD_API } from "../src/config.ts";
import { COMMAND, PLAY_BUTTON } from "../src/discord/interactions.ts";
import { BUTTONS } from "../src/discord/roles.ts";

const args = process.argv.slice(2);
const option = (name: string): string | undefined => args.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1);
const images = args.filter((a) => a.startsWith("image=")).map((a) => a.slice("image=".length));
const usage =
  "bun apps/api/scripts/leaf-role-message.ts channel=<id> text=<file> [image=<png>]... [edit=<message id>] [dry]";

const app = process.env["LEAF_ACTIVITY_CLIENT_ID"];
const token = process.env["LEAF_ACTIVITY_BOT_TOKEN"];
const channel = option("channel");
const textFile = option("text");
const edit = option("edit");
if (app === undefined || token === undefined || channel === undefined || textFile === undefined) {
  console.error(usage);
  process.exit(2);
}
const content = readFileSync(textFile, "utf8").trim();
if (content.length > 2000) throw new Error(`The text is ${content.length} characters; Discord takes 2,000`);

const auth = { authorization: `Bot ${token}` };

/** The command that opens Leaf where it is asked, in a server or a DM. */
const command = {
  name: COMMAND,
  type: 1,
  description: "Play Leaf here",
  integration_types: [0, 1],
  contexts: [0, 1, 2],
};

const message = {
  content,
  allowed_mentions: { parse: [] },
  components: [
    {
      type: 1,
      components: [
        { type: 2, style: 1, label: "Play Leaf", custom_id: PLAY_BUTTON },
        { type: 2, style: 3, label: "Get the role", custom_id: BUTTONS.on },
        { type: 2, style: 2, label: "Remove the role", custom_id: BUTTONS.off },
      ],
    },
  ],
  ...(images.length === 0 ? {} : { attachments: images.map((path, id) => ({ id, filename: basename(path) })) }),
};

if (args.includes("dry")) {
  console.log(JSON.stringify({ command, message, images }, null, 2));
  process.exit(0);
}

/** Discord's answer, or a thrown error that says what it refused. */
async function said(response: Response): Promise<unknown> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Discord answered ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

// Made again by name, a command is brought up to date; Leaf's other commands stay as they are.
await said(
  await fetch(`${DISCORD_API}/applications/${app}/commands`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify(command),
  }),
);

const form = new FormData();
form.append("payload_json", JSON.stringify(message));
images.forEach((path, n) => {
  form.append(`files[${n}]`, new Blob([readFileSync(path)], { type: "image/png" }), basename(path));
});
const posted = await said(
  await fetch(`${DISCORD_API}/channels/${channel}/messages${edit === undefined ? "" : `/${edit}`}`, {
    method: edit === undefined ? "POST" : "PATCH",
    headers: auth,
    body: form,
  }),
);
const id = typeof posted === "object" && posted !== null && "id" in posted ? posted.id : null;
console.log(JSON.stringify({ message: id }));
