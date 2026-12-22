import { bounds, dist, doors, gun, kit, mass, mid, roomAt, route,
  type Door, type Line, type Part, type Plan, type Point } from './plan'

export const dt = .1, duration = 60
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const angle = (v: number) => Math.atan2(Math.sin(v), Math.cos(v))
export const jobs = ['Mend', 'Carry', 'Guns'] as const
export type Job = typeof jobs[number]
export type Hand = Point & { job: Job; trade: Job; target?: Point; task: string; load: number; work: number; room: number }
export type Unit = Part & {
  room: number; hp: number; max: number; heat: number; energy: number; ammo: number; rate: number
  down: boolean; cycle: number; staffed: number; reserve: number; load: number; cooling: number
}
export type Pipe = Line & { from: Unit; to: Unit; path: Point[]; cut: Point | null; flow: number }
export type Breach = Point & { room: number; open: boolean; wear: number; wall: Point; nx: number; ny: number }
export type Scar = Point & { t: number; text: string; fix: string; pipe?: Pipe }
export type Hull = Point & {
  plan: Plan; box: ReturnType<typeof bounds>; mass: number; radius: number; parts: Unit[]; lines: Pipe[]
  crew: Hand[]; doors: Door[]; air: number[]; holes: Breach[]; scars: Scar[]; hp: number; max: number
  vx: number; vy: number; dir: number; lock: number; signature: number; flash: number; scan: number
  thrust: number; jets: number; shield: number; maxShield: number; hits: number; shots: number
  waypoint?: Point; focus?: Point; orbit: number; lastShot: number; offline: number
}
export type Shot = Point & { vx: number; vy: number; side: number; heavy: boolean; age: number }
export type Burst = Point & { t: number; type: 'hit' | 'shield' | 'plate' | 'fire'; side: number; value: number }
export type Battle = {
  t: number; seed: number; sides: [Hull, Hull]; shots: Shot[]; flashes: Burst[]; winner: number | null; reason: string
}

export function random(b: { seed: number }) {
  b.seed = (Math.imul(b.seed, 1664525) + 1013904223) >>> 0
  return b.seed / 4294967296
}

function launch(d: Plan, side: number, orbit: number): Hull {
  const box = bounds(d)
  const parts: Unit[] = d.parts.map(p => {
    const hp = p.k === 'plate' ? 48 : 22
    return { ...p, room: roomAt(d, p), hp, max: hp, heat: 0, energy: p.k === 'cell' ? 95 : 0,
      ammo: p.k === 'store' ? 9 : p.k === 'cannon' ? 2 : 0, rate: 0, down: false, cycle: 0,
      staffed: 0, reserve: 0, load: 0, cooling: 0 }
  })
  const lines = d.lines.map(l => ({ ...l, from: parts.find(p => p.id === l.a)!, to: parts.find(p => p.id === l.b)!,
    path: route(d, l), cut: null, flow: 0 }))
  const max = 88 + Math.min(20, d.rooms.reduce((v,r) => v + r.w * r.h, 0))
  const crew = jobs.map((job,i) => {
    const pos = parts.find(p => i === 0 ? p.k === 'core' : i === 1 ? p.k === 'store' : gun(p.k)) ?? d.rooms[0]
    return { ...mid(pos), trade: job, job, room: roomAt(d, pos), task: 'Ready', load: 0, work: 0 }
  })
  return { plan: d, box, mass: mass(d), radius: Math.hypot(box.w, box.h) / 2, parts, lines, crew,
    doors: doors(d), air: d.rooms.map(() => 1), holes: [], scars: [], hp: max, max, x: side ? 15 : -15,
    y: 0, vx: 0, vy: 0, dir: side ? Math.PI : 0, lock: 0, signature: 0, flash: 0, scan: 0, thrust: 0,
    jets: 0, shield: 0, maxShield: 0, hits: 0, shots: 0, orbit, lastShot: 0, offline: 0 }
}

