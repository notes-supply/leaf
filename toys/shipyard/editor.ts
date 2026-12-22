import { W,H, add, colour, byId, changeRoom, connected, cost, dist, empty, gun, inside, kinds, kit, limit, link, load, mass, mid,
  notes, partAt, remove, roomAt, route, routeAll, source, valid, wire, type Kind, type Part, type Plan, type Point, type Room } from './plan'
import { crosshair, disc, drawShip, fit, gold, icon, label, miniature, navy, rect, red, sea, stroke, symbol, white, type Pen } from './art'
import { $, board, button, canvas, cell, keep, point, pressed, put, recall, reduced, sound, toast, transform, type Camera } from './common'
import { type Scar } from './fight'
import { rivals } from './rivals'

const modes = { room: 'Room', move: 'Move', line: 'Line', erase: 'Erase' }
type Tool = keyof typeof modes | Kind
type Drag = {
  id: number; start: Point; target: Point; action: 'new'|'move'|'stretch'|'connect'|'fit'|'erase'|'tray'
  index: number; part?: Part; edges?: string; k?: Kind
}
const plots: Plan[] = recall('plots',[empty(),empty(),empty()])
const history = plots.map(() => ({ past: [] as Plan[], future: [] as Plan[] }))
let bay = recall('bay',0), enemy = recall('enemy',0), auto = recall('auto',true)
let mode: Tool = 'room', study = false, scar: Scar | undefined, drag: Drag | undefined
let hover: Point | undefined, sample: Kind | undefined, preview: Plan | undefined
let cam: Camera = { x: 0, y: 0, scale: 1 }, ready = false
const current = () => plots[bay]
const shown = () => study ? rivals[enemy].plan : current()
const inGrid = (p: Point) => p.x >= 0 && p.y >= 0 && p.x < W && p.y < H
const isPart = (k: Tool): k is Kind => Object.hasOwn(kit,k)
const ghost = { x: 5, y: 3, w: 6, h: 4 }
const copy = () => structuredClone(current())

function suggestions(d: Plan) {
  const r = d.rooms[0]
  if (!r || study || d.rooms.length !== 1 || r.w < 3 || d.parts.length >= 5 || scar) return []
  const y = r.y + Math.floor((r.h-1)/2)
  const parts: {k: Kind; x: number; y: number}[] = []
  if (!d.parts.some(p => p.k === 'motor')) parts.push({k:'motor',x:r.x,y})
  if (!d.parts.some(p => source(p.k))) parts.push({k:'core',x:r.x+Math.floor((r.w-1)/2),y})
  if (!d.parts.some(p => gun(p.k))) parts.push({k:'dart',x:r.x+r.w-1,y})
  return parts.filter(p => !partAt(d,p))
}

function startMode(next: Tool) {
  if (study) setStudy(false)
  mode = next; sample = undefined
  drag = undefined; preview = undefined
  refresh()
}

function setStudy(yes: boolean) {
  study = yes
  document.body.classList.toggle('studying',yes)
  $('#study').hidden = !yes
  drag = hover = preview = undefined
  refresh()
}

function store(d: Plan) {
  plots[bay] = d
  keep('plots',plots)
  scar = undefined
  refresh()
}

function apply(d: Plan, fx: 'remove'|'place'|'wire' = 'place') {
  if (!valid(d)) {
    toast(cost(d) > limit ? 'Not enough material. Remove a part first.' : 'Make room on the grid without covering another part.')
    return
  }
  if (JSON.stringify(d) === JSON.stringify(current())) return
  const log = history[bay]
  log.past.push(current()); log.future.length = 0
  if (log.past.length > 100) log.past.shift()
  store(d); sound(fx)
}

function undo(redo: boolean) {
  if (study) return
  const { past,future } = history[bay], prev = (redo ? future : past).pop()
  if (!prev) return
  ;(redo ? past : future).push(current())
  drag = preview = undefined
  store(prev); sound('remove')
}

