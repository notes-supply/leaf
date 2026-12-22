import { test, expect } from 'bun:test'
import { add, byId, changeRoom, connected, doors, empty, inside, link, mid, partAt, remove, roomAt, route, routeAll, valid, wire } from './plan'
import { battle, duel, local, order, tick, world } from './fight'
import { builds } from './builds'
import { design } from './design'
import { rivals } from './rivals'

test('all rival hulls obey the same limits, doors and routing as player hulls', () => {
  for (const d of [...rivals.map(r=>r.plan), ...builds.map(design)]) {
    expect(valid(d) && connected(d)).toBe(true)
    for (const l of d.lines) {
      expect(link(byId(d,l.a),byId(d,l.b))).toEqual(l)
      const path = route(d,l)
      expect(path[0]).toEqual(mid(byId(d,l.a)))
      expect(path.at(-1)).toEqual(mid(byId(d,l.b)))
      expect(path.every(p=>roomAt(d,p) !== -1)).toBe(true)
    }
  }
})

test('rooms meet along walls and can move with their contents without losing lines', () => {
  const d = empty()
  d.rooms = [{x:2,y:3,w:2,h:2},{x:4,y:5,w:3,h:3}]
  const a = add(d,'core',{x:2,y:3}), b = add(d,'motor',{x:5,y:6})
  wire(d,link(a,b)!)
  expect(connected(d)).toBe(false)
  expect(route(d,d.lines[0])).toEqual([])
  const next = changeRoom(d,1,{x:4,y:4,w:3,h:3},true)
  expect(connected(next)).toBe(true)
  expect(doors(next)).toHaveLength(1)
  expect(byId(next,b.id).y).toBe(5)
  expect(route(next,d.lines[0]).length).toBeGreaterThan(0)
  expect(valid(changeRoom(next,1,{x:4,y:4,w:1,h:1},false))).toBe(false)
  expect(valid(changeRoom(next,1,{x:3,y:4,w:4,h:3},true))).toBe(false)
  expect(b.y).toBe(6)
})

test('drag direction picks heat out or power in, and intentionally cut lines stay cut', () => {
  const d = empty()
  d.rooms = [{x:3,y:2,w:5,h:1}]
  const gun = add(d,'dart',{x:3,y:2}), boiler = add(d,'boiler',{x:6,y:2})
  const heat = link(gun,boiler)!, power = link(boiler,gun)!
  expect(heat.feed).toBe('heat')
  expect(power.feed).toBe('power')
  wire(d,power); wire(d,heat); wire(d,power)
  routeAll(d,add(d,'motor',{x:7,y:2}))
  expect(d.lines.some(l=>l.b===gun.id)).toBe(false)
  expect(d.lines.some(l=>l.a===gun.id)).toBe(true)
  remove(d,[boiler.id])
  expect(d.lines).toEqual([])
})

test('a boiler can start a shield from waste heat and a cut return stops the charge', () => {
  const d = empty()
  d.rooms = [{x:3,y:3,w:3,h:1}]
  const core = add(d,'core',{x:3,y:3}), boiler = add(d,'boiler',{x:4,y:3}), shield = add(d,'shield',{x:5,y:3})
  wire(d,link(core,boiler)!); wire(d,link(boiler,shield)!)
  const m = battle(d,d)
  const [a,b] = m.sides
  b.lines[0].cut = mid(core)
  for (let i=0;i<10;i++) tick(m)
  expect(a.shield).toBeGreaterThan(0)
  expect(b.shield).toBe(0)
  expect(b.parts[0].heat).toBeGreaterThan(a.parts[0].heat)
  for (let i=0;i<12;i++) tick(m)
  expect(b.lines[0].cut).toBeNull()
  expect(b.shield).toBeGreaterThan(0)
})

test('a breach vents only its own room and crew can take a door to seal it', () => {
  const d = empty()
  d.rooms = [{x:2,y:4,w:2,h:2},{x:4,y:4,w:2,h:2}]
  add(d,'core',{x:2,y:4})
  const m = battle(d,d), s = m.sides[0]
  const hole = {x:4.5,y:4.5,room:1,open:true,wear:15,wall:{x:4.5,y:4},nx:0,ny:-1}
  s.holes.push(hole)
  order(s.crew[0],'Mend',hole)
  for (let i=0;i<20;i++) tick(m)
  expect(s.air[1]).toBeLessThan(1)
  expect(s.air[0]).toBe(1)
  expect(inside(s.crew[0],d.rooms[1])).toBe(true)
  while (m.winner === null) tick(m)
  expect(hole.open).toBe(false)
  expect(s.air[1]).toBeGreaterThan(0)
})

test('one shot has a different outcome after moving the exposed battery, with no change in cost', () => {
  const a = design(builds[1]), z = rivals[3].plan
  const original = structuredClone(a)
  const first = duel(a,z,41)
  expect(first.winner).toBe(1)
  const hit = first.sides[0].scars[0]
  expect(partAt(a,hit)?.k).toBe('cell')
  expect(a).toEqual(original)
  expect(duel(a,z,41)).toEqual(first)
  Object.assign(partAt(a,hit)!,{x:5,y:4})
  expect(duel(a,z,41).winner).toBe(0)
})

test('hull coordinates keep pointing at the same part after turning and moving', () => {
  const m = battle(rivals[0].plan,rivals[3].plan)
  const s = m.sides[0], p = mid(s.parts[2])
  s.waypoint = {x:0,y:-16}
  for (let i=0;i<10;i++) tick(m)
  expect(s.y).toBeLessThan(0)
  const round = local(s,world(s,p))
  expect(round.x).toBeCloseTo(p.x)
  expect(round.y).toBeCloseTo(p.y)
})