export function battle(a: Plan, b: Plan, seed = 41): Battle {
  const rng = { seed }
  const first = random(rng) < .5 ? 1 : -1, second = random(rng) < .5 ? 1 : -1
  return { ...rng, t: 0, sides: [launch(a, 0, first), launch(b, 1, second)], shots: [], flashes: [], winner: null, reason: '' }
}

export function world(s: Hull, p: Point) {
  const x = p.x - s.box.cx, y = p.y - s.box.cy
  const c = Math.cos(s.dir), v = Math.sin(s.dir)
  return { x: s.x + x*c - y*v, y: s.y + x*v + y*c }
}

export function local(s: Hull, p: Point) {
  const x = p.x - s.x, y = p.y - s.y
  const c = Math.cos(s.dir), v = Math.sin(s.dir)
  return { x: s.box.cx + x*c + y*v, y: s.box.cy - x*v + y*c }
}

const live = (p: Unit) => p.hp > 0 && !p.down
const mark = (s: Hull, t: number, p: Point, text: string, fix: string, pipe?: Pipe) => {
  if (s.scars.length < 50) s.scars.push({ x: p.x, y: p.y, t, text, fix, pipe })
}

function systems(s: Hull, t: number) {
  s.flash *= 1 - dt * .86
  s.thrust = s.jets = s.scan = s.maxShield = 0
  s.signature = .14 + s.mass * .001 + s.flash
  let recovery = 0
  for (const p of s.parts) {
    p.staffed = p.load = p.cooling = p.rate = 0
    p.heat = Math.max(0, p.heat - dt * (p.down ? 4 : .7))
    if (p.down && p.heat < 12) p.down = false
    if (p.hp <= 0) continue
    if (p.heat >= 36 && p.k !== 'tank' && !p.down) {
      p.down = true
      mark(s, t, mid(p), kit[p.k].name + ' overheated', 'Drag a heat line from here to a radiator or boiler.')
    }
    if (!live(p)) continue
    if (p.k === 'core') {
      p.energy = 14 * dt
      p.heat += 2.4 * dt
      s.signature += .67
    }
    if (p.k === 'bunk') recovery += .12
    if (p.k === 'fin') p.cooling = 8 * dt
    if (p.k === 'tank') p.cooling = Math.max(0, 120 - p.heat)
    if (p.k === 'boiler') p.cooling = Math.min(4 * dt, (10 - p.energy) / 2)
    s.signature += p.heat * (p.k === 'tank' ? .0003 : .0018)
  }
  for (const l of s.lines) {
    const a = l.from, b = l.to
    l.flow = 0
    if (l.cut || !l.path.length || a.hp <= 0 || !live(b)) continue
    if (l.feed === 'heat') {
      const flow = Math.min(a.heat, b.cooling, 8 * dt)
      a.heat -= flow
      b.cooling -= flow
      l.flow = flow / dt
      if (b.k === 'tank') b.heat += flow
      if (b.k === 'boiler') b.energy += flow * 2
      if (b.k === 'fin') s.signature += flow * .19
    } else if (l.feed === 'power' && live(a)) a.load += kit[b.k].draw
    else if (l.feed === 'shells' && a.ammo && b.ammo < 2) { b.ammo++; a.ammo--; l.flow = 1 }
  }
  for (const p of s.parts) if (p.load) p.rate = Math.min(1, p.energy / (p.load * dt))
  for (const l of s.lines) {
    if (l.feed !== 'power' || l.cut || !l.path.length || !live(l.from) || !live(l.to) || l.to.k === 'cell') continue
    l.to.rate = l.from.rate
    l.flow = kit[l.to.k].draw * l.to.rate
    l.from.energy = Math.max(0, l.from.energy - l.flow * dt)
  }
  for (const l of s.lines) {
    if (l.feed !== 'power' || l.cut || !l.path.length || !live(l.from) || !live(l.to) || l.to.k !== 'cell') continue
    const flow = Math.min(95 - l.to.energy, l.from.energy, 8 * dt)
    l.to.energy += flow
    l.from.energy -= flow
    l.flow = flow / dt
  }
  for (const p of s.parts) {
    if (!live(p)) continue
    if (kit[p.k].draw && p.reserve > 0) {
      const extra = Math.min(1 - p.rate, p.reserve / (kit[p.k].draw * dt))
      p.reserve -= extra * kit[p.k].draw * dt
      p.rate += extra
    }
    switch (p.k) {
      case 'motor': s.thrust += p.rate; p.heat += p.rate * 1.25 * dt; break
      case 'jet': s.jets += p.rate; p.heat += p.rate * 1.05 * dt; break
      case 'scan': s.scan += p.rate; p.heat += p.rate * .85 * dt; break
      case 'shield':
        s.maxShield += 18
        s.shield += 3.3 * p.rate * dt
        p.heat += p.rate * dt
        break
      case 'press':
        if (p.ammo < 3) {
          p.cycle += p.rate * dt
          if (p.cycle >= 1.8) { p.cycle -= 1.8; p.ammo++; p.heat += 3 }
        }
        break
    }
  }
  s.shield = Math.min(s.maxShield, s.shield)
  s.signature += .14 * s.thrust + .06 * s.jets + .12 * s.scan
  for (let i = 0; i < s.air.length; i++) {
    const leak = s.holes.some(h => h.room === i && h.open)
    s.air[i] = clamp(s.air[i] + dt * (leak ? -.24 + recovery : .28), 0, 1)
  }
}

