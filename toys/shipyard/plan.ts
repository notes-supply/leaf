export const W = 16, H = 10, limit = 100
export type Point = { x: number; y: number }
export type Room = Point & { w: number; h: number }
export type Part = Point & { id: number; k: Kind }
export type Feed = 'power' | 'heat' | 'shells'
export type Line = { a: number; b: number; feed: Feed }
export type Plan = { rooms: Room[]; parts: Part[]; lines: Line[] }
export type Door = Point & { a: number; b: number; vertical: boolean }

export const colour = {
  power: '#ffce54', heat: '#ff765d', shells: '#55dfc8',
  drive: '#74caff', crew: '#dcadff', steel: '#bfd2de'
}

const fitting = (name: string, cost: number, mass: number, draw: number, tint: keyof typeof colour, info: string) =>
  ({ name, cost, mass, draw, ink: colour[tint], info })

export const kit = {
  core: fitting('Reactor', 12, 8, 0, 'power', 'Makes 14 power/s. Hot and easy to spot, even at idle.'),
  motor: fitting('Drive', 9, 6, 3, 'drive', 'Pushes the ship forward. Lighter hulls close faster.'),
  dart: fitting('Repeater', 9, 4, 3, 'shells', 'Fast, wide aim. Draws 3 power/s to cycle. Needs cooling.'),
  cell: fitting('Battery', 7, 5, 0, 'power', '95 stored power. Silent until empty. Wire a source to refill.'),
  jet: fitting('Turn jet', 6, 3, 2, 'drive', 'Turns and slides across enemy fire. Works best with a drive.'),
  cannon: fitting('Cannon', 14, 9, 4, 'shells', 'Slow, narrow aim. Punches deep. Carries two shells.'),
  shield: fitting('Shield', 12, 6, 5, 'power', 'Burns 5 power/s to catch incoming fire. Converts hits to heat.'),
  fin: fitting('Radiator', 5, 3, 0, 'heat', 'Sheds 8 heat/s into space. Connect a hot part to it.'),
  tank: fitting('Heat sink', 4, 4, 0, 'heat', 'Holds 120 heat without radiating. Feed a boiler or radiator later.'),
  boiler: fitting('Boiler', 8, 6, 0, 'heat', 'Turns 4 heat/s into 8 power/s. Wire a hot part in and power out.'),
  press: fitting('Shell press', 7, 6, 3, 'shells', 'Spends 3 power/s to stamp a fresh shell every 1.8 seconds.'),
  store: fitting('Magazine', 4, 4, 0, 'shells', 'Nine spare shells. Run a line to the cannon or send a carrier.'),
  plate: fitting('Armour', 5, 8, 0, 'steel', 'Stops 48 damage along the path of a shot. Place it out front.'),
  scan: fitting('Scanner', 6, 3, 2, 'drive', 'Finds cold ships earlier. Leads moving targets more accurately.'),
  bunk: fitting('Bunks', 4, 3, 0, 'crew', 'Stores emergency air. Crew can work through a breach for longer.')
}
export type Kind = keyof typeof kit
export const kinds = Object.keys(kit) as Kind[]
export const source = (k: Kind) => k === 'core' || k === 'boiler' || k === 'cell'
export const gun = (k: Kind) => k === 'dart' || k === 'cannon'
export const hot = (k: Kind) => k === 'core' || k === 'tank' || kit[k].draw > 0
export const empty = (): Plan => ({ rooms: [], parts: [], lines: [] })
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const mid = (p: Point) => ({ x: p.x + .5, y: p.y + .5 })
export const inside = (p: Point, r: Room) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h
export const roomAt = (d: Plan, p: Point) => d.rooms.findIndex(r => inside(p, r))
export const partAt = (d: Plan, p: Point) => d.parts.find(f => f.x === Math.floor(p.x) && f.y === Math.floor(p.y))
export const byId = (d: Plan, id: number) => d.parts.find(p => p.id === id)!
export const cost = (d: Plan) => d.parts.reduce((n, p) => n + kit[p.k].cost, 0)
export const mass = (d: Plan) => 12 + d.rooms.reduce((n, r) => n + r.w * r.h * .8 + 1, 0) +
  d.parts.reduce((n, p) => n + kit[p.k].mass, 0)

