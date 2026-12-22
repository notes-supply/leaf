import { bounds, colour, doors, kit, mid, route, type Feed, type Kind, type Plan, type Point, type Room } from './plan'
import { type Hull, type Scar } from './fight'

export const navy = '#102b42', white = '#f2faf8', gold = '#ffce54', red = '#ff775c', sea = '#56e5c4'
export type Pen = CanvasRenderingContext2D
const shapes: Record<Kind, string[]> = {
  core: ['M15 4H33L44 15V33L33 44H15L4 33V15Z', 'M17 10H31L38 17V31L31 38H17L10 31V17Z',
    'M26 8L13 26H23L20 40L35 20H25Z'],
  motor: ['M5 10H16V38H5L9 24Z M15 8H31L43 17V31L31 40H15Z', 'M19 14H29L37 20V28L29 34H19Z',
    'M5 15H12V20H6Z M5 28H12V33H4Z M22 20H31V28H22Z'],
  dart: ['M5 12H16L21 8H30V16H44V23H30V28H41V35H28V40H10V33H5Z', 'M8 16H24V31H8Z M28 16H35V22H28Z M28 29H35V34H28Z',
    'M12 19H17V28H12Z M20 19H24V28H20Z'],
  cell: ['M6 10H38V17H44V31H38V38H6Z','M11 15H17V33H11Z M21 15H27V33H21Z M31 15H34V33H31Z','M38 20H43V28H38Z'],
  jet: ['M7 11H25L37 23V41H21V29L18 26H7Z M28 5H43V20Z','M11 15H23L33 25V36H26V27L20 21H11Z','M4 10H10V27H4Z M20 37H38V43H20Z'],
  cannon: ['M6 7H24L33 17H44V31H33L24 41H6Z', 'M12 13H21L28 21H37V27H28L21 35H12Z M38 15H45V33H38Z',
    'M6 18H15V30H6Z M20 16H24V32H20Z'],
  shield: ['M24 3L43 10V21Q41 35 24 45Q7 35 5 21V10Z','M24 10L37 15V21Q34 32 24 37Q14 32 11 21V15Z',
    'M24 14L32 18V22L24 31Z'],
  fin: ['M4 10H44V38H4Z','M9 5H15V43H9Z M21 5H27V43H21Z M33 5H39V43H33Z',
    'M9 10H15V16H9Z M21 10H27V16H21Z M33 10H39V16H33Z'],
  tank: ['M11 9Q13 4 24 4Q35 4 37 9V39Q35 44 24 44Q13 44 11 39Z','M8 12H40V17H8Z M8 31H40V36H8Z','M21 19H27V29H21Z'],
  boiler: ['M7 11H14V5H21V11H33V5H40V16H43V37H35V42H13V37H5V16H7Z',
    'M11 16H37V33H11Z','M25 14L16 26H23L22 35L33 22H26Z'],
  press: ['M5 6H42V15H29V22H20V15H14V34H20V29H36V34H43V42H5Z',
    'M18 18H32V24H18Z M5 6H13V15H5Z','M22 30V27H35L40 30L35 33H22Z'],
  store: ['M6 11H42V40H6Z M4 7H44V14H4Z','M11 18H37V35H11Z',
    'M14 31V23L16 20L19 23V31Z M22 31V23L24 20L27 23V31Z M30 31V23L32 20L35 23V31Z'],
  plate: ['M6 10L28 4L42 11V37L20 44L6 36Z','M6 10L20 17L42 11V37L20 44V17Z',
    'M24 20L38 16V20L24 24Z M24 28L38 24V28L24 32Z'],
  scan: ['M6 8L39 35Q25 44 13 34Q2 25 6 8Z M21 34H28V40H36V44H13V40H21Z',
    'M18 22L30 10L34 14L22 26Z M29 5L39 7L42 15L37 16L35 11L28 10Z',
    'M23 13L28 11L32 16L29 20L24 19Z'],
  bunk: ['M5 6H11V12H37V6H43V43H37V37H11V43H5Z','M11 12H37V20H11Z M11 28H37V36H11Z',
    'M11 11H19V18H11Z M11 27H19V34H11Z']
}

