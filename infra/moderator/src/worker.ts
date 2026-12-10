// POST /judge {text} -> Clef's verdict on one chat line, for Leaf. README.md says why it exists and what a leaked secret can do.
import { ask, MODEL, read } from "./policy.ts";

export { Ceiling } from "./ceiling.ts";

export interface Env {
  readonly AI: { run(model: string, inputs: object): Promise<unknown> };
  readonly CEILING: { getByName(name: string): { fetch(url: string, init?: RequestInit): Promise<Response> } };
  readonly MODERATOR_TOKEN?: string | undefined;
}

export const MOST_CHARACTERS = 400;
// Bytes a body may have: 400 characters (JavaScript's `length`, as Leaf counts them) even as JSON escapes, and the key.
const MOST_BYTES = MOST_CHARACTERS * 6 + 64;
const SHORTEST_SECRET = 32;

const refuse = (status: number, headers?: Record<string, string>): Response =>
  new Response(null, { status, ...(headers && { headers }) });

const digest = async (s: string): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

// Equal or not in the same time whatever the strings: both are hashed to 32 bytes and every byte is compared.
async function same(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let differ = 0;
  for (let i = 0; i < x.length; i++) differ |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return differ === 0;
}

// `{ "text": "..." }` and nothing else: one key, a string of 1 to 400 characters.
function line(body: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  if (Object.keys(parsed).length !== 1 || !("text" in parsed) || typeof parsed.text !== "string") return null;
  return parsed.text.length >= 1 && parsed.text.length <= MOST_CHARACTERS ? parsed.text : null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname !== "/judge") return refuse(404);
    if (request.method !== "POST") return refuse(405, { allow: "POST" });
    const secret = env.MODERATOR_TOKEN ?? "";
    if (secret.length < SHORTEST_SECRET) return refuse(503);
    const given = request.headers.get("authorization") ?? "";
    if (!given.startsWith("Bearer ") || !(await same(given.slice("Bearer ".length), secret))) return refuse(401);

    if (Number(request.headers.get("content-length") ?? 0) > MOST_BYTES) return refuse(413);
    const body = await request.text();
    if (body.length > MOST_BYTES) return refuse(413);
    const text = line(body);
    if (text === null) return refuse(400);

    const counted = await env.CEILING.getByName("all").fetch("https://ceiling/take", { method: "POST" });
    if (counted.status !== 204) return refuse(429, { "retry-after": counted.headers.get("retry-after") ?? "1" });

    let answer: unknown;
    try {
      answer = await env.AI.run(MODEL, ask(text));
    } catch {
      return refuse(502);
    }
    const verdict = read(answer);
    return verdict === null ? refuse(502) : Response.json(verdict);
  },
};
