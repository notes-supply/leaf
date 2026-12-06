/**
 * The kit's stand-in for Live on the country's review page (`?crowd=<n>`): Leaf's side of the
 * country's room played on the page itself, so a crowd can be timed with no server. The page is
 * signed in as the kit's tester (`TESTER`, with `HELLO`); the room welcomes them, then meets `n`
 * people round the capital's square, every one walking a loop of their own at a walk, an eighth of
 * them driving a trap round a wider one, and tells their motion thirty times a second as the room
 * would (`encodeCountryFrame`). Everything else the page asks for goes to the real server.
 */
import {
  COUNTRY_ROOM,
  type CountryEntry,
  encodeCountryFrame,
  Flag,
  type LiveMember,
  PIXEL_UNITS,
} from "@sequoia-leaf/core";
import { outside, pretend } from "@sequoia-leaf/kit/net.ts";
import { FakeSocket, HELLO, TESTER } from "@sequoia-leaf/kit/standin.ts";

/** Frames a second the room tells, as Leaf's does. */
const HZ = 30;

const json = (body: unknown): Response => Response.json(body);

/** One of the crowd: who, and the loop they go round (its middle, its size, how fast, and where on it they start). */
interface Walker {
  readonly member: LiveMember;
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly speed: number;
  readonly from: number;
  readonly trap: boolean;
}

/** A crowd of `n` round a place of the country (its pixels), stood in for; gives back what to call each frame. */
export function standInCrowd(n: number, around: { readonly x: number; readonly y: number }): () => void {
  const sockets: FakeSocket[] = [];
  const real = outside.fetch.bind(outside);
  pretend({
    fetch: (path, init) =>
      path.startsWith("/v1/game/hello")
        ? Promise.resolve(json(HELLO.body))
        : path.startsWith("/v1/game/me")
          ? Promise.resolve(json(TESTER))
          : real(path, init),
    socket: (url) => {
      const s = new FakeSocket(url);
      sockets.push(s);
      return s;
    },
  });
  const crowd: Walker[] = Array.from({ length: n }, (_, k) => {
    const trap = k % 8 === 7;
    return {
      member: { id: k + 2, player: `crowd-${k}`, name: `Walker ${k + 1}`, rank: null, guest: false },
      cx: around.x + ((k * 53) % 200) - 100,
      cy: around.y + ((k * 31) % 140) - 70,
      r: trap ? 160 + (k % 5) * 20 : 24 + (k % 7) * 10,
      speed: trap ? 400 : 64,
      from: k * 0.7,
      trap,
    };
  });
  const said = { welcome: false, at: 0, tick: 0, began: 0 };

  /** Where one of the crowd is at `s` seconds, and how they go. */
  const entry = (w: Walker, s: number): CountryEntry => {
    const a = w.from + (s * w.speed) / w.r;
    const [x, y] = [w.cx + Math.cos(a) * w.r, w.cy + Math.sin(a) * w.r];
    const [vx, vy] = [-Math.sin(a) * w.speed, Math.cos(a) * w.speed];
    const facing = Math.abs(vx) > Math.abs(vy) ? (vx < 0 ? 1 : 2) : vy < 0 ? 3 : 0;
    const steps = Math.floor((s * w.speed) / 5);
    return {
      id: w.member.id,
      seq: 1,
      x: Math.round(x * PIXEL_UNITS),
      y: Math.round(y * PIXEL_UNITS),
      vx: Math.round(vx * PIXEL_UNITS),
      vy: Math.round(vy * PIXEL_UNITS),
      facing,
      pose: w.trap ? 1 + (steps % 2) : ([0, 1, 0, 2][steps % 4] ?? 0),
      flags: Flag.Moving,
      jump: 0,
      mode: w.trap ? "trap" : "foot",
    };
  };

  return () => {
    const s = sockets.at(-1);
    if (s === undefined) return;
    const now = outside.now();
    if (!said.welcome) {
      s.open();
      const me = { id: 1, player: TESTER.player.id, name: TESTER.player.username, rank: null, guest: false };
      s.says({ t: "welcome", v: 3, you: 1, room: COUNTRY_ROOM, hz: HZ, time: now, roster: [me] });
      s.says({ t: "met", people: crowd.map((w) => w.member) });
      [said.welcome, said.began] = [true, now];
    }
    if (now - said.at < 1000 / HZ) return;
    said.at = now;
    const secs = (now - said.began) / 1000;
    s.sends(
      encodeCountryFrame(
        said.tick++,
        now,
        crowd.map((w) => entry(w, secs)),
      ),
    );
  };
}