const tools = {
  logo: 'M1 4H13L23 12L13 20H1L6 14H12L15 12L12 10H6Z M1 10H4L6 12L4 14H1Z',
  room: 'M2 3H21V9H18V6H5V18H11V21H2Z M17 11H20V15H24V18H20V22H17V18H13V15H17Z',
  move: 'M12 1L17 6H13.5V10.5H18V7L23 12L18 17V13.5H13.5V18H17L12 23L7 18H10.5V13.5H6V17L1 12L6 7V10.5H10.5V6H7Z',
  line: 'M2 2H10V5H16V14H22V22H14V19H11V16H14V8H10V10H2Z',
  erase: 'M2 13L13 2L22 11L13 20H22V22H9L2 15Z M5 14L10 19L14 15L9 10Z',
  undo: 'M2 9L10 2V7H14Q22 7 22 15V20H19V15Q19 10 14 10H10V16Z',
  redo: 'M22 9L14 2V7H10Q2 7 2 15V20H5V15Q5 10 10 10H14V16Z',
  clear: 'M8 2H16V4H22V7H2V4H8Z M4 9H20L18 22H6Z M8 11V19H10V11Z M14 11V19H16V11Z',
  on: 'M2 9H6L12 4V20L6 15H2Z M14 8Q18 12 14 16L16 18Q22 12 16 6Z M17 5Q24 12 17 19L19 21Q28 12 19 3Z',
  off: 'M2 9H6L12 4V20L6 15H2Z M15 7L18 10L21 7L23 9L20 12L23 15L21 17L18 14L15 17L13 15L16 12L13 9Z',
  play: 'M5 2L21 12L5 22Z', pause: 'M5 3H10V21H5Z M14 3H19V21H14Z',
  back: 'M1 12L11 2L14 5L9 10H23V14H9L14 19L11 22Z',
  look: 'M1 12Q12 -4 23 12Q12 28 1 12Z M5 12Q12 22 19 12Q12 2 5 12Z M9 12A3 3 0 1 1 15 12A3 3 0 1 1 9 12Z',
  alloy: 'M2 8L13 3L22 7L11 12Z M2 10L11 14L22 9V13L11 18L2 14Z M2 16L11 20L22 15V18L11 23L2 19Z',
  tick: 'M2 12L5 9L10 14L19 4L22 7L10 20Z',
  cross: 'M4 6L6 4L12 10L18 4L20 6L14 12L20 18L18 20L12 14L6 20L4 18L10 12Z'
}

export function icon(name: keyof typeof tools) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd"><path d="${tools[name]}"/></svg>`
}

const paths = new Map<string, Path2D>()
function path(s: string) {
  let p = paths.get(s)
  if (!p) { p = new Path2D(s); paths.set(s, p) }
  return p
}

export function symbol(g: Pen, k: Kind, x: number, y: number, width: number) {
  const size = width / 48, colors = [kit[k].ink, navy, k === 'boiler' ? gold : white]
  g.save(); g.translate(x, y); g.scale(size,size)
  g.lineJoin = 'round'; g.strokeStyle = navy
  shapes[k].forEach((shape, i) => {
    g.lineWidth = i === 0 ? 3 : 1.7
    g.fillStyle = colors[i]
    g.fill(path(shape)); g.stroke(path(shape))
  })
  g.restore()
}

export function rect(g: Pen, x: number, y: number, w: number, h: number, fill: string) {
  g.fillStyle = fill; g.fillRect(x,y,w,h)
}

export function stroke(g: Pen, points: Point[], colour: string, width: number) {
  if (points.length < 2) return
  g.beginPath(); g.strokeStyle = colour; g.lineWidth = width; g.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length; i++) g.lineTo(points[i].x,points[i].y)
  g.stroke()
}

export function disc(g: Pen, x: number, y: number, r: number, fill: string) {
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill()
}

