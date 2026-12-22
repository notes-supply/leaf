import { add, empty, link, partAt, routeAll, wire } from './plan'
import type { Build } from './builds'

export const design = (build: Build) => {
  const d = empty()
  d.rooms = build.rooms
  for (const [k,x,y] of build.parts) { routeAll(d,add(d,k,{x,y})) }
  for (const [x,y,a,b] of build.lines) {
    const l = link(partAt(d,{x,y})!,partAt(d,{x:a,y:b})!)!
    wire(d,l)
  }
  return d
}