function details(k?: Kind) {
  const d = shown(), p = k && kit[k]
  const text = study ? rivals[enemy].hint : mode === 'room' ? 'Drag to draw. Pull a wall to stretch it. Drag a part to connect or move it.'
    : mode === 'line' ? 'Drag between two parts. Repeat to cut a line. Drag from the source to pick what flows.'
    : mode === 'move' ? 'Drag inside a room to move everything in it. Doors join touching walls.'
    : 'Tap a part, a line or an empty room. Undo restores the whole edit.'
  put($('#readout h3'),p ? p.name : study ? rivals[enemy].name : modes[mode as keyof typeof modes] || 'Build')
  put($('#readout p'),p ? p.info : text)
  put($('#readout div'),p ? `${p.cost} material · ${p.mass} t${p.draw ? ' · '+p.draw+' power/s' : ''}`
    : study ? `${d.parts.length} parts · ${d.lines.length} lines` : 'Right-click to remove')
}

function describe() {
  const d = shown(), h = hover && partAt(d,hover)
  details(sample ?? h?.k ?? (isPart(mode) ? mode : undefined))
  const { fault } = notes(d)
  const guide = hover && mode === 'room' && suggestions(d).find(p => dist(mid(p),hover!)<.49)
  if (guide && !drag) details(guide.k)
  const flow = $('#flow')
  const labels = h && !drag ? d.lines.filter(l => l.a === h.id || l.b === h.id).slice(0,4).map(l => {
    const out = l.a === h.id, p = byId(d,out ? l.b : l.a)
    return `<span><b style="color:${colour[l.feed]}">${l.feed} ${out?'→':'←'}</b>${kit[p.k].name} ${String.fromCharCode(65+p.y)}${p.x+1}</span>`
  }).join('') : ''
  if (flow.dataset.last !== labels) { flow.innerHTML = labels; flow.dataset.last = labels }
  if (h && source(h.k) && !drag) {
    const draw = load(d,h)
    put($('#readout div'),h.k === 'cell' ? draw+' power/s · '+ (draw ? Math.floor(95/draw)+'s on a full charge' : 'No load')
      : draw+' / '+(h.k === 'core' ? '14 power/s' : '8 power/s with heat'))
  }
  const tip = study ? 'Select another rival or copy this design.'
    : drag?.action === 'connect' ? connectTip(d,drag)
    : isPart(mode) ? 'Fit '+kit[mode].name.toLowerCase()+' on a deck. Esc puts it away.'
    : mode === 'line' ? 'Drag from a source to a part. Repeat to cut.'
    : mode === 'move' ? 'Drag a room with everything inside.'
    : mode === 'erase' ? 'Pick a part, line or room to remove.'
    : guide ? 'Tap to fit the '+kit[guide.k].name.toLowerCase()+'.'
    : h ? 'Drag to move it or connect it to another part.'
    : fault || 'Ready for the range. Space to fight.'
  put($('#tip'),tip)
}

function connectTip(d: Plan,f: Drag) {
  const b = partAt(d,f.target)
  if (!f.part || !b || b.id === f.part.id) return 'Drag to a matching part.'
  const line = link(f.part,b)
  if (!line) return 'These parts share no feed.'
  const cut = d.lines.some(l => l.a === line.a && l.b === line.b && l.feed === line.feed)
  return (cut ? 'Cut ' : 'Route ') + line.feed + ' from ' + kit[byId(d,line.a).k].name.toLowerCase() +
    ' to ' + kit[byId(d,line.b).k].name.toLowerCase() + '.'
}

export function previews() {
  plots.forEach((d,i) => {
    const c = canvas('#bay'+i)
    c.classList.toggle('blank',!d.rooms.length)
    miniature(c,d,{tiny:true})
  })
  rivals.forEach(({plan},i) => miniature(canvas('#ship'+i),plan,{tiny:true,edge:'#48718c'}))
  for (const k of kinds) {
    const {g,w,h} = fit(canvas('#'+k+' canvas'))
    symbol(g,k,0,0,Math.min(w,h))
  }
}