export function bounds(d: Plan) {
  const x = Math.min(...d.rooms.map(r => r.x)), y = Math.min(...d.rooms.map(r => r.y))
  const w = Math.max(...d.rooms.map(r => r.x + r.w)) - x
  const h = Math.max(...d.rooms.map(r => r.y + r.h)) - y
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 }
}

export function doors(d: Plan) {
  const out: Door[] = []
  d.rooms.forEach((r, a) => {
    d.rooms.forEach((s, b) => {
      const x = Math.max(r.x, s.x), y = Math.max(r.y, s.y)
      const w = Math.min(r.x + r.w, s.x + s.w) - x, h = Math.min(r.y + r.h, s.y + s.h) - y
      if (r.x + r.w === s.x && h > 0) out.push({ a, b, x, y: y + Math.floor(h / 2) + .5, vertical: true })
      if (r.y + r.h === s.y && w > 0) out.push({ a, b, y, x: x + Math.floor(w / 2) + .5, vertical: false })
    })
  })
  return out
}

export function connected(d: Plan) {
  if (!d.rooms.length) return false
  const links = doors(d), found = new Set([0])
  for (const i of found) for (const { a, b } of links) {
    if (i === a) found.add(b)
    if (i === b) found.add(a)
  }
  return found.size === d.rooms.length
}

export function valid(d: Plan) {
  return d.rooms.every((r, i) =>
    r.w >= 1 && r.h >= 1 && r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H &&
    !d.rooms.some((s, j) => j < i && r.x < s.x + s.w && s.x < r.x + r.w && r.y < s.y + s.h && s.y < r.y + r.h)
  ) && d.parts.every(p => roomAt(d, p) >= 0 && partAt(d, p) === p) && cost(d) <= limit
}

export function changeRoom(d: Plan, i: number, next: Room, move: boolean) {
  const copy = structuredClone(d)
  if (move) for (const p of copy.parts) if (inside(p, d.rooms[i])) {
    p.x += next.x - d.rooms[i].x
    p.y += next.y - d.rooms[i].y
  }
  copy.rooms[i] = next
  return copy
}

export function remove(d: Plan, ids: number[]) {
  d.parts = d.parts.filter(p => !ids.includes(p.id))
  d.lines = d.lines.filter(l => !ids.includes(l.a) && !ids.includes(l.b))
}

export function add(d: Plan, k: Kind, p: Point) {
  const part = { id: 1 + Math.max(0, ...d.parts.map(f => f.id)), k, x: p.x, y: p.y }
  d.parts.push(part)
  return part
}

function output(a: Kind, b: Kind): Feed | undefined {
  if (source(a) && (kit[b].draw || (b === 'cell' && a !== 'cell'))) return 'power'
  if (hot(a) && (b === 'fin' || b === 'boiler' || (b === 'tank' && a !== 'tank'))) return 'heat'
  if ((a === 'store' || a === 'press') && b === 'cannon') return 'shells'
}

export function link(a: Part, b: Part): Line | undefined {
  const ab = output(a.k, b.k), ba = output(b.k, a.k)
  if (ab) return { a: a.id, b: b.id, feed: ab }
  if (ba) return { a: b.id, b: a.id, feed: ba }
}

export const sameSocket = (l: Line, s: Line) => s.feed === l.feed && (s.feed === 'heat' ? s.a === l.a : s.b === l.b)
export function wire(d: Plan, l: Line) {
  const exists = d.lines.some(s => s.a === l.a && s.b === l.b && s.feed === l.feed)
  d.lines = d.lines.filter(s => !sameSocket(s, l))
  if (!exists) d.lines.push(l)
}

