import { dt, jobs, local, order, tick, type Battle, type Hull } from './fight'
import { cell, $, board, button, canvas, point, pressed, put, reduced, sound, toast, transform, type Camera } from './common'
import { crosshair, disc, drawShip, fit, gold, icon, label, miniature, navy, rect, red, sea, stroke, white, type Pen } from './art'
import { dist, kit, mid, partAt, roomAt, type Point } from './plan'
import { rivals } from './rivals'

const colors = [sea, red], roles = ['Fitter','Runner','Gunner'], steps = [1,2,4,.5]
const ids = ['#us','#them']
type Pose = Point & { dir: number }
let b: Battle, name: string, bayName: string, paused = false, speed = 0, hand = 0, acc = 0
let camera: Camera, maps: (Camera | undefined)[] = [], poses: Pose[] = [], history = ''
let active = false
const previous = new Map<string,string>()
const pause = () => {
  const el = button('#pause')
  el.innerHTML = icon(paused?'play':'pause') + (paused?'Resume':'Pause')
  el.setAttribute('aria-label',paused?'Resume':'Pause')
}
const metrics = ['Hull','Shield','Target lock','Lowest room air']
for (const id of ids) $(id+' .vitals').innerHTML = metrics.map((s,i) =>
  `<div class="metric m${i}"><div>${s}<b></b></div><i class="meter"><b></b></i></div>`).join('')
const meters = ids.map(id => metrics.map((_,i) => [$(id+' .m'+i+' div b'),$(id+' .m'+i+' i b')]))
const decks = ids.map(id => canvas(id+' .map'))
const face = (s: Hull) => ({x:s.x,y:s.y,dir:s.dir})
const report = (s: Hull) => {
  const first = s.scars[0]
  if (first) return `<h3>${first.t.toFixed(1)}s · ${first.text}</h3><p>${first.fix}</p>`
  if (s.offline >= 9) return '<h3>Guns went quiet</h3><p>Check the power, cooling and shell lines before you fly again.</p>'
  return '<h3>No breakages</h3><p>The ship came back in one piece.</p>'
}

function finish() {
  const s = b.sides[0]
  put($('#card h1'),b.winner === 0 ? 'You won' : b.winner === 1 ? name+' won' : 'Draw')
  const remaining = Math.ceil(s.hp), enemy = Math.ceil(b.sides[1].hp)
  const cause = b.reason === 'Hull lost' ? '' : b.reason === 'Time called' ? 'Time called. '
    : (s.offline>=9 ? 'Your guns' : name+'’s guns')+' went quiet for 9s. '
  const run = `${b.t.toFixed(1)}s · ${remaining} hull left · ${enemy} rival hull`
  const key = bayName+name
  put($('#card .result p'),cause+run)
  put($('#prior'),previous.has(key) ? 'Last run · '+previous.get(key) : s.hits+' of '+s.shots+' shots hit')
  previous.set(key,run)
  $('#card .breakdown').innerHTML = report(s)
  $('#card').hidden = false
  sound(b.winner === 0 ? 'win' : 'loss')
  button('#pause').disabled = button('#speed').disabled = true
}

function showCrew() {
  const s = b.sides[0]
  s.crew.forEach((h,i) => {
    const row = $('#hand'+i)
    row.classList.toggle('selected',hand===i)
    row.querySelectorAll('nav button').forEach((el,j) => pressed(el,h.job === jobs[j]))
    put($('#hand'+i+' .who span'),h.task)
  })
  const h = s.crew[hand], p = h.target && partAt(s.plan,h.target)
  const destination = h.target ? p ? kit[p.k].name : 'Deck '+String.fromCharCode(65+Math.floor(h.target.y))+(1+Math.floor(h.target.x)) : ''
  put($('#command'),destination ? roles[hand]+' assigned to '+destination+'. Tap the same job for automatic orders.'
    : 'Choose a job, then tap your deck to send the '+roles[hand].toLowerCase()+'.')
}