function refresh() {
  if (!ready) return
  const d = shown(), rival = rivals[enemy], n = notes(d)
  plots.forEach((_,i) => pressed($('#bay'+i).parentElement!,i===bay))
  rivals.forEach((_,i) => pressed($('#ship'+i).parentElement!,i===enemy))
  for (const k of kinds) {
    pressed($('#'+k), mode === k && !study)
    $('#'+k).classList.toggle('expensive',cost(d) + kit[k].cost > limit)
  }
  for (const k of Object.keys(modes)) pressed($('#'+k),mode === k)
  pressed($('#auto'),auto)
  put($('#budget b'),String(limit - cost(d)))
  put($('#remaining'),(limit-cost(d))+' left')
  put($('#intel'),rival.hint)
  put($('#study strong'),rival.name+' · '+rival.style)
  put($('#copy'),'Copy to bay '+(bay+1))
  put($('#fight span'),'Fight '+rival.name)
  button('#undo').disabled = study || !history[bay].past.length
  button('#redo').disabled = study || !history[bay].future.length
  button('#clear').disabled = study || !d.rooms.length
  button('#fight').disabled = !current().rooms.length
  button('#fight').title = 'Take bay '+(bay+1)+' to the range (Space)'
  $('#report').hidden = !scar || study
  if (scar) {
    put($('#report h3'),`1 · ${scar.text} at ${scar.t.toFixed(1)}s`)
    put($('#report p'),scar.fix)
  }
  $('#stats').innerHTML = [
    ['Mass',d.rooms.length ? Math.round(mass(d))+' t' : '0 t'],['Power draw',n.draw+' / s'],
    ['Generation',n.steady+' / s'+(n.thermal?' + '+n.thermal+' from heat':'')],['Battery',n.charge+' stored']
  ].map(([label,v]) => `<div><span>${label}</span><b>${v}</b></div>`).join('')
  $('#stats div:nth-child(2) b').classList.toggle('short',n.overloaded || n.supply < n.draw && !n.charge)
  previews(); describe()
}

function grabRoom(d: Plan,p: Point) {
  const i = roomAt(d,p)
  if (i !== -1 || mode !== 'room') return i
  return d.rooms.findIndex(r=>p.x>=r.x-.08 && p.y>=r.y-.08 && p.x<=r.x+r.w+.08 && p.y<=r.y+r.h+.08)
}

function boundaries(p: Point,r: Room) {
  return (p.x-r.x<.15?'l':r.x+r.w-p.x<.15?'r':'') + (p.y-r.y<.15?'t':r.y+r.h-p.y<.15?'b':'')
}

function proposal(f: Drag) {
  const d = current(), a = cell(f.start), b = cell(f.target), r = d.rooms[f.index]
  if (f.action === 'new') {
    const next = copy()
    const tap = !d.rooms.length && dist(f.start, f.target) < .24 && inside(f.start,ghost)
    next.rooms.push(tap ? {...ghost} : { x: Math.min(a.x,b.x), y: Math.min(a.y,b.y), w: Math.abs(a.x-b.x)+1, h: Math.abs(a.y-b.y)+1 })
    return next
  }
  if (f.action === 'move') return changeRoom(d,f.index,{...r,x:r.x+b.x-a.x,y:r.y+b.y-a.y},true)
  if (f.action === 'stretch') {
    const e = f.edges!, x = Math.round(f.target.x), y = Math.round(f.target.y)
    const x0 = e.includes('l') ? x : r.x, x1 = e.includes('r') ? x : r.x+r.w
    const y0 = e.includes('t') ? y : r.y, y1 = e.includes('b') ? y : r.y+r.h
    return changeRoom(d,f.index,{x:x0,y:y0,w:x1-x0,h:y1-y0},false)
  }
  if (f.action === 'fit' || f.action === 'tray') {
    const next = copy()
    const added = add(next,f.k!,b)
    if (auto && valid(next)) routeAll(next,added)
    return next
  }
  if (f.action === 'connect' && f.part) {
    const next = copy(), to = partAt(d,b)
    if (to && to.id !== f.part.id) {
      const l = link(f.part,to)
      if (!l) return
      wire(next,l)
    } else if (mode !== 'line') Object.assign(byId(next,f.part.id),b)
    else return
    return next
  }
}

function erase(p: Point) {
  const d = copy(), a = partAt(d,p), i = roomAt(d,p)
  if (a) remove(d,[a.id])
  else {
    const l = d.lines.findIndex(line => route(d,line).some(pt => dist(pt,p)<.36))
    if (l >= 0) d.lines.splice(l,1)
    else if (i >= 0) {
      remove(d,d.parts.filter(p => inside(p,d.rooms[i])).map(p=>p.id))
      d.rooms.splice(i,1)
    }
  }
  apply(d,'remove')
}

