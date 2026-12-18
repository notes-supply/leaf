/** The roads in the first region come to a place of work in each direction.
 * The trade addresses are permanent. The next regions hold the outlying towns.
 */
import { SIZE, STAND, type Stand, type Town, type World } from "@sequoia-leaf/world";
import { PAVEMENT, REDWOOD, SETTS, VERGE } from "@sequoia-leaf/world/city";

export const STOPS = [
  {
    name: "Saltby",
    trade: "Wharf",
    hand: "Ada",
    side: -1,
    look: {
      top: "#3a5263",
      trim: "#c57642",
      detail: "scarf",
      sleeves: "short",
      hair: "#542a1f",
      light: "#a35d3b",
      style: "cap",
    },
    story: [
      "You’ve got dry boots. Stand on the coil of rope while I haul this in, would you?",
      "What’s in the net?",
      "Two perch and the same blue glove I threw back on Tuesday.",
    ],
  },
  {
    name: "Stonebridge",
    trade: "Mason's yard",
    hand: "Otis",
    side: 1,
    look: {
      top: "#60443a",
      trim: "#f5b95e",
      detail: "belt",
      sleeves: "short",
      hair: "#542a1f",
      light: "#a35d3b",
      style: "short",
    },
    story: [
      "Rest your hand on that block. You can feel the chisel before you hear it.",
      "Where’s the stone going?",
      "Guild hall. See the tiny leaf under the arch next time you go in? My mum carved the first one.",
    ],
  },
  {
    name: "Windhill",
    trade: "Windmill",
    hand: "Marley",
    side: -1,
    look: {
      top: "#455778",
      trim: "#f8e6bd",
      detail: "apron",
      sleeves: "short",
      hair: "#542a1f",
      light: "#a35d3b",
      style: "cap",
    },
    story: [
      "Mind the flour. I was wearing a blue shirt when I came in this morning.",
      "Who gets the first sack?",
      "Fern at First Loaf. I send a sack to Guild City, she sends back a loaf with both ends missing.",
    ],
  },
  {
    name: "Birchley",
    trade: "Sawmill",
    hand: "Rowan",
    side: 1,
    look: {
      top: "#7f4036",
      trim: "#cc8949",
      detail: "belt",
      sleeves: "short",
      hair: "#542a1f",
      light: "#a35d3b",
      style: "short",
    },
    story: [
      "We cut a plank for every step at the Nightjar. One of them came back.",
      "The squeaky one?",
      "Nell wanted it back by supper. Said nobody had come down for breakfast.",
    ],
  },
  {
    name: "Cornton",
    trade: "Granary",
    hand: "Ira",
    side: 1,
    look: {
      top: "#62653e",
      trim: "#f5b95e",
      detail: "scarf",
      sleeves: "short",
      hair: "#8a4a30",
      light: "#a35d3b",
      style: "short",
    },
    story: [
      "Put your ear to the boards. Sounds like rain, doesn’t it?",
      "Is it leaking?",
      "That’s the grain settling. When it goes quiet we’ve got room for another cart.",
    ],
  },
  {
    name: "Wheatley",
    trade: "Bakehouse",
    hand: "Alba",
    side: -1,
    look: {
      top: "#79384c",
      trim: "#f8e6bd",
      detail: "apron",
      sleeves: "short",
      hair: "#542a1f",
      light: "#a35d3b",
      style: "short",
    },
    story: [
      "The little rolls go in last. They’re for the drivers waiting outside.",
      "How do you tell them apart?",
      "A pinch of salt for the wharf. Two cuts for the sawmill. The burnt one’s mine.",
    ],
  },
] as const;
export type Stop = (typeof STOPS)[number];

/** Only the six original groups of nine houses. A new town with a similar name remains a town. */
export function stopAt(t: Town): Stop | undefined {
  const stop = STOPS[t.id - 1];
  return stop && stop.name === t.name && t.square.w === 20 && t.square.h === 14 ? stop : undefined;
}

export function workplace(t: Town, stop: Stop): Stand {
  const { w, h } = STAND.workplace;
  return {
    kind: "workplace",
    look: STOPS.indexOf(stop),
    x: t.square.x + (stop.side === -1 ? 1 : 12),
    y: t.square.y + 2,
    w,
    h,
  };
}

/** Walkers, lights, the cartographer and the painter share the same frontage. */
export interface Frontage {
  readonly old: Stand[];
  readonly built: Stand[];
}

/** The old market and its ring road sit on a clearing. Keep one house either side of the
 * road, gather supplies by the workshop and let the woods come back into the unused yards. */