function panels() {
  const [s,other] = b.sides
  put($('#clock'),b.t.toFixed(1)+'s')
  const offline = s.offline>1 ? s : other.offline>1 ? other : null
  const alert = $('#silence')
  alert.hidden = !offline || b.winner !== null
  if (offline) put(alert,(offline===s?'Your':name+'’s')+' guns offline · '+Math.max(0,Math.ceil(9-offline.offline))+'s to defeat')
  for (let i=0;i<2;i++) {
    const v = b.sides[i]
    const signal = v.signature
    const reserve = v.parts.reduce((n,p) => n + (p.k === 'cell' && p.hp ? p.energy : 0),0)
    const power = v.lines.reduce((a,l) => a+(l.feed === 'power' ? l.flow : 0),0)
    const sig = $(ids[i]+' .signal')
    put(sig,`Signal ${signal.toFixed(1)}  ·  ${Math.round(power)} power/s  ·  ${Math.floor(reserve)} stored`)
    const vals = [[v.hp,v.max],[v.shield,v.maxShield],[v.lock*100,100],[Math.min(...v.air)*100,100]]
    meters[i].forEach(([text,meter],j) => {
      const [n,max] = vals[j]
      put(text,j >= 2 ? Math.floor(n)+'%' : Math.ceil(n)+' / '+max)
      meter.style.width = (max ? n/max*100 : 0)+'%'
    })
    maps[i] = miniature(decks[i],v.plan,{s:v,edge:colors[i],time:b.t})
    const target = i ? s.focus : s.crew[hand].target
    if (target) crosshair(decks[i].getContext('2d')!,target,.52,gold)
  }
  showCrew()
  const shots = s.focus && partAt(other.plan,s.focus)
  put($('#aim'),s.focus ? (shots ? kit[shots.k].name : 'Deck')+' · Clear aim' : 'Tap deck to aim')
  pressed($('#pilot'),!s.waypoint)
  put($('#pilot'),s.waypoint ? 'Resume auto' : 'Auto helm')
  const rows = b.sides.flatMap((v,i) => v.scars.slice(-5).map(f=>({i,f}))).sort((a,b)=>b.f.t-a.f.t).slice(0,5)
    .map(({i,f}) => `<p><b class="${i?'foe':''}">${i ? name : 'You'} · ${f.t.toFixed(1)}s</b><br>${f.text}</p>`).join('')
  if (rows !== history) {
    history = rows
    $('#events div').innerHTML = rows || '<p>Both ships intact</p>'
  }
}

function aim(i: number, p: Point) {
  const s = b.sides[0], pos = mid(cell(p))
  if (roomAt(b.sides[i].plan,p) < 0) return
  if (i) {
    s.focus = s.focus && dist(s.focus,pos)<.1 ? undefined : pos
    const to = partAt(b.sides[1].plan,pos)
    toast(s.focus ? 'Focus fire · '+(to ? kit[to.k].name : 'Hull') : 'Free fire')
  } else {
    const h = s.crew[hand]
    order(h,h.job,h.target && dist(h.target,pos)<.1 ? undefined : pos)
    toast(roles[hand]+' · '+h.job)
  }
  sound('save'); panels()
}

function steer(e: PointerEvent) {
  if (b.winner !== null || !camera) return
  const p = point(e,board,camera), s = b.sides[0]
  if (e.button === 2) { s.waypoint = s.focus = undefined; panels(); return }
  for (const i of [1,0]) {
    const target = local(b.sides[i],p)
    if (roomAt(b.sides[i].plan,target)>=0) { aim(i,target); return }
  }
  s.waypoint = p
  sound('save'); panels()
}

function readMap(i: number,e: PointerEvent) {
  const map = maps[i]
  if (!map) return
  const pos = point(e,decks[i],map)
  const hull = b.sides[i], part = partAt(hull.plan,pos)
  const p = part && hull.parts.find(f=>f.id===part.id)
  if (p) {
    const status = p.hp === 0 ? 'Wrecked' : p.down ? 'Overheated' : kit[p.k].draw ? Math.round(p.rate*100)+'% power'
      : p.k === 'cell' || p.k === 'boiler' ? Math.floor(p.energy)+' stored' : p.k === 'store' ? p.ammo+' shells' : p.hp+'/'+p.max+' structure'
    decks[i].title = kit[p.k].name+' · '+status+' · '+Math.round(p.heat)+' heat'
  } else decks[i].title = ''
}