export function label(g: Pen, text: string, x: number, y: number, size: number, ink = white, align: CanvasTextAlign = 'center') {
  g.font = `bold ${size}px "Adwaita Sans",Arial,sans-serif`
  g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = ink; g.fillText(text,x,y)
}

export function crosshair(g: Pen, at: Point, size: number, ink: string) {
  g.save(); g.translate(at.x, at.y)
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI/2)
    rect(g,-size,-size,size*.58,size*.14,ink); rect(g,-size,-size,size*.14,size*.58,ink)
  }
  g.restore()
}

export function fit(c: HTMLCanvasElement) {
  const px = Math.min(2, window.devicePixelRatio || 1)
  const w = c.clientWidth, h = c.clientHeight
  const g = c.getContext('2d')!
  if (c.width !== Math.round(w * px) || c.height !== Math.round(h * px)) {
    c.width = Math.round(w * px); c.height = Math.round(h * px)
  }
  g.setTransform(px,0,0,px,0,0)
  g.clearRect(0,0,w,h)
  return { g,w,h }
}

const wiring = new WeakMap<Plan,Point[][]>()

function deck(g: Pen, r: Room, edge: string, air: number, detail: boolean) {
  const { x,y,w,h } = r
  rect(g,x,y,w,h,navy)
  rect(g,x+.028,y+.028,w-.056,h-.056,edge)
  rect(g,x+.105,y+.105,w-.21,h-.21,navy)
  rect(g,x+.145,y+.145,w-.29,h-.29,air < .55 ? '#a67478' : '#7695a7')
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = i + x, b = j + y, even = (i+j) % 2 === 0
    const l = i ? .014 : .15, t = j ? .014 : .15
    rect(g,a+l,b+t,1-l-(i===w-1?.15:.014),1-t-(j===h-1?.15:.014),air < .55 ? '#f39986' : even ? '#c1d5dc' : '#b5cdd7')
    if (detail) {
      rect(g,a+.22,b+.22,.055,.055,'#809dae'); rect(g,a+.73,b+.73,.055,.055,'#809dae')
      if (!j) rect(g,a+.35,b+.044,.3,.04,navy)
      if (j === h-1) rect(g,a+.35,b+.925,.3,.04,navy)
      if (!i) rect(g,a+.044,b+.35,.04,.3,navy)
      if (i === w-1) rect(g,a+.925,b+.35,.04,.3,navy)
    }
  }
}

export function conduit(g: Pen, points: Point[], feed: Feed, time: number, active = true, bright = false) {
  if (!points.length) return
  const offset = feed === 'power' ? -.105 : feed === 'heat' ? .105 : 0
  g.save(); g.translate(offset,offset)
  g.lineJoin = g.lineCap = 'round'
  stroke(g,points,navy,bright ? .23 : .135)
  stroke(g,points,active ? colour[feed] : '#7395a1',bright ? .15 : .082)
  if (active) {
    g.setLineDash([.045,.52]); g.lineDashOffset = -time * .62
    stroke(g,points,white,.065)
  }
  g.restore()
}

type View = { s?: Hull; wires?: boolean; tiny?: boolean; scar?: Scar; time?: number; highlight?: number; edge?: string; hints?: boolean }