function press(e: PointerEvent) {
  if (study || drag || !e.isPrimary || (e.button !== 0 && e.button !== 2)) return
  const start = point(e,board,cam), d = current()
  if (!inGrid(start)) { startMode('room'); return }
  e.preventDefault(); board.setPointerCapture(e.pointerId)
  const i = grabRoom(d,start), part = partAt(d,start), edges = i >= 0 ? boundaries(start,d.rooms[i]) : ''
  const f: Drag = { id:e.pointerId, start, target:start, index:i, action:'new', part }
  if (e.button === 2 || mode === 'erase') f.action = 'erase'
  else if (mode === 'move' && i >= 0) f.action = 'move'
  else if (mode === 'room' && edges) { f.action = 'stretch'; f.edges = edges }
  else if (part) f.action = 'connect'
  else if (mode === 'line') { toast('Start on a part.'); return }
  else if (isPart(mode)) { f.action = 'fit'; f.k = mode }
  else if (i !== -1) f.action = 'move'
  drag = f; preview = proposal(f)
}

function moving(e: PointerEvent) {
  const p = point(e,board,cam), f = drag
  hover = inGrid(p) ? p : undefined
  if (f && f.id === e.pointerId) {
    f.target = p
    if (f.action !== 'tray' || hover) preview = proposal(f)
    else preview = undefined
    sample = undefined
  }
  const i = grabRoom(shown(),p)
  const edges = i >= 0 && mode === 'room' && boundaries(p,shown().rooms[i])
  board.style.cursor = study ? 'help' : edges ? edges.length === 2 ? 'nwse-resize' : /[lr]/.test(edges) ? 'ew-resize' : 'ns-resize'
    : drag ? 'grabbing' : mode === 'move' || mode === 'room' && i >= 0 ? 'grab' : 'crosshair'
  describe()
}

function release(e: PointerEvent) {
  const f = drag
  if (!f || e.pointerId !== f.id) return
  drag = preview = undefined
  const p = point(e,board,cam)
  f.target = p
  if (!inGrid(p) && f.action !== 'stretch') { describe(); return }
  if (f.action === 'erase') erase(p)
  else {
    const guide = suggestions(current()).find(q => dist(mid(q),p)<.49)
    if (guide && f.action === 'move' && mode === 'room' && dist(f.start,p)<.25) { f.action = 'fit'; f.k = guide.k }
    const next = proposal(f)
    if (next) apply(next, f.action === 'connect' && !!partAt(current(),p) ? 'wire' : 'place')
    else if (f.action === 'connect' && f.part && dist(f.start,p)>.3) toast(connectTip(current(),f))
    if (f.action === 'tray') startMode('room')
  }
  describe()
}

export function initEditor(onLaunch: (plan: Plan, rival: number, bay: number) => void) {
  plots.forEach((_,i) => {
    const el = document.createElement('button')
    el.innerHTML = `<canvas id="bay${i}"></canvas>Bay ${i+1}`
    el.onclick = () => { if (bay!==i) scar = undefined; bay = i; keep('bay',bay); setStudy(false); startMode('room') }
    $('#bays').append(el)
  })
  for (const [k,v] of Object.entries(modes)) {
    const el = document.createElement('button')
    el.id = k; el.innerHTML = icon(k as keyof typeof modes) + '<span>'+v+'</span>'; el.title = v
    el.onclick = () => startMode(k as Tool)
    $('#modes').append(el)
  }
  for (const k of kinds) {
    const el = document.createElement('button'), f = kit[k]
    el.id = k; el.setAttribute('aria-label',f.name); el.innerHTML = `<small>${f.cost}</small><canvas></canvas>${f.name}`
    el.onpointerenter = () => { sample = k; describe() }
    el.onpointerleave = () => { sample = undefined; describe() }
    el.onpointerdown = e => {
      if (e.button || !e.isPrimary) return
      startMode(mode === k && !study ? 'room' : k)
      el.setPointerCapture(e.pointerId)
      drag = { start: point(e,board,cam), target: point(e,board,cam), id:e.pointerId, index:-1, k, action:'tray' }
    }
    el.onpointermove = e => { if (drag?.action === 'tray') moving(e) }
    el.onpointerup = release
    el.onpointercancel = () => { drag = preview = undefined }
    el.onclick = e => { if (!e.detail) startMode(k) }
    $('#tray').append(el)
  }
  rivals.forEach((r,i) => {
    const el = document.createElement('button')
    el.innerHTML = `<canvas id="ship${i}"></canvas><span><b>${r.name}</b><small>${r.style}</small></span>`
    el.onclick = () => { enemy = i; keep('enemy',enemy); refresh(); sound('save') }
    $('#fleet').append(el)
  })
  $('#auto').onclick = () => {
    auto = !auto; keep('auto',auto)
    if (auto) { const d = copy(); routeAll(d); apply(d,'wire') }
    refresh()
  }
  $('#undo').onclick = () => undo(false)
  $('#redo').onclick = () => undo(true)
  $('#clear').onclick = () => { apply(empty(),'remove'); startMode('room') }
  $('#inspect').onclick = () => setStudy(!study)
  $('#close').onclick = () => setStudy(false)
  $('#copy').onclick = () => { const d = structuredClone(shown()); setStudy(false); apply(d); startMode('room') }
  $('#report button').onclick = () => { scar = undefined; refresh() }
  $('#fight').onclick = () => {
    if (!connected(current())) { toast('Join all rooms along a wall to fly.'); return }
    setStudy(false); hover = sample = undefined; toast('')
    onLaunch(current(),enemy,bay)
  }
  ready = true
  openEditor()
}