export function startRange(game: Battle, rival: number, bay: number, exit: () => void, again: () => void) {
  b = game; name = rivals[rival].name; bayName = 'Bay '+(bay+1)
  active = true; paused = false; speed = 0; acc = 0; hand = 0; history = '-'
  poses = b.sides.map(face)
  document.body.classList.add('playing')
  $('#card').hidden = true
  button('#pause').disabled = button('#speed').disabled = false
  put($('#bayName'),bayName); put($('#them h2'),name)
  put($('#speed'),'1×'); pause()
  $('#speed').onclick = () => { speed = (speed+1)%steps.length; put($('#speed'),steps[speed]+'×') }
  $('#pause').onclick = () => { paused = !paused; pause(); sound('save') }
  $('#back').onclick = $('#refit').onclick = () => {
    active = false; toast('')
    document.body.classList.remove('playing')
    $('#card').hidden = true
    board.style.cursor = 'crosshair'
    exit()
  }
  $('#replay').onclick = again
  $('#pilot').onclick = () => { b.sides[0].waypoint = undefined; panels() }
  $('#orbit').onclick = () => { b.sides[0].orbit *= -1; b.sides[0].waypoint = undefined; toast('Turn reversed'); panels() }
  $('#aim').onclick = () => { b.sides[0].focus = undefined; panels() }
  $('#hands').innerHTML = roles.map((name,i) => `<div class="hand" id="hand${i}">
    <button class="who"><b style="background:${[gold,sea,'#efaaff'][i]}">${i+1}</b>${name}<span></span></button>
    <nav>${jobs.map(job=>'<button>'+job+'</button>').join('')}</nav></div>`).join('')
  b.sides[0].crew.forEach((h,i) => {
    $('#hand'+i+' .who').onclick = () => { hand = i; panels() }
    $('#hand'+i).querySelectorAll<HTMLButtonElement>('nav button').forEach((el,j) => {
      el.onclick = () => { hand = i; order(h,jobs[j]); panels(); sound('save') }
    })
  })
  decks.forEach((c,i) => {
    c.onpointerdown = e => { if (maps[i] && b.winner === null) aim(i,point(e,c,maps[i]!)) }
    c.onpointermove = e => readMap(i,e)
  })
  board.onpointerdown = steer
  board.onpointerup = board.onpointercancel = board.onpointerleave = board.onpointermove = null
  window.onkeydown = e => {
    if (e.repeat || e.metaKey || e.ctrlKey) return
    if (e.key === ' ') { e.preventDefault(); button(b.winner !== null ? '#refit' : '#pause').click() }
    if (e.key === 'Escape') button('#back').click()
    if (['1','2','3'].includes(e.key)) { hand = Number(e.key)-1; panels() }
  }
  sound('launch'); panels()
}

document.addEventListener('visibilitychange',() => {
  if (document.hidden && active && b.winner === null) { paused = true; pause() }
})
window.addEventListener('resize',()=>{ if (active) panels() })

function field(g: Pen,w: number,h: number) {
  const [a,z] = poses, margin = Math.max(...b.sides.map(s=>s.radius)) + 1.5
  const scale = Math.max(1,Math.min(w/(Math.abs(a.x-z.x)+2*margin),(h-42)/(Math.abs(a.y-z.y)+2*margin),46))
  const x = w/2 - (a.x+z.x)*scale/2, y = h/2 + 5 - (a.y+z.y)*scale/2
  camera = {x,y,scale}
  const spacing = scale*4
  for (let i = (x%spacing+spacing)%spacing; i<w; i+=spacing) {
    rect(g,Math.round(i),0,1,h,'#204966')
    for (let j = (y%spacing+spacing)%spacing; j<h; j+=spacing) {
      rect(g,Math.round(i)-3,Math.round(j),7,1,'#46738e')
      rect(g,Math.round(i),Math.round(j)-3,1,7,'#46738e')
    }
  }
  for (let j = (y%spacing+spacing)%spacing; j<h; j+=spacing) rect(g,0,Math.round(j),w,1,'#204966')
  transform(g,camera)
}

