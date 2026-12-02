import { afterEach, describe, expect, test } from "bun:test";

import { accountRows, type CallLink, LINK_WHY, linkNotice, setLeafRole, signOut } from "./account.ts";
import { type Member, type Notice, readMember, restart, start } from "./live.ts";
import { GUEST, HELLO, type Reply, type Standin, standin, TESTER } from "./standin.ts";

let world: Standin | null = null;
afterEach(() => {
  world?.done();
  world = null;
  restart();
});

/** The addresses opened outside Discord, by a call's link (`inCall`). */
let opened: string[] = [];
/** In a Discord call, on the page Discord signed the player in on, with Leaf's own address. */
const inCall = (site: string | null = "https://leaf.example"): CallLink => {
  opened = [];
  return { site, open: (url) => opened.push(url) };
};
/** The guild's sign-in, coming back to Leaf's own town. */
const LINKS_BACK_TO_TOWN = `https://api.example/auth/web/start?return_to=${encodeURIComponent("https://leaf.example/play/town/")}`;

const SIGN_IN = HELLO.body.sign_in;

function memberOf(body: unknown): Member {
  const me = readMember(body);
  if (!me) throw new Error("not a member");
  return me;
}
/** A member signed in on the guild's website, and somebody signed in with Discord alone. */
const linked = (): Member => memberOf({ ...TESTER, signed_in_with: "sequoia", ask_link: false });
const discord = (): Member => memberOf({ ...GUEST, signed_in_with: "discord", ask_link: true });

/** Leaf ending its session: no body. */
const ended = (): Reply => new Response(null, { status: 204 });

describe("the Account tab's rows", () => {
  test("signed in on the guild's website: Sequoia, and a Wynncraft account linked, with nothing to press", () => {
    expect(accountRows(linked(), SIGN_IN)).toEqual([
      { name: "Signed in with", value: "Sequoia" },
      { name: "Wynncraft account", value: "Linked" },
    ]);
  });

  test("signed in with Discord: no Wynncraft account linked, and Link account goes to the guild's sign-in and back to this page", () => {
    world = standin({});
    const rows = accountRows(discord(), SIGN_IN);
    expect(rows.map((r) => [r.name, r.value, r.act?.word])).toEqual([
      ["Signed in with", "Discord", undefined],
      ["Wynncraft account", "Not linked", "Link account"],
    ]);
    rows[1]?.act?.go();
    expect(world.went).toEqual([
      `https://api.example/auth/web/start?return_to=${encodeURIComponent("https://leaf.example/play/town/?x=1")}`,
    ]);
  });

  test("signed in with Discord and linked since, in another browser: Linked, with nothing to press", () => {
    const since = memberOf({ ...GUEST, signed_in_with: "discord", linked: true, ask_link: false });
    expect(accountRows(since, SIGN_IN)).toEqual([
      { name: "Signed in with", value: "Discord" },
      { name: "Wynncraft account", value: "Linked" },
    ]);
  });

  test("in a game in the town's frame, Link account takes the whole window and comes back to the town", () => {
    world = standin({}, { top: false, href: "https://leaf.example/play/works/" });
    accountRows(discord(), SIGN_IN)[1]?.act?.go();
    expect(world.went).toEqual([LINKS_BACK_TO_TOWN]);
  });

  test("in a Discord call, Link in browser opens the guild's sign-in outside Discord, back to Leaf's own town", () => {
    world = standin({});
    const rows = accountRows(discord(), SIGN_IN, inCall());
    expect(rows[1]?.act?.word).toBe("Link in browser");
    rows[1]?.act?.go();
    expect([opened, world.went]).toEqual([[LINKS_BACK_TO_TOWN], []]);
  });

  test("in a Discord call, in a game in the town's frame, which does not know Leaf's own address: nothing to press", () => {
    expect(accountRows(discord(), SIGN_IN, inCall(null))).toEqual([
      { name: "Signed in with", value: "Discord" },
      { name: "Wynncraft account", value: "Not linked" },
    ]);
  });
});

/** Somebody who signed in with Discord alone, with no Minecraft account linked: a guest, member of the guild or not. */
const UNLINKED = { ...GUEST, signed_in_with: "discord", ask_link: true };
const live = (me: Reply): Standin => standin({ "GET /v1/game/hello": HELLO, "GET /v1/game/me": me });
/** What a notice says: its title, its line, and the word on each button. */
const words = (n: Notice): string[] => [n.title, n.line, ...n.buttons.map((b) => b.word)];
/** Presses the button of a notice with this word on it; `away` is how the notice is taken away. */
function press(n: Notice, word: string, away: () => void = () => undefined): void {
  const button = n.buttons.find((b) => b.word === word);
  if (!button) throw new Error(`no ${word} button`);
  button.go(away);
}