export function routeAll(d: Plan, added?: Part) {
  for (const feed of ['power', 'shells', 'heat'] as const) {
    for (const p of d.parts) {
      const rev = feed === 'heat'
      if (d.lines.some(l => l.feed === feed && (rev ? l.a : l.b) === p.id)) continue
      const candidates = d.parts.filter(q => (!added || added.id === p.id || added.id === q.id) && (rev ? output(p.k, q.k) : output(q.k, p.k)) === feed)
      const weight = (q: Part) => dist(p, q) + d.lines.filter(l =>
        l.feed === feed && (rev ? l.b : l.a) === q.id).length * 2 + (q.k === 'boiler' && feed === 'power' ? 2 : 0)
      const q = candidates.sort((a, b) => weight(a) - weight(b))[0]
      if (q) d.lines.push({ a: rev ? p.id : q.id, b: rev ? q.id : p.id, feed })
    }
  }
}

export function route(d: Plan, l: Line) {
  const a = byId(d, l.a), b = byId(d, l.b)
  const start = a.y * W + a.x, end = b.y * W + b.x
  const paths = new Int16Array(W * H).fill(-1)
  const queue = [start]
  paths[start] = start
  for (const i of queue) {
    if (i === end) break
    const x = i % W, y = Math.floor(i / W)
    const dirs = Math.abs(x - b.x) > Math.abs(y - b.y) ? [1,-1,W,-W] : [W,-W,1,-1]
    for (const delta of dirs) {
      const n = i + delta, nx = n % W
      if (paths[n] !== -1 || Math.abs(nx - x) > 1 || roomAt(d, { x: nx, y: Math.floor(n / W) }) < 0) continue
      paths[n] = i
      queue.push(n)
    }
  }
  if (paths[end] === -1) return []
  const points = []
  for (let i = end; ; i = paths[i]) {
    points.push({ x: i % W + .5, y: Math.floor(i / W) + .5 })
    if (i === start) break
  }
  return points.reverse()
}

export function load(d: Plan, p: Part) {
  return d.lines.filter(l => l.feed === 'power' && l.a === p.id).reduce((a,l) => a + kit[byId(d,l.b).k].draw, 0)
}

export function notes(d: Plan) {
  const n = (k: Kind) => d.parts.filter(p => p.k === k).length
  const draw = d.parts.reduce((v, p) => v + kit[p.k].draw, 0)
  const steady = 14 * n('core'), thermal = 8 * n('boiler')
  const supply = steady + thermal
  const overloaded = d.parts.filter(p => p.k === 'core').some(p => load(d,p) > 14)
  const fault = !d.rooms.length ? 'Drag across the grid to draw a room.'
    : !connected(d) ? 'Join the rooms along a wall.'
    : !d.parts.some(p => source(p.k)) ? 'Fit a reactor or a battery.'
    : !d.parts.some(p => gun(p.k)) ? 'Fit a repeater or a cannon to fire.'
    : !n('motor') ? 'Fit a drive to steer.'
    : d.parts.some(p => kit[p.k].draw && !d.lines.some(l => l.b === p.id && l.feed === 'power')) ? 'Some parts have no power line.'
    : overloaded ? 'Reactor overloaded. Drag a battery line to one of its parts.'
    : !n('cell') && supply < draw ? 'Short on power. Add a battery or split the load.'
    : d.parts.some(p => p.k === 'cannon' && !d.lines.some(l => l.b === p.id && l.feed === 'shells')) ? 'Each cannon starts with just two shells.'
    : d.parts.some(p => gun(p.k) && !d.lines.some(l => l.a === p.id && l.feed === 'heat')) ? 'Hot guns stall. Pipe heat to a radiator or boiler.'
    : ''
  return { supply, steady, thermal, overloaded, draw, fault, charge: n('cell') * 95 }
}
