import rulesUrl from "./rules.wasm?url";

export type Kind =
  | "reactor"
  | "battery"
  | "engine"
  | "helm"
  | "cannon"
  | "long_gun"
  | "burner"
  | "rack"
  | "scatter"
  | "dust"
  | "magazine"
  | "radiator"
  | "water"
  | "cabin"
  | "air";
export type Flow = "power" | "heat" | "charges";
export type Spot = [number, number];
export type Room = { id: number; x: number; y: number; w: number; h: number };
export type Part = { id: number; kind: Kind; x: number; y: number; turn: number };
export type Place = [number, number, number];
export type Line = { a: number; b: number; via?: Spot };
export type Hand = { who: number; post?: number };
export type Range = "close" | "middle" | "far";
export type Aim = "guns" | "power" | "engines" | "crew";
export type Orders = { range: Range; aim: Aim };
export type Design = {
  name: string;
  rooms: Room[];
  plates: Spot[];
  parts: Part[];
  lines: Line[];
  crew: Hand[];
  orders: Orders;
  next: number;
};
export type Edit =
  | { do: "room"; x: number; y: number; w: number; h: number }
  | { do: "reshape"; id: number; x: number; y: number; w: number; h: number }
  | { do: "plate"; cells: Spot[] }
  | { do: "place"; kind: Kind; x: number; y: number; turn: number }
  | { do: "move"; id: number; x: number; y: number; turn: number }
  | { do: "link" | "unlink"; a: number; b: number }
  | { do: "bend"; a: number; b: number; via: Spot | null }
  | { do: "remove_part" | "remove_room"; id: number }
  | { do: "remove_plate"; x: number; y: number }
  | { do: "hire" | "let_go"; who: number }
  | { do: "post"; who: number; part: number | null }
  | { do: "orders"; orders: Orders }
  | { do: "name"; name: string };
export type Wrong =
  | "no_rooms"
  | "no_power"
  | "no_engine"
  | "no_weapon"
  | "no_helm"
  | "loose"
  | "loose_armour"
  | "part_no_power"
  | "part_no_charges"
  | "part_no_cooling"
  | "part_blocked"
  | "too_dear"
  | "short_of_power"
  | "line_lost";
export type Problem = { what: Wrong; part: number | null; room: number | null; stops: boolean };
export type Route = { a: number; b: number; flow: Flow; path: number[] };
export type Door = { a: number; b: number; x: number; y: number; down: boolean };
export type Report = {
  price: number;
  cap: number;
  mass: number;
  push: number;
  makes: number;
  draws: number;
  warms: number;
  sheds: number;
  soaks: number;
  charges: number;
  spends: number;
  beds: number;
  problems: Problem[];
  flies: boolean;
  routes: Route[];
  doors: Door[];
  ahead: number[];
};
export type No =
  | "off_the_board"
  | "no_room_here"
  | "taken"
  | "needs_open_space"
  | "in_the_way"
  | "needs_outside"
  | "one_helm"
  | "nothing_flows"
  | "already_joined"
  | "no_way"
  | "no_beds"
  | "already_hired"
  | "room_in_use"
  | "apart"
  | "missing";
export type Spec = {
  kind: Kind;
  name: string;
  does: string;
  w: number;
  h: number;
  price: number;
  mass: number;
  hp: number;
  makes: number;
  draws: number;
  stores: number;
  warms: number;
  charges: number;
  burns: number;
  reload: number;
  arc: number;
  mount: "anywhere" | "facing_out" | "on_the_skin";
  post: "guns" | "machines" | "flying" | null;
  cooling: boolean;
  weapon: boolean;
};
export type Person = { name: string; guns: number; machines: number; flying: number; look: number; price: number };
export type Shot = "bolt" | "shell" | "missile" | "beam" | "pellet" | "blast" | "heat" | "fire" | "broke" | "rock" | "ship";
export type State = "works" | "broken" | "gone" | "hot" | "no_power" | "no_charges";
export type What =
  | "broken"
  | "gone"
  | "fixed"
  | "too_hot"
  | "cooled"
  | "line_cut"
  | "line_fixed"
  | "blew_up"
  | "fire"
  | "fire_out"
  | "hurt"
  | "down"
  | "broke_off"
  | "quiet"
  | "speaks"
  | "empty"
  | "flat";
