import { KEPT_FOR, messageOf, type Note, noteAt, type Post } from "../src/notes.ts";
import { batches, bulletin, closing, discord, type Landing, LIMIT, nextMidnight, type Writer } from "./bulletin.ts";

// Import the previous poster's one week of outstanding work just once.
// Afterwards a missed delivery cannot age out of the queue.
export function eligible(notes: readonly Note[], switched: number, now: number, live: (id: string) => boolean) {
  if (!switched) throw new Error("Cannot determine the first landing-based release");
  return notes.filter((n) => noteAt(n) <= now && noteAt(n) > switched - KEPT_FOR && live(n.id));
}

export interface Entry extends Landing {
  readonly held?: boolean;
  readonly channels: readonly string[];
}
export interface Packet {
  readonly ids: readonly string[];
  readonly channels: readonly string[];
  readonly message: ReturnType<typeof discord> | ReturnType<typeof messageOf>;
}

export function plan(entries: readonly Entry[], now: number, catchUp = false) {
  // A new or recovering channel may have a different backlog. Write once
  // for every channel missing exactly these notes.
  const groups = Map.groupBy(
    entries.filter((e) => e.channels.length),
    (e) => e.channels.join(","),
  );
  const due = [];
  let wake: number | null = null;
  for (const [names, group] of groups) {
    const pending = batches(group, now, catchUp);
    if (pending.wake !== null) wake = Math.min(wake ?? Infinity, pending.wake);
    for (const batch of pending.due) due.push({ ...batch, channels: names.split(",") });
  }
  return { due: due.toSorted((a, b) => a.at - b.at), wake };
}

interface Delivery {
  readonly at: number;
  readonly packet: Packet;
  readonly carried: readonly Note[];
  readonly copy?: Awaited<ReturnType<typeof bulletin>>;
}
interface Waiting {
  readonly until: number;
  readonly channels: readonly string[];
  readonly notes: Note[];
}

// The replay and the live job take the same path. Preserve the original
// batch boundaries on resume, without asking the writer about held fixes.
export async function prepare(entries: readonly Entry[], now: number, writer?: Writer, catchUp = false) {
  const planned = plan(entries, now, catchUp);
  const held = new Set(entries.filter((e) => e.held).map((e) => e.note.id));
  const pending = new Map<string, Waiting>();
  const deliveries: Delivery[] = [];
  let wake = planned.wake;
  function midnight(key: string, group: Waiting) {
    const { until, channels, notes } = group;
    const packet = { channels, ids: notes.map((n) => n.id), message: discord(closing(notes, false)) };
    deliveries.push({ at: until, packet, carried: notes });
    pending.delete(key);
  }

  for (const { at, channels, notes } of planned.due) {
    const first = notes[0];
    if (!first) continue;
    if (first.post === "now") {
      deliveries.push({ at, packet: { ids: [first.id], channels, message: messageOf(first) }, carried: [] });
      continue;
    }
    const key = channels.join(",");
    // An ordinary batch due exactly at midnight closes the preceding day.
    const until = nextMidnight(at - 1);
    const previous = pending.get(key);
    if (previous && previous.until < until) midnight(key, previous);
    const carried = pending.get(key)?.notes ?? [];
    // One durable mark suffices if a run stopped mid-way through saving the
    // decision for this whole batch. No note has been marked delivered yet.
    // oxlint-disable-next-line no-await-in-loop -- Later drafts inherit the earlier count.
    const copy = notes.some((n) => held.has(n.id)) ? null : await bulletin(notes, writer, carried);
    if (!copy || copy.folded === notes.length + carried.length) {
      pending.set(key, { until, channels, notes: [...carried, ...notes] });
      continue;
    }
    const packet = { channels, ids: [...notes, ...carried].map((n) => n.id), message: discord(copy.text) };
    deliveries.push({ at, packet, carried, copy });
    pending.delete(key);
  }
  for (const [key, group] of pending) {
    if (group.until <= now) midnight(key, group);
    else wake = Math.min(wake ?? Infinity, group.until);
  }
  return {
    deliveries: deliveries.toSorted((a, b) => a.at - b.at),
    defer: [...pending.values()].flatMap((g) => g.notes).filter((n) => !held.has(n.id)),
    wake,
  };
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

// With wait=true Discord returns the saved message. Check the copy before
// acknowledging the delivery, without logging its id, author or destination.
export async function confirm(response: Response, packet: Packet): Promise<number> {
  if (response.ok && "content" in packet.message) {
    const saved: unknown = await response.json();
    if (!saved || typeof saved !== "object" || !("content" in saved) || saved.content !== packet.message.content)
      throw new Error("Discord returned different content");
  }
  return response.status;
}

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