export function openEditor(first?: Scar) {
  scar = first
  board.onpointerdown = press; board.onpointermove = moving; board.onpointerup = release
  board.onpointerleave = () => { hover = undefined; describe() }
  board.onpointercancel = () => { drag = preview = undefined }
  window.onkeydown = e => {
    if (e.repeat || e.altKey) return
    const k = e.key.toLowerCase()
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z' || k === 'y') { e.preventDefault(); undo(e.shiftKey || k === 'y') }
    } else if (k === ' ') { e.preventDefault(); button('#fight').click() }
    else if (k === 'escape' || k === 'r') startMode('room')
    else if (k === 'm') startMode('move')
    else if (k === 'l') startMode('line')
    else if (k === 'e') startMode('erase')
    else if (k === 'delete' && hover && !study) erase(hover)
  }
  startMode('room')
}

function grid(g: Pen,w: number,h: number) {
  const margin = w < 520 ? 22 : 39
  const scale = Math.max(1,Math.floor(Math.min((w-2*margin)/W,(h-2*margin)/H)))
  cam = {scale,x:Math.round((w-W*scale)/2),y:Math.round((h-H*scale)/2)}
  const {x,y} = cam, right = x+scale*W, bottom = y+scale*H
  const small = scale < 32, font = small ? 9 : 12
  for (let i = 0; i <= W; i++) {
    const a = x + i*scale
    rect(g,a,y,1,H*scale,i%4 ? '#26506e' : '#345f7d')
    if (i < W) label(g,String(i+1),a+scale/2,y-(small?11:20),font,'#90b8cc')
  }
  for (let j = 0; j <= H; j++) {
    const b = y + j*scale
    rect(g,x,b,W*scale,1,j%2 ? '#26506e' : '#345f7d')
    if (j < H) label(g,String.fromCharCode(65+j),x-(small?12:19),b+scale/2,font,'#90b8cc')
    if (j%2) continue
    for (let i=0;i<=W;i+=2) {
      const a = x + i*scale
      rect(g,a-2,b,5,1,'#6997ad'); rect(g,a,b-2,1,5,'#6997ad')
    }
  }
  for (const [a,b,s,t] of [[x,y,1,1],[right,y,-1,1],[x,bottom,1,-1],[right,bottom,-1,-1]]) {
    rect(g,a,b,s*12,t*2,'#88aec1'); rect(g,a,b,s*2,t*12,'#88aec1')
  }
  if (bottom+23 < h) {
    label(g,'Bow',right-46,bottom+20,12,'#a1c4d5','right')
    stroke(g,[{x:right-36,y:bottom+20},{x:right-4,y:bottom+20},{x:right-10,y:bottom+15}],'#a1c4d5',2)
    stroke(g,[{x:right-4,y:bottom+20},{x:right-10,y:bottom+25}],'#a1c4d5',2)
  }
}

