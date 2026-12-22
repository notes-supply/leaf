import { builds } from './builds'
import { design } from './design'
import { duel, random } from './fight'
import { add, byId, changeRoom, connected, cost, inside, kit, limit, link, partAt, remove, routeAll,
  valid, wire, type Kind, type Plan } from './plan'
import { rivals } from './rivals'

const rng = { seed: 90321 }
const pick = <T>(a: T[]) => a[Math.floor(random(rng) * a.length)]
const options: Kind[] = ['scan','plate','store','bunk','cell','tank','jet','fin','press','dart','motor','shield','boiler']

function variant(stock: Plan) {
  let d = structuredClone(stock)
  const n = 2 + Math.floor(random(rng) * 7)
  for (let i = 0; i < n; i++) {
    const p = pick(d.parts), r = pick(d.rooms), j = d.rooms.indexOf(r)
    const xy = { x: r.x + Math.floor(random(rng) * r.w), y: r.y + Math.floor(random(rng) * r.h) }
    const other = partAt(d, xy)
    const action = random(rng)
    if (action < .52) {
      if (other) { other.x = p.x; other.y = p.y }
      p.x = xy.x; p.y = xy.y
    } else if (action < .73) {
      const k = pick(options)
      if (!other && cost(d) + kit[k].cost <= limit) add(d, k, xy)
      else if (['plate','store','bunk','press','fin','tank','scan'].includes(p.k) && cost(d) - kit[p.k].cost + kit[k].cost <= limit) {
        remove(d,[p.id]); add(d,k,p)
      }
    } else if (action < .87) {
      const next = { ...r }
      const axis = pick<'x'|'y'>(['x','y'])
      const size = axis === 'x' ? 'w' : 'h'
      next[axis] += pick([-1,1])
      const move = random(rng) < .5
      if (!move) next[size]++
      const candidate = changeRoom(d,j,next,move)
      if (valid(candidate) && connected(candidate) && (move || d.parts.filter(p => inside(p, r)).every(p => inside(p,next)))) d = candidate
    } else {
      const links = d.parts.map(q => link(p,q)).filter(l => !!l)
      if (links.length) wire(d,pick(links))
    }
  }
  routeAll(d)
  if (!connected(d) || !valid(d)) throw Error('Invalid entrant')
  return d
}

function shape(d: Plan) {
  const part = (id: number) => {
    const p = byId(d,id)
    return [p.k,p.x,p.y]
  }
  return JSON.stringify([d.rooms.map(r=>[r.x,r.y,r.w,r.h]).sort(), d.parts.map(f=>part(f.id)).sort(),
    d.lines.map(l=>[l.feed,part(l.a),part(l.b)]).sort()])
}

const stock = process.argv.includes('--stock')
const size = stock ? 1 : 80, rounds = stock ? 64 : process.argv.includes('--full') ? size : 4
const fleets = rivals.map((r,i) => {
  const bases = stock ? [r.plan] : [r.plan,design(builds[[1,0,2,3][i]])]
  const designs = [...bases], seen = new Set(designs.map(shape))
  if (!bases.every(d=>valid(d)&&connected(d))) throw Error('Bad hull for '+r.name)
  while (designs.length < size) {
    const d = variant(bases[designs.length % bases.length])
    const key = shape(d)
    if (seen.has(key)) continue
    seen.add(key); designs.push(d)
  }
  return designs
})
if (new Set(fleets.flat().map(shape)).size !== size*fleets.length) throw Error('Repeated design')
const scores = fleets.map(() => fleets.map(() => 0))
let played = 0, draws = 0, seconds = 0, shells = 0, landed = 0
for (let i = 0; i < fleets.length; i++) for (let j = i + 1; j < fleets.length; j++) {
  for (let r = 0; r < rounds; r++) for (let k = 0; k < size; k++) {
    const a = fleets[i][k], b = fleets[j][(k + r * 17 + 3*j) % size]
    const seed = Math.floor(random(rng) * 4294967296)
    for (const flip of [false,true]) {
      const game = flip ? duel(b,a,seed) : duel(a,b,seed)
      const result = game.winner === -1 ? .5 : Number(game.winner === Number(flip))
      scores[i][j] += result
      scores[j][i] += 1 - result
      played++; seconds += game.t
      if (result === .5) draws++
      for (const ship of game.sides) { shells += ship.shots; landed += ship.hits }
    }
  }
}
const pct = (n: number) => +(100 * n / (2 * size * rounds)).toFixed(1)
console.table(scores.map((s,i) => ({
  ship: rivals[i].name, ...Object.fromEntries(s.map((v,j) => [rivals[j].name, i === j ? '-' : pct(v)])),
  overall: pct(s.reduce((a,b) => a+b, 0) / (fleets.length - 1))
})))
console.log({ designs: size*fleets.length, played, draws, meanSeconds: +(seconds/played).toFixed(1), accuracy: +(landed/shells).toFixed(3) })