export function drawShip(g: Pen, d: Plan, view: View = {}) {
  const { s, tiny, wires, scar, highlight, time = 0, edge = white } = view
  g.save()
  for (const r of d.rooms) rect(g,r.x-.03,r.y+.08,r.w+.06,r.h+.06,'#0a2133')
  d.rooms.forEach((r,i) => deck(g,r,edge,s?.air[i] ?? 1,!tiny))
  for (const door of s?.doors ?? doors(d)) {
    g.save(); g.translate(door.x,door.y)
    if (!door.vertical) g.rotate(Math.PI/2)
    rect(g,-.195,-.32,.39,.64,navy)
    rect(g,-.2,-.25,.4,.5,'#ffcc58')
    rect(g,-.03,-.25,.06,.5,navy)
    g.restore()
  }
  if (wires && !s && !wiring.has(d)) wiring.set(d,d.lines.map(l=>route(d,l)))
  if (wires || s && !tiny) d.lines.forEach((l,i) => {
    const pipe = s?.lines[i]
    const lit = highlight === l.a || highlight === l.b || scar?.pipe && l.a === scar.pipe.a && l.b === scar.pipe.b
    if (highlight && !lit) g.globalAlpha = .26
    conduit(g, pipe ? pipe.path : wiring.get(d)![i],l.feed,time,!pipe || (!pipe.cut && pipe.flow > 0),lit)
    g.globalAlpha = 1
  })
  d.parts.forEach((p,i) => {
    const { x,y,k } = p, unit = s?.parts[i]
    if (s && k === 'motor' && unit!.rate > 0 && !d.rooms.some(r => x-1 >= r.x && x-1 < r.x+r.w && y>=r.y && y<r.y+r.h)) {
      const length = (.72+Math.sin(time*42+i)*.15)*unit!.rate
      g.fillStyle = '#66cfff'; g.beginPath(); g.moveTo(x+.34,y+.28); g.lineTo(x-length,y+.5); g.lineTo(x+.34,y+.72); g.fill()
      rect(g,x-length*.48,y+.43,length*.5+.2,.14,white)
    }
    if (unit && (!unit.hp || unit.down)) g.globalAlpha = .42
    const inset = tiny ? .055 : .077
    symbol(g,k,x+inset,y+inset,1-inset*2)
    g.globalAlpha = 1
    if (unit) {
      if (!unit.hp || unit.down) {
        stroke(g,[{x:x+.18,y:y+.18},{x:x+.82,y:y+.82}],red,.14)
        stroke(g,[{x:x+.18,y:y+.82},{x:x+.82,y:y+.18}],red,.14)
      } else if (unit.heat > 5 && !tiny) {
        rect(g,x+.16,y+.83,.68,.09,navy)
        rect(g,x+.16,y+.83,.68*Math.min(1,unit.heat/(k==='tank'?120:36)),.09,red)
      }
    }
    if (view.hints && kit[k].draw && !d.lines.some(l => l.b === p.id && l.feed === 'power')) {
      disc(g,x+.8,y+.2,.19,navy); label(g,'!',x+.8,y+.2,.32,gold)
    }
    if (highlight === p.id) crosshair(g,mid(p),.52,gold)
  })
  if (s) {
    for (const hole of s.holes) if (hole.open) {
      const {wall,nx,ny} = hole
      disc(g,wall.x,wall.y,.255,red); disc(g,wall.x,wall.y,.175,navy)
      if (s.air[hole.room] > .01) for (let j = 0; j < 3; j++) {
        const d = (time*1.25 + j*.28) % .82
        disc(g,wall.x+d*nx+.09*ny*(j-1),wall.y+d*ny+.09*nx*(j-1),.044,white)
      }
    }
    for (const l of s.lines) if (l.cut) crosshair(g,l.cut,.3,red)
    s.crew.forEach((h,i) => {
      const x = h.x + (i-1)*.19, y = h.y+.25
      disc(g,x,y,.169,navy); disc(g,x,y,.121,[gold,sea,'#efaaff'][i])
      if (!tiny) label(g,String(i+1),x,y,.17,navy)
    })
  }
  if (scar) {
    crosshair(g,scar,.58,navy); crosshair(g,scar,.52,red)
    disc(g,scar.x+.46,scar.y-.48,.26,navy); disc(g,scar.x+.46,scar.y-.48,.21,red)
    label(g,'1',scar.x+.46,scar.y-.48,.29,navy)
  }
  g.restore()
}

export function miniature(c: HTMLCanvasElement,d: Plan,view: View = {}) {
  const {g,w,h} = fit(c), b = bounds(d)
  if (!d.rooms.length || !w || !h) return
  const scale = Math.min(w/(b.w+.9),h/(b.h+.9))
  const x = w/2 - b.cx*scale, y = h/2 - b.cy*scale
  g.translate(x,y); g.scale(scale,scale)
  drawShip(g,d,view)
  return {x,y,scale}
}