function demo(g: Pen,time: number) {
  const {x,y,w,h} = ghost
  const phase = reduced ? 1 : Math.min(1,time%4/1.6)
  const t = phase * phase * (3 - 2*phase)
  const dx = x+w*t, dy = y+h*t
  g.save()
  g.setLineDash([.15,.12]); g.strokeStyle = '#86b9cf'; g.lineWidth = .045; g.strokeRect(x,y,w,h)
  g.setLineDash([])
  rect(g,x,y,w*t,h*t,'#29617a')
  g.strokeStyle = sea; g.lineWidth = .065; g.strokeRect(x,y,w*t,h*t)
  if (t > .8) {
    g.globalAlpha = (t-.8)*2.1
    for (const [index,k] of (['motor','core','dart'] as const).entries()) symbol(g,k,x+.47+index*2,y+1.45,1.08)
    g.globalAlpha = 1
  }
  rect(g,x-.105,y-.105,.21,.21,sea)
  g.translate(dx,dy)
  g.scale(.05,.05)
  const cursor = new Path2D('M0 0L2 14L6 10L10 17L13 15L9 8L15 7Z')
  g.lineWidth = 1.6; g.strokeStyle = navy; g.fillStyle = gold; g.fill(cursor); g.stroke(cursor)
  g.restore()
  label(g,'Drag to draw a room',W/2,y-.8,Math.min(.74,23/cam.scale),white)
}

export function paintEditor(time: number) {
  const { g,w,h } = fit(board)
  grid(g,w,h)
  const flow = $('#flow')
  const hide = cam.y < 62 || w < 730
  if (flow.hidden !== hide) flow.hidden = hide
  const d = shown(), next = preview, ok = next && valid(next), f = drag
  const focused = hover && partAt(d,hover)
  transform(g,cam)
  if (!d.rooms.length && !drag && !study) demo(g,time)
  const line = f?.action === 'connect' && f.part && partAt(d,f.target)
  const draw = ok && next && !line ? next : d
  drawShip(g,draw,{ wires:true, time: reduced ? 0 : time, highlight:f?.part?.id ?? focused?.id,
    scar:study ? undefined : scar, hints:!study, edge:study ? '#ffb8a4' : white })
  if ((mode === 'room' || isPart(mode)) && !drag && !study) {
    for (const p of suggestions(d)) {
      if (isPart(mode) && p.k !== mode) continue
      g.globalAlpha = .4; symbol(g,p.k,p.x+.12,p.y+.12,.76); g.globalAlpha = 1
      crosshair(g,mid(p),.42,'#517b93')
      disc(g,p.x+.78,p.y+.23,.19,navy)
      rect(g,p.x+.665,p.y+.201,.23,.058,gold)
      rect(g,p.x+.751,p.y+.115,.058,.23,gold)
    }
  }
  if (next && f && !line) {
    const r = f.action === 'new' ? next.rooms.at(-1)! : f.action === 'move' || f.action === 'stretch' ? next.rooms[f.index]
      : { ...cell(f.target), w:1, h:1 }
    g.strokeStyle = ok ? sea : red; g.lineWidth = .07; g.strokeRect(r.x,r.y,r.w,r.h)
    if (!ok) rect(g,r.x,r.y,r.w,r.h,'#ff775c55')
    if (ok && (f.action === 'new' || f.action === 'stretch')) {
      const caption = r.w+' × '+r.h
      const x = r.x+r.w/2, y = r.y > 0 ? r.y-.38 : r.y+r.h+.38
      rect(g,x-.73,y-.26,1.46,.52,navy); label(g,caption,x,y,.35,sea)
    }
  }
  if (f?.action === 'connect' && f.part) {
    const start = mid(f.part), other = partAt(d,f.target)
    const l = other && link(f.part,other)
    stroke(g,[start,f.target],navy,.17)
    stroke(g,[start,f.target],l ? colour[l.feed] : other && other.id!==f.part.id ? red : white,.085)
    disc(g,f.target.x,f.target.y,.125,l ? colour[l.feed] : gold)
    for (const q of d.parts) if (link(f.part,q)) crosshair(g,mid(q),.48,sea)
  } else if (hover && !f && !study) {
    const r = d.rooms[grabRoom(d,hover)], q = cell(hover)
    if (isPart(mode) && !focused) {
      g.globalAlpha = .76; symbol(g,mode,q.x+.085,q.y+.085,.83); g.globalAlpha = 1
    }
    if (r && (mode === 'move' || mode === 'room' && boundaries(hover,r))) {
      g.strokeStyle = gold; g.lineWidth = .05; g.strokeRect(r.x,r.y,r.w,r.h)
      for (const [x,y] of [[r.x,r.y],[r.x+r.w,r.y],[r.x,r.y+r.h],[r.x+r.w,r.y+r.h]]) rect(g,x-.085,y-.085,.17,.17,gold)
    } else crosshair(g,mid(q),.5,mode === 'erase' || isPart(mode) && !r ? red : gold)
  }
}
