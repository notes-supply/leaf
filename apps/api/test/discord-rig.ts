// bun apps/api/test/discord-rig.ts <out dir> [kept dir]
// Plays Discord's part for `/pull`, without Discord: each interaction is handed to Leaf's own Interactions as the
// gateway hands it (`discord/presence.ts`), the real renderer makes the videos, and what Leaf sends Discord (each
// answer, and each edit with its file) is written to <out dir>. Three rolls by one linked member: a free pull, a
// pull with Leaf, and a 10-pull on the 80th pull since a top prize, so its first is one.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { leaf, playerId } from "@sequoia-leaf/core";
import { Effect, Layer, Redacted } from "effect";

import { Identities } from "../src/auth/session.ts";
import { Interactions } from "../src/discord/interactions.ts";
import { DiscordPulls } from "../src/discord/pulls.ts";
import { PullVideos } from "../src/discord/videos.ts";
import { stagePulls } from "./stage-pulls.ts";
import { fakeBackend, linkedAccountOf, testConfig, testLeaf } from "./support.ts";

const [out = "", kept = join(out, "kept")] = process.argv.slice(2);
if (out === "") {
  console.error("bun apps/api/test/discord-rig.ts <out dir> [kept dir]");
  process.exit(2);
}
mkdirSync(out, { recursive: true });

const ANNA = "200000000000000001";
const MEMBER = playerId("6f21c5aa-b75a-43c9-950c-e5058cb7123e");
const clock = { now: Date.now() };
let sent = 0;

const discord = async (url: string, init: RequestInit): Promise<Response | null> => {
  if (!url.startsWith("https://discord.com/api/v10/")) return null;
  const request = new Request(url, init);
  const path = new URL(url).pathname.slice("/api/v10".length);
  const n = ++sent;
  if ((request.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("files[0]");
    const payload = form.get("payload_json");
    writeFileSync(join(out, `${n}-${request.method}.json`), typeof payload === "string" ? payload : "");
    if (file instanceof File) writeFileSync(join(out, `${n}-${file.name}`), new Uint8Array(await file.arrayBuffer()));
    console.log(
      `${request.method} ${path.replace(/token-\d+/, "…")} with ${file instanceof File ? `${file.name}, ${file.size} bytes` : "no file"}`,
    );
  } else {
    const text = await request.text();
    writeFileSync(join(out, `${n}-${request.method}.json`), text);
    console.log(`${request.method} ${path.replace(/token-\d+/, "…")} ${text.slice(0, 120)}`);
  }
  return path.startsWith("/interactions/") ? new Response(null, { status: 204 }) : Response.json({ id: String(n) });
};

const fake = fakeBackend();
fake.backend.discordAccounts[ANNA] = () => Response.json(linkedAccountOf(MEMBER, "Anna"));
fake.backend.members = () => Response.json({ guild_rank: "CAPTAIN", website_admin: false });
const leafs = testLeaf(clock, async (url, init) => (await discord(url, init)) ?? fake.fetcher(url, init), {
  activity: {
    clientId: "1576258873759760577",
    clientSecret: Redacted.make("secret"),
    botToken: Redacted.make("the-bots-token"),
    origin: "https://1576258873759760577.discordsays.com",
  },
  gameLeafSpending: true,
  videos: { ...testConfig().videos, kept },
});
const interactions = Interactions.layer.pipe(
  Layer.provide(DiscordPulls.layer.pipe(Layer.provide([PullVideos.layer, Identities.layer]))),
);
const pull = (id: string, count: number) => ({
  id,
  application_id: "77777",
  token: `token-${id}`,
  type: 2,
  channel_id: "300",
  member: { user: { id: ANNA, username: "anna", global_name: "Anna" } },
  data: { name: "pull", options: [{ name: "count", value: count }] },
});

await leafs.post(
  { kind: "earn", playerId: MEMBER, amount: leaf(20_000), source: "raid", idempotencyKey: "rig" },
  clock.now,
);
const take = (label: string, asked: unknown) =>
  leafs.run(
    Effect.gen(function* () {
      const began = performance.now();
      yield* (yield* Interactions).take(asked);
      console.log(`${label}: answered in ${Math.round(performance.now() - began)} ms\n`);
    }).pipe(Effect.provide(interactions)),
  );
await take("a free pull", pull("1001", 1));
await take("a pull with Leaf", pull("1002", 1));
await leafs.run(stagePulls(MEMBER, [{ groveTop: 79 }], [], clock.now));
await take("10 pulls, the first a top prize", pull("1003", 10));
await leafs.dispose();