function walk(s: Hull, h: Hand, target: Point, speed: number) {
  const room = roomAt(s.plan, target)
  let next = target
  if (room !== h.room) {
    const seen = new Set([room])
    for (const r of seen) {
      for (const door of s.doors) {
        if (door.a !== r && door.b !== r) continue
        const n = door.a === r ? door.b : door.a
        if (n === h.room) {
          const sign = n === door.a ? 1 : -1
          next = { x: door.x + (door.vertical ? .1 * sign : 0), y: door.y + (door.vertical ? 0 : .1 * sign) }
          break
        }
        seen.add(n)
      }
      if (next !== target) break
    }
  }
  const length = dist(h, next)
  if (length <= speed) {
    h.x = next.x; h.y = next.y
    h.room = roomAt(s.plan, h)
    return next === target
  }
  h.x += (next.x - h.x) / length * speed
  h.y += (next.y - h.y) / length * speed
  return false
}

export function order(h: Hand, job: Job, target?: Point) {
  h.job = job
  h.target = target
  h.work = 0
  h.task = 'Moving'
}

function crew(s: Hull) {
  for (const h of s.crew) {
    const rate = (h.trade === h.job ? 1 : .6) * (.22 + .78 * s.air[h.room])
    const go = (p: Point) => walk(s, h, p, dt * 2.3 * rate)
    const near = (p: Point) => !h.target || dist(h.target, p) < .8
    h.task = 'Ready'
    if (h.job === 'Mend') {
      const line = s.lines.find(l => l.cut && near(l.cut))
      const gap = s.holes.find(l => l.open && near(l))
      const lost = s.parts.find(p => p.hp <= 0 && p.k !== 'plate' && near(mid(p)))
      const dent = s.parts.find(p => p.hp < p.max && p.k !== 'plate' && near(mid(p)))
      const part = lost ?? dent
      const spot = line?.cut ?? gap ?? (part && mid(part))
      if (spot) {
        h.task = line ? 'Splicing' : gap ? 'Sealing' : 'Repairing'
        if (!go(spot)) { h.work = 0; continue }
        h.work += dt * rate
        if (h.work < (line ? 1.6 : gap ? 2.2 : 2.8)) continue
        if (line) line.cut = null
        else if (gap) { gap.open = false; gap.wear = 0 }
        else if (part) part.hp = Math.min(part.max, part.hp + 12)
        h.work = 0
      } else if (h.target) go(h.target)
    }
    if (h.job === 'Guns') {
      const p = s.parts.find(p => live(p) && gun(p.k) && near(mid(p)) && (p.k !== 'cannon' || p.ammo))
      if (!p) { if (h.target) go(h.target); continue }
      h.task = 'Loading'
      if (go(mid(p))) { p.staffed += rate; h.task = kit[p.k].name }
    }
    if (h.job === 'Carry') {
      const dest = s.parts.find(p => live(p) && p.k === 'cannon' && !p.ammo && near(mid(p)))
      const drain = s.parts.find(p => live(p) && kit[p.k].draw && p.rate < .5 && near(mid(p)))
      const ammo = s.parts.find(p => live(p) && (p.k === 'store' || p.k === 'press') && p.ammo > 0)
      const energy = s.parts.find(p => live(p) && (p.k === 'cell' && p.energy >= 6 || p.k === 'core' && p.energy > .1))
      if (h.load === 0 && dest && ammo) {
        h.task = 'Fetching'
        if (go(mid(ammo))) { ammo.ammo--; h.load = 1 }
      } else if (h.load === 1 && dest) {
        h.task = 'Shell'
        if (go(mid(dest))) { dest.ammo++; h.load = 0 }
      } else if (!h.load && drain && energy) {
        h.task = 'Charging'
        if (go(mid(energy))) {
          const charge = Math.min(6 - h.work, energy.energy)
          energy.energy -= charge
          h.work += charge
          if (h.work >= 6) { h.load = 2; h.work = 0 }
        }
      } else if (h.load === 2 && drain) {
        h.task = 'Power'
        if (go(mid(drain))) { drain.reserve += 6; h.load = 0 }
      } else if (h.target) go(h.target)
    }
  }
}

