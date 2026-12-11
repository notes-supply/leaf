// What the Discord rig caught Leaf sending (`discord-rig.ts`), laid out as Discord's dark theme lays out a message
// with components (Components V2) or with an embed, side by side at a desktop's width and a phone's: one page to look
// over every card at once, or to screenshot (`chromium --headless --screenshot`). Pictures are shown as Discord shows
// them, smoothed: in a card scaled to it, and alone in a message at their own size, or smaller to fit the 550 by 350
// a desktop gives one and the width a phone has. It reads what the cards say; it is no proof Discord takes them.

export interface Shown {
  readonly path: string;
  readonly body: unknown;
  readonly file: string | null;
  /** Each file sent, by the name the body calls it. */
  readonly files?: Readonly<Record<string, string>>;
  readonly method?: string;
  /** A webhook's message: the webhook's own avatar when it was sent, or null for Discord's. */
  readonly avatar?: string | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const said = (v: unknown): string => (typeof v === "string" ? v : "");
const escaped = (s: string): string => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const NAMES: Readonly<Record<string, string>> = {
  "200000000000000001": "Anna",
  "200000000000000002": "Ben",
  "200000000000000003": "Cara",
  "200000000000000004": "Dan",
  "200000000000000005": "Eve",
  "200000000000000006": "Fay",
};

/** Discord's markdown, as far as the cards use it. */
function markdown(text: string, now: number): string {
  return text
    .split("\n")
    .map((raw) => {
      let line = escaped(raw)
        .replace(/&lt;@(\d+)&gt;/g, (_, id: string) => `<span class="at">@${NAMES[id] ?? id}</span>`)
        .replace(/&lt;t:(\d+):([RDf])&gt;/g, (_, at: string, how: string) => {
          const ms = Number(at) * 1000;
          if (how === "f")
            return new Date(ms).toLocaleString("en-GB", {
              day: "numeric",
              month: "long",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "UTC",
            });
          if (how === "D")
            return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
          const minutes = Math.round((ms - now) / 60_000);
          return minutes >= 0 ? `in ${minutes} minutes` : `${-minutes} minutes ago`;
        })
        .replace(/\|\|(.+?)\|\|/g, '<span class="spoiler" title="a spoiler, shown when pressed">$1</span>')
        .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
        .replace(/`(.+?)`/g, "<code>$1</code>");
      if (line.startsWith("### ")) return `<h3>${line.slice(4)}</h3>`;
      if (line.startsWith("## ")) return `<h2>${line.slice(3)}</h2>`;
      if (line.startsWith("-# ")) return `<div class="small">${line.slice(3)}</div>`;
      if (line.startsWith("- ")) line = `• ${line.slice(2)}`;
      return `<div>${line}</div>`;
    })
    .join("");
}

const STYLES: Readonly<Record<number, string>> = { 1: "primary", 2: "secondary", 3: "success", 4: "danger" };
const hex = (colour: unknown): string =>
  Number(colour ?? 0)
    .toString(16)
    .padStart(6, "0");
function component(c: unknown, s: Shown, now: number, carded = false): string {
  if (!isRecord(c)) return "";
  const kids = () =>
    list(c.components)
      .map((k) => component(k, s, now, carded || c.type === 17))
      .join("");
  switch (c.type) {
    case 17:
      return `<div class="container" style="border-left-color:#${hex(c.accent_color)}">${kids()}</div>`;
    case 10:
      return `<div class="text">${markdown(said(c.content), now)}</div>`;
    case 12: {
      const item = list(c.items)[0];
      const media = isRecord(item) && isRecord(item.media) ? said(item.media.url) : "";
      const file = s.files?.[media.replace("attachment://", "")] ?? s.file;
      if (file === null) return "";
      const look = carded ? "media" : "media lone";
      // A clip shows its first picture, as Discord shows one before it is played.
      return file.endsWith(".mp4")
        ? `<video class="${look}" src="${file}" muted preload="auto"></video>`
        : `<img class="${look}" src="${file}" alt="${escaped(isRecord(item) ? said(item.description) : "").replaceAll('"', "&quot;")}">`;
    }
    case 9:
      return `<div class="section"><div>${kids()}</div>${component(c.accessory, s, now, carded)}</div>`;
    case 1:
      return `<div class="row">${kids()}</div>`;
    case 2:
      return `<span class="button ${STYLES[Number(c.style)] ?? "secondary"}${c.disabled === true ? " disabled" : ""}">${escaped(said(c.label))}</span>`;
    case 3: {
      const picked = list(c.options).filter((o) => isRecord(o) && o.default === true);
      const shown =
        picked.map((o) => (isRecord(o) ? said(o.label) : "")).join(", ") || said(c.placeholder) || "Make a selection";
      return `<div class="select${c.disabled === true ? " disabled" : ""}">${escaped(shown)}<span>⌄</span></div>`;
    }
    case 4:
      return `<div class="input"><div class="small">${escaped(said(c.label))}</div><div class="box">${escaped(said(c.value))}</div></div>`;
    default:
      return "";
  }
}

/** An embed, as Discord lays one out: its title, its words, each field's name over its words, its foot and its time. */
function embed(e: unknown, now: number): string {
  if (!isRecord(e)) return "";
  const fields = list(e.fields).map((f) =>
    isRecord(f) ? `<div class="field"><b>${escaped(said(f.name))}</b>${markdown(said(f.value), now)}</div>` : "",
  );
  const at = said(e.timestamp);
  const foot = [isRecord(e.footer) ? escaped(said(e.footer.text)) : "", at === "" ? "" : stamped(at)].filter(Boolean);
  return `<div class="embed" style="border-left-color:#${hex(e.color)}"><div class="title">${escaped(said(e.title))}</div>${markdown(said(e.description), now)}${fields.join("")}<div class="small foot">${foot.join(" • ")}</div></div>`;
}
/** An embed's time, as Discord writes it for a reader in UTC. */
const stamped = (at: string): string =>
  new Date(at).toLocaleString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });

/** What a webhook was asked that is no message of its own: a new face, a look for its message, or its deletion. */
function asked(s: Shown): string | null {
  if (!s.path.startsWith("/webhooks/") || s.method === undefined) return null;
  if (s.method === "PATCH" && !s.path.includes("/messages/"))
    return `<div class="note">The webhook's avatar is set: <img class="face" src="${s.file ?? ""}"></div>`;
  if (s.method === "GET") return `<div class="note">The message is looked for, and is there</div>`;
  if (s.method === "DELETE") return `<div class="note">The old message is deleted</div>`;
  return null;
}

/** One thing Leaf sent, as a message (or a modal, or a list of choices). */
function message(s: Shown, now: number): string {
  const body = isRecord(s.body) ? s.body : {};
  const data = isRecord(body.data) ? body.data : body;
  if (s.path === "said") return `<div class="text said">${escaped(said(body.content))}</div>`;
  const note = asked(s);
  if (note !== null) return note;
  if (body.type === 5 || body.type === 6)
    return `<div class="note">Put off (${body.type === 5 ? "a new message follows" : "the card is edited after"})</div>`;
  if (body.type === 8)
    return `<div class="note">Choices: ${list(data.choices)
      .map((c) => (isRecord(c) ? escaped(said(c.name)) : ""))
      .join(" · ")}</div>`;
  const alone = (Number(data.flags ?? 0) & 64) !== 0;
  const byHook = s.path.startsWith("/webhooks/");
  const how =
    body.type === 7
      ? "edits the card pressed"
      : s.path.includes("@original")
        ? "edits the answer"
        : byHook && s.method === "PATCH"
          ? "edits its message"
          : "a new message";
  // A webhook's message is under the webhook's face, or Discord's own when it has none.
  const face = !byHook ? "" : s.avatar ? `<img class="face" src="${s.avatar}"> ` : `<span class="face"></span> `;
  const head = `<div class="who">${face}<b>${escaped(said(data.username) || "Leaf")}</b> <span class="app">APP</span> <span class="small">${how}${alone ? " · only you can see this" : ""}</span></div>`;
  if (body.type === 9)
    return `<div class="message">${head}<div class="modal"><h3>${escaped(said(data.title))}</h3>${list(data.components)
      .map((c) => component(c, { ...s, file: null }, now))
      .join("")}</div></div>`;
  const content = said(data.content);
  const embeds = list(data.embeds).map((e) => embed(e, now));
  return `<div class="message${alone ? " alone" : ""}">${head}${content === "" ? "" : `<div class="text">${markdown(content, now)}</div>`}${embeds.join("")}${list(
    data.components,
  )
    .map((c) => component(c, s, now))
    .join("")}</div>`;
}

