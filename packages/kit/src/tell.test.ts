/**
 * "Tell us what broke" in a page's settings menu: the tab opens the box, Send posts what was typed with the page and
 * clears the box, and anyone not a guild member signed in is told to sign in instead.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { FEEDBACK_PATH } from "@sequoia-leaf/core";

import type { KeyList } from "./keyboard.ts";
import { restart, start } from "./live.ts";
import { openTell, settingsMenu } from "./menu.ts";
import { scope } from "./scope.ts";
import { aPage, GUEST, HELLO, type Part, type Route, type Standin, standin, TESTER, until } from "./standin.ts";
import { TELL } from "./tell.ts";

let world: Standin | null = null;
let page: ReturnType<typeof aPage> | null = null;
afterEach(() => {
  world?.done();
  page?.done();
  Reflect.deleteProperty(globalThis, "window");
  world = null;
  page = null;
  restart();
});

const KEYS: KeyList = {
  shelves: () => [],
  listen: () => () => undefined,
  changeable: false,
  put: () => [],
  fits: () => false,
  reset: () => [],
  resetAll: () => undefined,
};

async function menuFor(
  me: unknown,
  sent: Route = () => ({ status: 200, body: { id: 1, at: "2026-12-12T12:00:00.000Z" } }),
) {
  world = standin({
    "GET /v1/game/hello": HELLO,
    "GET /v1/game/me": { status: 200, body: me },
    [`POST ${FEEDBACK_PATH}`]: sent,
  });
  page = aPage();
  const shown = Object.assign(new EventTarget(), {
    frameElement: null,
    location: { origin: "https://leaf.example", href: "https://leaf.example/play/town/" },
  });
  Object.defineProperty(globalThis, "window", { value: shown, configurable: true });
  await start();
  const life = scope();
  const menu = settingsMenu({ sounds: [], keys: KEYS, page: () => "critters" }, life);
  openTell();
  return { menu, life };
}

const within = (part: Part, name: string): Part[] => part.querySelectorAll(name);
const box = (): Part | undefined => (page ? within(page.body, "k-tell-text")[0] : undefined);

describe("Tell us what broke", () => {
  test("the menu's item opens the box; Send posts the text with the page and clears the box", async () => {
    const { menu } = await menuFor(TESTER);
    expect(menu.isOpen).toBe(true);
    const field = box();
    if (!field) throw new Error("no box");
    Object.assign(field, { value: "  The belt froze.  " });
    field.dispatchEvent(new Event("input"));
    const send = within(page?.body ?? field, "button").find((b) => b.textContent === TELL.send);
    send?.dispatchEvent(new Event("click"));
    const said = (): string => (page ? (within(page.body, "k-tell-said")[0]?.textContent ?? "") : "");
    await until(() => said() !== "", "the box's answer");
    expect(said()).toBe(TELL.sent);
    expect(Reflect.get(field, "value")).toBe("");
    const posted = world?.sent.find((s) => s.path === FEEDBACK_PATH);
    expect(posted?.body).toMatchObject({ text: "The belt froze.", page: "critters" });
  });

  test("a guest is told to sign in as a member, and has no box", async () => {
    await menuFor(GUEST);
    expect(box()).toBeUndefined();
    expect(page ? within(page.body, "k-tell-said")[0]?.textContent : null).toBe(TELL.guest);
  });

  test("over the hour's five, the box says so and keeps the text", async () => {
    await menuFor(TESTER, () => ({ status: 429, body: { code: "hour_full", message: "" } }));
    const field = box();
    if (!field) throw new Error("no box");
    Object.assign(field, { value: "Again" });
    field.dispatchEvent(new Event("input"));
    within(page?.body ?? field, "button")
      .find((b) => b.textContent === TELL.send)
      ?.dispatchEvent(new Event("click"));
    const said = (): string => (page ? (within(page.body, "k-tell-said")[0]?.textContent ?? "") : "");
    await until(() => said() !== "", "the box's answer");
    expect(said()).toBe(TELL.hour);
    expect(Reflect.get(field, "value")).toBe("Again");
  });
});
