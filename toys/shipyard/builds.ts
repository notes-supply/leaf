import type { Kind, Room } from './plan'

export type Build = { name: string; enemy: number; rooms: Room[]; parts: [Kind, number, number][]; lines: [number,number,number,number][] }
export const builds: Build[] = [
  { name: 'Cold', enemy: 2,
    rooms: [{x:4,y:3,w:3,h:4},{x:7,y:3,w:3,h:4},{x:10,y:4,w:1,h:2}],
    parts: [['motor',4,4],['cell',5,4],['scan',5,5],['cell',7,3],['cell',7,6],['store',8,3],['store',8,6],
      ['cannon',9,3],['cannon',9,6],['cannon',8,5],['plate',10,4],['plate',10,5],['tank',8,4]],
    lines: [[5,4,8,5]]
  },
  { name: 'Skimmer', enemy: 3,
    rooms: [{x:4,y:4,w:7,h:2},{x:5,y:3,w:3,h:1},{x:5,y:6,w:3,h:1}],
    parts: [['core',6,4],['motor',4,4],['jet',5,3],['jet',5,6],['cell',7,3],['cell',7,6],
      ['dart',8,4],['dart',8,5],['dart',9,4],['fin',7,4],['fin',7,5],['scan',6,5],['plate',10,4]],
    lines: []
  },
  { name: 'Return', enemy: 0,
    rooms: [{x:4,y:4,w:4,h:2},{x:6,y:3,w:3,h:1},{x:6,y:6,w:3,h:1},{x:8,y:4,w:2,h:2}],
    parts: [['core',5,4],['motor',4,5],['scan',5,5],['dart',8,3],['dart',8,6],['dart',9,4],
      ['fin',7,4],['boiler',7,3],['boiler',7,6],['shield',6,3],['shield',6,6]],
    lines: [[8,3,7,3],[8,6,7,6]]
  },
  { name: 'Bulwark', enemy: 1,
    rooms: [{x:4,y:3,w:3,h:3},{x:7,y:3,w:2,h:3},{x:9,y:3,w:1,h:3}],
    parts: [['core',5,4],['motor',4,4],['cell',6,4],['cannon',8,3],['cannon',8,5],
      ['press',6,3],['store',6,5],['plate',9,3],['plate',9,4],['plate',9,5],['fin',7,4],['dart',8,4],['bunk',4,5]],
    lines: []
  }
]
