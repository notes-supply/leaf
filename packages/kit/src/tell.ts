/**
 * "Tell us what broke", a tab of every page's settings menu (`menu.ts`): one box of at most 1,000 characters and
 * Send, which the server keeps for the people who make Leaf (`/v1/game/feedback`). Only a guild member signed in
 * sends; anyone else is told to sign in. What is typed is kept while the page stands, so closing the menu loses
 * nothing; once sent, the box is cleared.
 */
import { FEEDBACK_MOST, FEEDBACK_PATH, type FeedbackPage, whole } from "@sequoia-leaf/core";

import { el } from "./dom.ts";
import { where } from "./live.ts";
import { ask, isRecord } from "./net.ts";
import { pageReport } from "./report.ts";
import { sfx } from "./sound.ts";

export const TELL = {
  /** The tab's own word, short so the menu's tabs fit a phone; the page's heading says it whole. */
  tab: "Tell us",
  title: "Tell us what broke",
  where: "We read every one.",
  ask: "What broke, and what were you doing?",
  send: "Send",
  sending: "Sending…",
  sent: "Sent",
  signIn: "Sign in to send.",
  guest: "Sign in as a guild member to send.",
  hour: "You can send 5 an hour.",
  day: "You can send 20 a day.",
  failed: "It did not send, so press Send again.",
} as const;

/** What is typed and not yet sent, kept while the page stands. */
const draft = { text: "" };

/** Who may send: a guild member signed in, a guest (signed in, not in the guild), or nobody signed in. */
function sender(): "member" | "guest" | "nobody" {
  const w = where();
  if (w.mode !== "live") return "nobody";
  return w.me.guest ? "guest" : "member";
}

/** What the server said, in the box's words. */
function said(status: number, body: unknown): string {
  if (status === 200) return TELL.sent;
  const code = isRecord(body) ? body.code : null;
  if (code === "hour_full") return TELL.hour;
  if (code === "day_full") return TELL.day;
  if (code === "members_only") return TELL.guest;
  if (status === 401) return TELL.signIn;
  return TELL.failed;
}

/** The tab's page, for the page it is on (`critters` on the town's). */
export function tellPage(page: FeedbackPage): HTMLElement[] {
  const line = el(
    "div",
    "k-col",
    {},
    el("h3", "k-tell-title", { text: TELL.title }),
    el("p", "k-d", { text: TELL.where }),
  );
  const who = sender();
  if (who !== "member") return [line, el("p", "k-tell-said", { text: who === "guest" ? TELL.guest : TELL.signIn })];
  const sending = { now: false };
  const box = el("textarea", "k-field k-tell-text", {
    maxlength: FEEDBACK_MOST,
    rows: 6,
    placeholder: TELL.ask,
    "aria-label": TELL.title,
    oninput: () => {
      draft.text = box.value;
      answer.textContent = "";
      paint();
    },
  });
  box.value = draft.text;
  const count = el("span", "k-tell-count", { "aria-hidden": "true" });
  const answer = el("span", "k-tell-said", { role: "status", "aria-live": "polite" });
  const send = el("button", "k-btn gold", {
    type: "button",
    text: TELL.send,
    onclick: () => {
      const text = box.value.trim();
      if (sending.now || text === "") return;
      sending.now = true;
      paint();
      void sendIt(text);
    },
  });
  const sendIt = async (text: string): Promise<void> => {
    const told = pageReport(page === "critters" ? "town" : page);
    const { status, body } = await ask(FEEDBACK_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, page, version: told.version, browser: told.browser }),
    });
    sending.now = false;
    answer.textContent = said(status, body);
    if (status === 200) {
      box.value = "";
      draft.text = "";
      sfx.tap();
    }
    paint();
  };
  const paint = (): void => {
    count.textContent = `${whole(box.value.length)}/${whole(FEEDBACK_MOST)}`;
    // Held while it is sent, so nothing typed meanwhile is cleared with what was sent.
    box.readOnly = sending.now;
    send.disabled = sending.now || box.value.trim() === "";
    send.textContent = sending.now ? TELL.sending : TELL.send;
  };
  paint();
  return [line, box, el("div", "k-row k-tell-foot", {}, answer, count, send)];
}