function steer(s: Hull, other: Hull) {
  if (s.waypoint && dist(s, s.waypoint) < 1.4) s.waypoint = undefined
  const aim = s.waypoint ?? other
  const lead = s.waypoint ? 0 : Math.min(1, s.scan) * dist(s, aim) / 30
  const heading = Math.atan2(aim.y + other.vy * lead - s.y, aim.x + other.vx * lead - s.x)
  const turn = (.32 + .36 * s.thrust + 1.45 * s.jets) * 86 / s.mass
  s.dir += clamp(angle(heading - s.dir), -turn * dt, turn * dt)
  const range = s.parts.some(p => p.k === 'dart' && live(p)) ? 11 : 20
  const speed = 5.4 * Math.sqrt(s.thrust) * 86 / s.mass
  const drive = speed * Math.max(0, Math.cos(heading - s.dir)) * (s.waypoint ? 1 : clamp((dist(s, other) - range) / 5, -.6, 1))
  const slide = s.waypoint ? 0 : (.4 * s.thrust + 4.7 * s.jets) * 86 / s.mass * s.orbit
  const c = Math.cos(s.dir), v = Math.sin(s.dir)
  s.vx += (drive*c - slide*v - s.vx) * dt * 2
  s.vy += (drive*v + slide*c - s.vy) * dt * 2
}