describe("asking a player with no account linked to link one", () => {
  test("they are told why, in the game's face: Link account goes to the guild's sign-in and comes back to this page", async () => {
    world = live({ status: 200, body: UNLINKED });
    const asked = linkNotice(await start(), () => undefined, null);
    if (!asked) throw new Error("not asked");
    expect([...words(asked), asked.ask]).toEqual([
      "Link your Wynncraft account",
      LINK_WHY,
      "Link account",
      "Later",
      true,
    ]);
    expect(LINK_WHY).toBe(
      "You're playing as a guest, with no skin. Link the Wynncraft account you play on for your skin, and your rank and Leaf if you're in the guild.",
    );
    expect(asked.buttons.map((b) => b.quiet === true)).toEqual([false, true]);
    press(asked, "Link account");
    expect(world.went).toEqual([
      `https://api.example/auth/web/start?return_to=${encodeURIComponent("https://leaf.example/play/town/?x=1")}`,
    ]);
  });

  test("in a Discord call, Link in browser opens the guild's sign-in outside Discord, and the town opens behind it", async () => {
    world = live({ status: 200, body: UNLINKED });
    const w = await start();
    const did: string[] = [];
    const asked = linkNotice(w, () => did.push("opens"), inCall());
    if (!asked) throw new Error("not asked");
    expect(words(asked)).toEqual(["Link your Wynncraft account", LINK_WHY, "Link in browser", "Later"]);
    press(asked, "Link in browser", () => did.push("away"));
    expect([opened, world.went, did]).toEqual([[LINKS_BACK_TO_TOWN], [], ["away", "opens"]]);
    // Not linked by the time the page opens again, they are asked again.
    expect(linkNotice(w, () => undefined, inCall())).not.toBeNull();
  });

  test("Later takes the card away, the town opens, and they are not asked again in this tab; a new tab asks", async () => {
    world = live({ status: 200, body: UNLINKED });
    const w = await start();
    const did: string[] = [];
    const asked = linkNotice(w, () => did.push("opens"), null);
    if (!asked) throw new Error("not asked");
    press(asked, "Later", () => did.push("away"));
    expect(did).toEqual(["away", "opens"]);
    expect(linkNotice(w, () => undefined, null)).toBeNull();
    // Nothing of it is kept in the browser: only in the tab.
    expect(world.store.length).toBe(0);
    world.done();
    restart();

    world = live({ status: 200, body: UNLINKED });
    expect(linkNotice(await start(), () => undefined, null)).not.toBeNull();
  });

  test.each([
    ["a member signed in on the website", TESTER],
    ["somebody who signed in with Discord and linked since", { ...GUEST, signed_in_with: "discord", linked: true }],
  ] as const)("%s is not asked", async (_who, me) => {
    world = live({ status: 200, body: me });
    expect(linkNotice(await start(), () => undefined, null)).toBeNull();
  });

  test("nobody is asked where the game is not live, or in a game in the town's frame in a Discord call", async () => {
    world = live({ status: 401 });
    expect(linkNotice(await start(), () => undefined, null)).toBeNull();
    world.done();
    restart();

    world = live({ status: 200, body: UNLINKED });
    expect(linkNotice(await start(), () => undefined, inCall(null))).toBeNull();
  });
});

describe("signing out", () => {
  test("with Discord alone: Leaf ends its session, and the page is loaded again", async () => {
    world = standin({ "POST /v1/game/sign-out": ended });
    expect(await signOut(discord(), SIGN_IN)).toBe(true);
    expect(world.sent.map((s) => `${s.method} ${s.path}`)).toEqual(["POST /v1/game/sign-out"]);
    expect([world.reloaded.count, world.went]).toEqual([1, []]);
  });

  test("with Discord alone, in the town's frame: the whole window goes to the town", async () => {
    world = standin({ "POST /v1/game/sign-out": ended }, { top: false, href: "https://leaf.example/play/works/" });
    expect(await signOut(discord(), SIGN_IN)).toBe(true);
    expect([world.reloaded.count, world.went]).toEqual([0, ["https://leaf.example/play/town/"]]);
  });

  test("with Discord alone and no answer from Leaf: still signed in, so nothing goes anywhere", async () => {
    world = standin({ "POST /v1/game/sign-out": "offline" });
    expect(await signOut(discord(), SIGN_IN)).toBe(false);
    expect([world.reloaded.count, world.went]).toEqual([0, []]);
  });

  test("on the guild's website: Leaf is told, then the website signs out and comes back to the town", async () => {
    world = standin({ "POST /v1/game/sign-out": ended }, { href: "https://leaf.example/play/works/?of=someone" });
    expect(await signOut(linked(), SIGN_IN)).toBe(true);
    expect(world.sent.map((s) => `${s.method} ${s.path}`)).toEqual(["POST /v1/game/sign-out"]);
    expect(world.went).toEqual([
      `https://api.example/auth/web/logout?return_to=${encodeURIComponent("https://leaf.example/play/town/")}`,
    ]);
    expect(world.reloaded.count).toBe(0);
  });

  test("on the guild's website and no answer from Leaf: still signed in, so the website is not left either", async () => {
    world = standin({ "POST /v1/game/sign-out": "offline" });
    expect(await signOut(linked(), SIGN_IN)).toBe(false);
    expect([world.reloaded.count, world.went]).toEqual([0, []]);
  });
});

describe("the Leaf role's switch", () => {
  test("turns the role off and on as Leaf answers, and stays as it was when Leaf does not", async () => {
    world = standin({
      "DELETE /v1/game/me/leaf-role": { status: 200, body: { leaf_role: "off" } },
      "PUT /v1/game/me/leaf-role": { status: 503, body: { code: "unavailable" } },
    });
    const me = memberOf({ ...GUEST, signed_in_with: "discord", leaf_role: "on" });
    expect(me.leafRole).toBe("on");

    expect(await setLeafRole(me, false)).toBe(true);
    expect(me.leafRole).toBe("off");
    expect(await setLeafRole(me, true)).toBe(false);
    expect(me.leafRole).toBe("off");
    expect(world.sent.map((s) => `${s.method} ${s.path}`)).toEqual([
      "DELETE /v1/game/me/leaf-role",
      "PUT /v1/game/me/leaf-role",
    ]);
  });
});