function hull(g: Pen,i: number,time: number) {
  const v = b.sides[i], pos = poses[i], ink = colors[i], px = camera.scale
  g.save(); g.translate(pos.x,pos.y); g.rotate(pos.dir)
  if (v.shield > 0) {
    g.beginPath()
    g.ellipse(0,0,v.box.w/2+.47,v.box.h/2+.47,0,0,Math.PI*2)
    g.lineWidth = .05+.11*(v.shield/v.maxShield)
    g.strokeStyle = '#8edaff'; g.stroke()
  }
  g.translate(-v.box.cx,-v.box.cy)
  drawShip(g,v.plan,{s:v,edge:ink,time,tiny:px<26})
  if (i===1 && b.sides[0].focus) crosshair(g,b.sides[0].focus,.64,gold)
  g.restore()
  const caption = (i?name:bayName)+'   '+Math.ceil(100*v.hp/v.max)+'%'
  const w = (caption.length*6.8+22)/px, y = pos.y-v.radius-21/px
  rect(g,pos.x-w/2,y-11/px,w,22/px,navy)
  rect(g,pos.x-w/2,y+10/px,w*(v.hp/v.max),2/px,ink)
  label(g,caption,pos.x,y,12/px,ink)
}

export function paintBattle(ms: number) {
  if (!paused && b.winner === null) {
    acc += Math.min(ms,150) * .001 * steps[speed]
    let changed = false
    while (acc >= dt && b.winner === null) {
      acc -= dt; poses = b.sides.map(face)
      tick(b); changed = true
      for (const f of b.flashes) if (f.t === b.t) sound(f.type === 'fire' ? f.value === 2 ? 'boom' : 'shot' : f.type==='shield' ? 'save' : 'hit')
    }
    if (changed) {
      panels()
      if (b.winner !== null) finish()
    }
  }
  const {g,w,h} = fit(board)
  const old = poses
  const blend = paused || b.winner !== null ? 1 : acc/dt
  poses = b.sides.map((s,i)=>({
    x:old[i].x+(s.x-old[i].x)*blend, y:old[i].y+(s.y-old[i].y)*blend, dir:old[i].dir+(s.dir-old[i].dir)*blend
  }))
  field(g,w,h)
  const time = Math.max(0,b.t-dt+dt*blend), s = b.sides[0]
  if (s.waypoint) {
    g.save(); g.setLineDash([.2,.25])
    stroke(g,[s,s.waypoint],sea,.065); g.restore()
    crosshair(g,s.waypoint,.46,sea); disc(g,s.waypoint.x,s.waypoint.y,.095,white)
  }
  for (const i of [0,1]) hull(g,i,time)
  for (const q of b.shots) {
    const x = q.x-q.vx*(1-blend)*dt, y = q.y-q.vy*(1-blend)*dt
    const end = {x:x-q.vx*.052,y:y-q.vy*.052}
    stroke(g,[end,{x,y}],colors[q.side],q.heavy?.17:.09)
    disc(g,x,y,q.heavy?.17:.085,q.heavy?gold:white)
  }
  for (const f of b.flashes) {
    const age = Math.max(0,time-f.t), ink = f.type==='shield'?'#9ae2ff':f.type==='fire'?gold:f.type==='plate'?white:red
    if (age<.13) disc(g,f.x,f.y,.12+age*2,ink)
    if (reduced) continue
    g.globalAlpha = Math.max(0,1-age*1.6)
    if (f.type !== 'fire' && f.value >= 1) label(g,'−'+Math.round(f.value),f.x,f.y-age*3-.55,15/camera.scale,ink)
    for (let j=0;j<7;j++) {
      const a = j*2.4+f.t, r = age*(j%3+2)
      rect(g,f.x+Math.cos(a)*r,f.y+Math.sin(a)*r,.1,.1,ink)
    }
    g.globalAlpha=1
  }
  poses = old
}
