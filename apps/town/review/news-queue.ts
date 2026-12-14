import { KEPT_FOR, messageOf, type Note, noteAt, type Post } from "../src/notes.ts";
import { batches, bulletin, discord, type Landing, LIMIT, type Writer } from "./bulletin.ts";

// Import the previous poster's one week of outstanding work just once.
// Afterwards a missed delivery cannot age out of the queue.
export function eligible(notes: readonly Note[], switched: number, now: number, live: (id: string) => boolean) {
  if (!switched) throw new Error("Cannot determine the first landing-based release");
  return notes.filter((n) => noteAt(n) <= now && noteAt(n) > switched - KEPT_FOR && live(n.id));
}

export interface Entry extends Landing {
  readonly channels: readonly string[];
}
export interface Packet {
  readonly ids: readonly string[];
  readonly channels: readonly string[];
  readonly message: ReturnType<typeof discord> | ReturnType<typeof messageOf>;
}

export function plan(entries: readonly Entry[], now: number) {
  // A new or recovering channel may have a different backlog. Write once
  // for every channel missing exactly these notes.
  const groups = Map.groupBy(
    entries.filter((e) => e.channels.length),
    (e) => e.channels.join(","),
  );
  const due = [];
  let wake: number | null = null;
  for (const [names, group] of groups) {
    const pending = batches(group, now);
    if (pending.wake !== null) wake = Math.min(wake ?? Infinity, pending.wake);
    for (const batch of pending.due) due.push({ ...batch, channels: names.split(",") });
  }
  return { due: due.toSorted((a, b) => a.at - b.at), wake };
}

export async function prepare(group: ReturnType<typeof plan>["due"][number], writer?: Writer): Promise<Packet> {
  const { notes, channels } = group;
  const first = notes[0];
  const message = first?.post === "now" ? messageOf(first) : discord((await bulletin(notes, writer)).text);
  return { ids: notes.map((n) => n.id), channels, message };
}

export function postOf(packet: Packet, notes: ReadonlyMap<string, Note>): Post {
  const members = packet.ids.map((id) => {
    const note = notes.get(id);
    if (!note) throw new Error("Cannot recover a note from a saved post");
    return note;
  });
  const first = members[0];
  if (!first) throw new Error("Empty news post");
  if ("content" in packet.message) return { notes: members, message: discord(packet.message.content) };
  const [embed] = packet.message.embeds;
  if (members.length !== 1 || !embed || embed.title.length + embed.description.length >= LIMIT)
    throw new Error("Invalid or oversized immediate post");
  return { notes: members, message: packet.message };
}

export type Receipt = "sent" | "sending" | "missing";

// Reserve before sending. If Discord saved a whole packet, any one of
// its receipts suffices to repair the others without posting it again.
export async function publish(
  post: Post,
  receipt: (note: Note) => Receipt,
  mark: (note: Note, state: Receipt) => Promise<void>,
  send: (post: Post) => Promise<number>,
) {
  const first = post.notes[0];
  if (!first) throw new Error("Empty news post");
  if (!post.notes.some((n) => receipt(n) === "sent")) {
    if (post.notes.some((n) => receipt(n) === "sending"))
      throw new Error("Delivery unconfirmed. Check the last Discord post before resuming.");
    await mark(first, "sending");
    const status = await send(post);
    if (status < 200 || status >= 300) {
      if (status >= 400 && status < 500) await mark(first, "missing");
      throw new Error(`Discord could not confirm the post (${status})`);
    }
  }
  for (const note of post.notes)
    if (receipt(note) !== "sent") {
      // oxlint-disable-next-line no-await-in-loop -- Keep the first receipt before marking the rest.
      await mark(note, "sent");
    }
}