export function frontage(t: Town, stop: Stop, world: World, traffic: readonly { x: number; y: number }[]): Frontage {
  const q = t.square;
  const old = world.stands.filter(
    (s) =>
      (s.kind === "house" || s.kind === "lamp" || s.kind === "crates") &&
      s.x >= q.x - 5 &&
      s.x <= q.x + 23 &&
      s.y >= q.y - 3 &&
      s.y <= q.y + 16,
  );
  const work = workplace(t, stop);
  const built = [work];
  for (const s of old) {
    if (s.kind !== "house") continue;
    const x = s.x - q.x,
      y = s.y - q.y;
    if (
      y === 15
        ? x === (t.id % 2 === 0 ? 0 : 16)
        : t.id % 3 === 0
          ? y === 1 && x === -4
          : y === -3 && x === (stop.side === 1 ? 0 : 16)
    )
      built.push(s);
  }

  const cx = q.x + 10,
    cy = q.y + 7;
  const put = (kind: Stand["kind"], look: number, x: number, y: number) => {
    const { w, h, reach } = STAND[kind];
    const left = cx + Math.round(x * 16) / 16 - w / 2;
    const top = cy + Math.round(y * 16) / 16 - h;
    if (world.sites.some((s) => left < s.x + s.w && left + w > s.x && top - reach < s.y + s.h && top + h > s.y)) return;
    built.push({ kind, look, x: left, y: top, w, h });
  };
  const side = stop.side;
  put("stock", work.look, side * 10.65, -1.4);
  put("stock", work.look, side * 14.15, -1.85);
  put("lamp", 0, side * 2.35, -1.7);
  put("lamp", 0, -side * 9.35, 5.7);
  // Broad drifts of trees leave a clear view of the trading floor and a path to the post.
  let n = 513 * t.id;
  const r = () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
  const mixed = stop.trade === "Sawmill" || stop.trade === "Windmill";
  for (const [a, b] of [
    [-13, -8],
    [13, -7],
    [-7, -12],
    [4, -12],
    [16, -3],
    [-15, 8],
    [14, 9],
    [-6, 13],
    [7, 13],
  ] as const) {
    const count = 3 + Math.floor(r() * 6);
    for (let i = 0; i < count; i++) {
      const x = a + (r() - 0.5) * 8,
        y = b + (r() - 0.5) * 5.5;
      if (Math.abs(x) > 17 || Math.abs(y) > 14.75 || Math.abs(y - 2.85) < 3.05 || Math.abs(x) < 2.6) continue;
      if (Math.abs(x) < 9.3 && y > -8.7 && y < 9.5) continue;
      if (traffic.some((p) => Math.abs(p.x - cx - x) < 1.9 && Math.abs(p.y - cy - y) < 2)) continue;
      if (
        built.some(
          (s) =>
            Math.abs(s.x + s.w / 2 - cx - x) < (s.kind === "grove" ? 1.5 : s.w / 2 + 1.15) &&
            Math.abs(s.y + s.h - cy - y) < (s.kind === "grove" ? 1.7 : 3),
        )
      )
        continue;
      if (i % 4 === 2) put("stock", 6 + Math.floor(r() * 3), x, y);
      else put("grove", Math.floor(r() * 4) + (mixed ? 2 : 0), x, y);
    }
  }
  return { old, built };
}

/** Centres and the side of each loading bay. The capital, with its own paving, is marked with a zero. */
export function stopsFor(towns: readonly Town[]): Int16Array {
  return Int16Array.from(
    towns.flatMap((t) => {
      if (
        t.kind === "capital" &&
        t.square.x + t.square.w / 2 === REDWOOD.x &&
        t.square.y + t.square.h / 2 === REDWOOD.y
      )
        return [REDWOOD.x, REDWOOD.y, 0];
      const stop = stopAt(t);
      return stop ? [t.square.x + 10, t.square.y + 7, stop.side] : [];
    }),
  );
}

/** Wear runs up to the doors, passing into grass at the corners, not a paved rectangle.
 * The cart routes, gates, sites and water stay put.
 */
export function wearAtStops(ground: Uint8Array, sites: Uint8Array, stops: Int16Array): void {
  if (ground.length !== SIZE * SIZE) return;
  for (let i = 0; i < stops.length; i += 3) {
    const x = stops[i] ?? 0,
      y = stops[i + 1] ?? 0,
      side = stops[i + 2] ?? 1;
    const width = side ? 23 : 27,
      height = side ? 19 : 22;
    for (let v = -height; v <= height; v++)
      for (let u = -width; u <= width; u++) {
        const n = (y + v) * SIZE + x + u;
        const k = (ground[n] ?? 0) & 15;
        if (sites[n]) continue;
        const square = side && u >= -10 && u < 10 && v >= -7 && v < 7;
        if (!square) {
          if (k !== 5) continue;
          // Old single-file garden paths once met the row of nine doors.
          const spur = !side
            ? (v === -11 && Math.abs(u) <= 14) ||
              (v >= 13 && v <= 19 && [-13, -9, 7, 11].includes(u)) ||
              (u === -17 && v >= -3 && v < 4) ||
              (v === -8 && u >= -24 && u <= -19) ||
              (u === 14 && (v === -8 || v === -4))
            : (v === -8 && Math.abs(u) <= 10) ||
              (v >= 10 && v <= 15 && (u === -9 || u === 7)) ||
              (v < 0 && v >= -5 && (u === -13 || u === 12));
          const edge = Math.sin(0.37 * u - 0.62 * v + x) + 0.6 * Math.cos(0.53 * u + 0.2 * v + y);
          ground[n] = spur ? VERGE : edge < -0.3 ? PAVEMENT : SETTS;
          continue;
        }
        if (k !== 3 && k !== 12) continue;
        const a = (u + 0.5) * side,
          b = v + 0.5;
        const wobble = 0.53 * Math.sin(a * 0.84 + y) + 0.28 * Math.cos(b * 1.35 + x);
        const track = Math.abs(b - 2.85 + wobble * 0.46) - 1.4;
        const fork = Math.abs(a - (2.85 - b) * 0.84 - 0.5 * wobble) - 1.32;
        const south = Math.abs(a - wobble * 0.65) - 1.24;
        const arc = Math.hypot((a - 4.9) * 0.74, b + 1.6) + wobble - 3.1;
        const trail = Math.abs(b * 0.64 - a * 0.7 - 2.47 - wobble) - 0.85;
        const d = Math.min(track, b > 2 ? south : Math.min(fork, arc, trail));
        ground[n] = d < -0.66 ? SETTS : d < 0.22 ? PAVEMENT : VERGE;
      }
  }
}