function fire(b: Battle, side: number) {
  const s = b.sides[side], enemy = b.sides[1 - side]
  const distance = dist(s, enemy)
  s.lock = Math.min(1, s.lock + dt * (enemy.signature + .4 * s.scan) / (1.3 + .064 * distance))
  let active = false
  for (const p of s.parts) {
    if (!live(p) || !gun(p.k) || !p.rate) continue
    const heavy = p.k === 'cannon'
    if (heavy && !p.ammo) continue
    active = true
    p.cycle = Math.max(0, p.cycle - dt * p.rate * (1 + p.staffed * .35))
    if (p.cycle > 0 || s.lock < 1) continue
    const start = world(s, mid(p)), pace = heavy ? 23 : 38
    const arc = heavy ? .6 : 1.45
    if (Math.abs(angle(Math.atan2(enemy.y - start.y, enemy.x - start.x) - s.dir)) > arc) continue
    const goal = s.focus ?? mid(enemy.parts[Math.floor(random(b) * enemy.parts.length)] ?? enemy.plan.rooms[0])
    const spot = world(enemy, goal)
    const lead = Math.min(.95, (heavy ? .32 : .63) + s.scan * .34) * distance / pace
    const spread = (.28 + distance * (heavy ? .045 : .035)) / (1 + .6*s.scan)
    const dx = spot.x + enemy.vx*lead + (random(b)*2-1)*spread - start.x
    const dy = spot.y + enemy.vy*lead + (random(b)*2-1)*spread - start.y
    const f = pace / (Math.hypot(dx, dy) || 1)
    b.shots.push({ ...start, vx: dx*f, vy: dy*f, age: 0, side, heavy })
    b.flashes.push({ ...start, t: b.t, type: 'fire', side, value: heavy ? 2 : 1 })
    p.cycle = heavy ? 3.15 : .92
    if (heavy) p.ammo--
    p.heat += heavy ? 10 : 4.3
    s.shots++; s.flash += heavy ? 1.65 : .36; s.lastShot = b.t
  }
  s.offline = active ? 0 : s.offline + dt
}

function flight(b: Battle, q: Shot) {
  const side = 1 - q.side, s = b.sides[side]
  const x = q.x, y = q.y
  q.x += q.vx * dt; q.y += q.vy * dt; q.age += dt
  if (dist(s, q) > s.radius + 4) return q.age < 3
  const p = local(s, { x, y }), end = local(s, q)
  const dx = end.x - p.x || 1e-10, dy = end.y - p.y || 1e-10
  let enter = Infinity, room = -1
  for (let i = 0; i < s.plan.rooms.length; i++) {
    const r = s.plan.rooms[i]
    const x0 = (r.x - p.x) / dx, x1 = (r.x + r.w - p.x) / dx
    const y0 = (r.y - p.y) / dy, y1 = (r.y + r.h - p.y) / dy
    const lo = Math.max(0, Math.min(x0, x1), Math.min(y0, y1))
    const hi = Math.min(1, Math.max(x0, x1), Math.max(y0, y1))
    if (lo <= hi && lo < enter) { room = i; enter = lo }
  }
  if (room < 0) return q.age < 3
  const impact = { x: p.x + enter * dx, y: p.y + enter * dy }
  const spark = (type: Burst['type'], value: number) => b.flashes.push({ ...world(s, impact), type, side, t: b.t, value })
  b.sides[q.side].hits++
  let damage = q.heavy ? 23 : 5
  if (s.shield >= .1) {
    const spent = Math.min(damage, s.shield)
    damage -= spent; s.shield -= spent
    for (const f of s.parts) if (f.k === 'shield' && live(f)) f.heat += spent * .55 * 18 / s.maxShield
    spark('shield', spent)
    if (damage < .1) return false
  }
  const len = Math.hypot(dx, dy), vx = dx/len, vy = dy/len
  const depth = q.heavy ? 3.8 : 1.65
  const along = (x: number, y: number) => (x - impact.x) * vx + (y - impact.y) * vy
  const width = (x: number, y: number) => Math.abs((x - impact.x) * vy - (y - impact.y) * vx)
  let hit: Unit | undefined, first = depth
  for (const u of s.parts) {
    if (u.hp <= 0) continue
    const d = along(u.x + .5, u.y + .5)
    if (d >= -.15 && d <= first && width(u.x + .5, u.y + .5) <= (u.k === 'plate' ? .74 : .55)) {
      hit = u; first = d
    }
  }
  if (hit?.k === 'plate') {
    const absorbed = Math.min(damage, hit.hp)
    hit.hp -= absorbed; damage -= absorbed
    spark('plate', absorbed)
    if (!hit.hp) mark(s, b.t, mid(hit), 'Armour shattered', 'Double up here or turn a fresh side into the fire.')
    if (damage < .1) return false
  } else if (hit) {
    hit.hp = Math.max(0, hit.hp - damage)
    if (!hit.hp) mark(s, b.t, mid(hit), kit[hit.k].name + ' wrecked', 'Move it inboard or put armour in the path of the shot.')
  }
  s.hp = Math.max(0, s.hp - damage)
  spark('hit', damage)
  const r = s.plan.rooms[room]
  const cell = {
    x: clamp(Math.floor(impact.x + vx*.01), r.x, r.x+r.w-1) + .5,
    y: clamp(Math.floor(impact.y + vy*.01), r.y, r.y+r.h-1) + .5
  }
  let hole = s.holes.find(h => h.x === cell.x && h.y === cell.y)
  if (!hole) {
    const xWall = Math.min(Math.abs(impact.x - r.x),Math.abs(impact.x - r.x - r.w))
    const yWall = Math.min(Math.abs(impact.y - r.y),Math.abs(impact.y - r.y - r.h))
    const nx = xWall <= yWall ? Math.sign(impact.x - r.x - r.w/2) : 0
    const ny = nx ? 0 : Math.sign(impact.y - r.y - r.h/2)
    const wall = { x: cell.x + nx * .475, y: cell.y + ny * .475 }
    hole = { ...cell, room, wear: 0, open: false, wall, nx, ny }
    s.holes.push(hole)
  }
  hole.wear += damage
  if (!hole.open && hole.wear >= 14) {
    hole.open = true
    mark(s, b.t, hole, 'Hull breached', 'A smaller room contains the leak. Armour stops a direct hit.')
  }
  let pipe: Pipe | undefined, cut: Point | undefined
  let nearest = depth
  for (const l of s.lines) {
    if (l.cut) continue
    for (const at of l.path) {
      const d = along(at.x, at.y)
      if (d < 0 || d > nearest || width(at.x, at.y) > (q.heavy ? .46 : .23)) continue
      nearest = d; pipe = l; cut = at
    }
  }
  if (pipe && cut && damage >= 3) {
    pipe.cut = cut
    const resource = pipe.feed === 'shells' ? 'Shell' : pipe.feed === 'heat' ? 'Heat' : 'Power'
    mark(s, b.t, cut, resource + ' line cut', kit[pipe.from.k].name + ' to ' + kit[pipe.to.k].name.toLowerCase() +
      '. Move one end away from the exposed wall.', pipe)
  }
  return false
}