/** The page: each step the rig took (a `label` entry, with Leaf's clock then), and what Leaf sent for it. */
export function sheetOf(shown: readonly Shown[]): string {
  const steps: { label: string; now: number; said: Shown[] }[] = [];
  for (const s of shown) {
    const step = isRecord(s.body) ? s.body : {};
    if (s.path === "label") steps.push({ label: said(step.label), now: Number(step.now ?? 0), said: [] });
    else if (s.body !== null) steps.at(-1)?.said.push(s);
  }
  const messages = (step: (typeof steps)[number]) => step.said.map((s) => message(s, step.now)).join("");
  const rows = steps.map(
    (step) =>
      `<div class="step"><div class="label">${escaped(step.label)}</div><div class="pair"><div style="width:600px">${messages(step)}</div><div style="width:360px">${messages(step)}</div></div></div>`,
  );
  return `<!doctype html><meta charset="utf-8"><style>
body{margin:0;background:#313338;color:#dbdee1;font:16px/1.375 "gg sans","Noto Sans",system-ui,sans-serif;padding:20px;width:1040px}
.pair{display:flex;gap:40px;align-items:flex-start}.pair>div{flex:none}.step{margin-bottom:28px;border-top:1px solid #3f4147;padding-top:10px}.label{color:#f5b95e;font-weight:700;margin-bottom:6px}
.message{padding:4px 0}.who{margin-bottom:4px}.app{background:#5865f2;color:#fff;font-size:10px;padding:1px 4px;border-radius:3px}
.alone{background:#2b2d4a33}.small{font-size:12px;color:#949ba4}.at{background:#5865f43d;color:#c9cdfb;border-radius:3px;padding:0 2px}
.container{background:#2b2d31;border:1px solid #3f4147;border-left:4px solid;border-radius:8px;padding:16px;display:flex;flex-direction:column;gap:8px;max-width:100%;box-sizing:border-box}
.text h3{font-size:20px;margin:4px 0}.text h2{font-size:24px;margin:4px 0}.text code{background:#1e1f22;padding:0 3px;border-radius:3px;font-size:14px}
.media{width:100%;border-radius:8px;display:block}.media.lone{width:auto;max-width:min(100%,550px);max-height:350px;margin-bottom:4px}
.face{display:inline-block;width:40px;height:40px;border-radius:50%;background:#5865f2;vertical-align:middle}.said{color:#949ba4;font-size:14px;margin-bottom:8px}
.embed{background:#2b2d31;border-left:4px solid;border-radius:4px;padding:8px 16px 16px 12px;max-width:516px;box-sizing:border-box;font-size:14px}
.embed .title{font-size:16px;font-weight:600;color:#f2f3f5;margin:4px 0}.embed .field{margin-top:8px}.embed .field b{color:#f2f3f5}.embed .foot{margin-top:8px}.section{display:flex;gap:12px;align-items:center;justify-content:space-between}
.row{display:flex;flex-wrap:wrap;gap:8px}.button{color:#fff;font-size:14px;font-weight:500;padding:6px 14px;border-radius:8px;white-space:nowrap}
.primary{background:#5865f2}.secondary{background:#4e5058}.success{background:#248046}.danger{background:#da373c}.disabled{opacity:.5}
.select{background:#1e1f22;border:1px solid #1e1f22;border-radius:8px;padding:9px 12px;width:100%;display:flex;justify-content:space-between;box-sizing:border-box}
.modal{background:#313338;border:1px solid #3f4147;border-radius:8px;padding:16px}.input .box{background:#1e1f22;padding:10px;border-radius:4px;min-height:20px}
.note{color:#949ba4;font-style:italic}.spoiler{background:#1e1f22;color:transparent;border-radius:3px}
.spoiler .at,.spoiler b{background:none;color:transparent}
</style><body><div class="label">Desktop (600 px) · Phone (360 px)</div>${rows.join("")}</body>`;
}