export type News = {
  t: number;
  side: 0 | 1;
  what: What;
  part: number | null;
  other: number | null;
  flow: Flow | null;
  state: State | null;
  who: number | null;
  by: Shot | null;
  x: number;
  y: number;
  because: number | null;
};
export type Track = { t: number; side: 0 | 1; kind: Shot; x0: number; y0: number; x1: number; y1: number };
export type Story = { end: "left" | "right" | "nobody" | null; seconds: number; causes: News[][]; tracks: Track[] };
export type Command =
  | { do: "orders"; side: number; orders: Orders }
  | { do: "target"; side: number; part: number | null }
  | { do: "post"; side: number; who: number; part: number | null }
  | { do: "course"; side: number; to: Spot | null }
  | { do: "steer"; side: number; push: Spot }
  | { do: "give_up"; side: number };
export type Checked = { design: Design; report: Report; id?: number };
export type Begin = {
  w: number;
  h: number;
  cap: number;
  parts: Spec[];
  people: Person[];
  stock: Checked[];
  empty: Design;
};

type Exports = {
  memory: WebAssembly.Memory;
  room(n: number): number;
  ask(): number;
  text(): number;
  step(n: number): number;
  view(): number;
  view_len(): number;
};

const { instance } = await WebAssembly.instantiateStreaming(fetch(rulesUrl));
const wasm = instance.exports as unknown as Exports;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function ask<T>(question: object): T {
  const bytes = encoder.encode(JSON.stringify(question));
  const at = wasm.room(bytes.length);
  new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes);
  const n = wasm.ask();
  const said = JSON.parse(decoder.decode(new Uint8Array(wasm.memory.buffer, wasm.text(), n)));
  if (said && typeof said === "object" && "broken" in said) throw new Error(`${said.broken}: ${JSON.stringify(question).slice(0, 300)}`);
  return said as T;
}

export const begin = ask<Begin>({ ask: "begin" });
export const W = begin.w;
export const H = begin.h;
export const spec = Object.fromEntries(begin.parts.map((p) => [p.kind, p])) as Record<Kind, Spec>;
export const people = begin.people;

export const edit = (design: Design, edits: Edit[]) => ask<Checked | { no: No }>({ ask: "edit", design, edits });
export const spots = (design: Design, kind: Kind, ignore: number | null) =>
  ask<{ inside: Place[]; new: Place[] }>({ ask: "spots", design, kind, ignore });
export const startFight = (a: Design, b: Design, seed: number) => void ask({ ask: "fight", a, b, seed });
export const command = (c: Command) => void ask({ ask: "command", command: c });
export const news = (from: number) => ask<News[]>({ ask: "news", from });
export const story = (side: number) => ask<Story>({ ask: "story", side });
export const odds = (a: Design, b: Design, n: number) => ask<number>({ ask: "odds", a, b, n });
export const step = (n: number) => wasm.step(n);

export function view(into: Float32Array): number {
  const at = wasm.view();
  const n = wasm.view_len();
  into.set(new Float32Array(wasm.memory.buffer, at, n));
  return n;
}

export const size = (kind: Kind, turn: number): Spot => (turn % 2 === 1 ? [spec[kind].h, spec[kind].w] : [spec[kind].w, spec[kind].h]);

export const cells = (p: { kind: Kind; x: number; y: number; turn: number }): Spot[] => {
  const [w, h] = size(p.kind, p.turn);
  return Array.from({ length: w * h }, (_, i) => [p.x + (i % w), p.y + Math.floor(i / w)] as Spot);
};

export const TURNS: Spot[] = [
  [1, 0],
  [0, -1],
  [-1, 0],
  [0, 1],
];

export const outward = (p: { kind: Kind; turn: number }): Spot => {
  const [x, y] = TURNS[p.turn % 4];
  return p.kind === "engine" ? [-x, -y] : [x, y];
};
