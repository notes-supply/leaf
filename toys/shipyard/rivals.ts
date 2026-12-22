import { add, bounds, connected, empty, link, routeAll, valid, wire, type Kind, type Plan } from './plan'

const symbol: Record<string, Kind> = {
  R: 'core', B: 'cell', D: 'motor', J: 'jet', r: 'dart', C: 'cannon', S: 'shield', f: 'fin',
  T: 'tank', b: 'boiler', p: 'press', m: 'store', A: 'plate', s: 'scan', u: 'bunk'
}

function ship(name: string, style: string, hint: string, blocks: [number, number, ...string[]][], wires: string[]) {
  const d = empty()
  for (const [x, y, ...rows] of blocks) {
    d.rooms.push({ x, y, w: rows[0].length, h: rows.length })
    rows.forEach((row, i) => [...row].forEach((ch, j) => {
      if (ch !== '.') add(d, symbol[ch], { x: x + j, y: y + i })
    }))
  }
  const b = bounds(d)
  for (const p of [...d.parts, ...d.rooms]) {
    p.x += Math.floor(8 - b.cx)
    p.y += Math.floor(5 - b.cy)
  }
  if (!connected(d) || !valid(d)) throw Error(name)
  for (const path of wires) {
    const parts = path.split(' ').map(key => d.parts.filter(p => p.k === symbol[key[0]])[Number(key[1] || 1) - 1])
    for (let i = 1; i < parts.length; i++) wire(d, link(parts[i - 1], parts[i])!)
  }
  routeAll(d)
  return { name, style, hint, plan: d as Plan }
}

export const rivals = [
  ship('Kite', 'Fast flanker', 'Slides across slow salvos. A scanner can lead it.',
    [[0,0,'DJf','..r'], [1,2,'RBSs'], [0,3,'u.r','DJf']],
    ['R D', 'R D2', 'R J', 'R J2', 'R s', 'B r f', 'B r2 f2', 'B S', 'R B']),
  ship('Veil', 'Cold ambush', 'Runs on batteries. Survive the opening volleys and its guns go quiet.',
    [[0,1,'DB','BB'], [2,0,'mTC','sS.','mTC'], [5,1,'A']],
    ['B D', 'B S', 'B2 C T', 'B2 s', 'B3 C2 T2', 'm C', 'm2 C2']),
  ship('Kettle', 'Heat loop', 'Guns feed boilers that charge the shields. Cut the heat return.',
    [[0,1,'DRf'], [3,0,'br','S.','br'], [5,0,'r','A','S']],
    ['R D', 'R r b S', 'R r2 b2 S2', 'R r3 f']),
  ship('Breakwater', 'Armoured siege', 'Three plates protect the bow. Get alongside to hit the magazines.',
    [[0,1,'DR','pR'], [2,0,'f.C','m..','f.C'], [5,0,'A','A','A']],
    ['R C f', 'R D', 'R2 C2 f2', 'R2 p', 'p C', 'm C2'])
]