export function tick(b: Battle) {
  if (b.winner !== null) return
  b.t = Math.round((b.t + dt)*10)/10
  const [a, z] = b.sides
  b.flashes = b.flashes.filter(f => b.t - f.t < .65)
  for (const s of b.sides) { systems(s, b.t); crew(s) }
  steer(a,z); steer(z,a)
  for (const s of b.sides) { s.x += s.vx * dt; s.y += s.vy * dt }
  const d = dist(a, z), overlap = (a.radius + z.radius + 1 - d) / 2
  if (overlap > 0) {
    const dx = (a.x - z.x) / (d || 1) * overlap, dy = (a.y - z.y) / (d || 1) * overlap
    a.x += dx; a.y += dy; z.x -= dx; z.y -= dy
  }
  fire(b,0); fire(b,1)
  b.shots = b.shots.filter(q => flight(b,q))
  if (!a.hp || !z.hp) b.reason = 'Hull lost'
  else if ((a.offline >= 9 || z.offline >= 9) && !b.shots.length) b.reason = 'Guns offline for 9 s'
  else if (b.t >= duration || b.t - Math.max(a.lastShot, z.lastShot) > 14) b.reason = 'Time called'
  if (b.reason) {
    const score = (s: Hull) => s.offline >= 9 ? -1 : s.hp / s.max
    const delta = b.reason === 'Hull lost' ? a.hp - z.hp : score(a) - score(z)
    b.winner = delta === 0 ? -1 : delta > 0 ? 0 : 1
  }
}

export function duel(a: Plan, b: Plan, seed: number) {
  const match = battle(a, b, seed)
  while (match.winner === null) tick(match)
  return match
}
