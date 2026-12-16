/** The roads in the first region come to a place of work in each direction.
 * The trade addresses are permanent. The next regions hold the outlying towns.
 */
import { SIZE, STAND, type Stand, type Town } from "@sequoia-leaf/world";
import { PAVEMENT, SETTS, VERGE } from "@sequoia-leaf/world/city";

export const STOPS = [
 { name:"Saltby", trade:"Wharf", hand:"Ada", side:-1 },
 { name:"Stonebridge", trade:"Mason's yard", hand:"Otis", side:1 },
 { name:"Windhill", trade:"Windmill", hand:"Marley", side:-1 },
 { name:"Birchley", trade:"Sawmill", hand:"Rowan", side:1 },
 { name:"Cornton", trade:"Granary", hand:"Ira", side:1 },
 { name:"Wheatley", trade:"Bakehouse", hand:"Alba", side:-1 },
] as const;
export type Stop = typeof STOPS[number];

/** Only the six original groups of nine houses. A new town with a similar name remains a town. */
export function stopAt(t: Town): Stop | undefined {
 const stop = STOPS[t.id - 1];
 return stop && stop.name===t.name && t.square.w===20 && t.square.h===14 ? stop : undefined;
}

export function workplace(t:Town,stop:Stop): Stand {
 const {w,h}=STAND.workplace;
 return {kind:"workplace", look:STOPS.indexOf(stop),x:t.square.x+(stop.side===-1?1:12), y:t.square.y+2,w,h};
}

/** Walkers, lights, the cartographer and the painter share the same frontage. */
export interface Frontage {
 readonly old: Stand[];
 readonly built: Stand[];
 readonly lights: Stand[];
}

/** Two of the north houses become a single workshop facing the delivery road.
 * Lanterns on their eaves move to its two loading doors. Keep a cottage on
 * each side of the road. Their neighbours give way to supplies and thickets.
 */
export function frontage(t: Town,stop:Stop, stands:readonly Stand[]):Frontage {
 const q=t.square;
 const old=stands.filter((s)=>s.kind==="house" && s.x>=q.x-4 && s.x<=q.x+21 && s.y>=q.y-3 && s.y<=q.y+15);
 const work=workplace(t,stop);
 const built=[work];
 const lights:Stand[]=[];
 for (const s of old) {
   const x=s.x-q.x, y=s.y-q.y;
   const door=s.x+s.w/2;
   if(y===-3 && door>work.x && door<work.x+work.w) {
     lights.push({...s, x:work.x+(door<work.x+work.w/2?0:4),y:work.y});
     continue;
   }
   const cottage= y===15 ? (x===0)===(t.id%2===0) : (t.id % 3===0 ? y===1 && x===-4 : y===-3 && x===(stop.side===1?0:16));
   // Supplies on either end of the road, hedges along the old boundary.
   const load = y===1 || (y===-3 && x===8);
   const item: Stand=cottage?s:{...s,kind:"stock",look:load?work.look:STOPS.length+(x+y+t.id+32)%3};
   built.push(item);
   lights.push(item);
 }
 return {old,built,lights};
}

/** The six stops give the country worker a short list of centres and which way the loading bay lies. */
export function stopsFor(towns:readonly Town[]):Int16Array {
 return Int16Array.from(towns.flatMap(t=>{
   const stop=stopAt(t);
   return stop?[t.square.x+10,t.square.y+7,stop.side]:[];
 }));
}

/** Wear runs up to the doors, passing into grass at the corners, not a paved rectangle.
 * Only the surface of an existing square changes. No track, gate, site or water ever moves.
 */
export function wearAtStops(ground:Uint8Array,sites:Uint8Array,stops:Int16Array):void {
 if(ground.length!==SIZE*SIZE)return;
 for(let i=0;i<stops.length;i+=3){
   const x=stops[i]??0,y=stops[i+1]??0,side=stops[i+2]??1;
   for(let v=-7;v<7;v++)for(let u=-10;u<10;u++){
     const n=(y+v)*SIZE+x+u;
     const k=(ground[n]??0)&15;
     if(sites[n] || (k!==3 && k!==12))continue;
     const a=(u+.5)*side,b=v+.5;
     const wobble=.53*Math.sin(a*.84+y)+.28*Math.cos(b*1.35+x);
     const track=Math.abs(b-2.85+wobble*.46)-1.4;
     const fork=Math.abs(a-(2.85-b)*.84-.5*wobble)-1.32;
     const south=Math.abs(a-wobble*.65)-1.24;
     const arc=Math.hypot((a-4.9)*.74,b+1.6)+wobble-3.1;
     const trail=Math.abs(b*.64-a*.7-2.47-wobble)-.85;
     const d=Math.min(track,b>2?south:Math.min(fork,arc,trail));
     ground[n]=d<-.66?SETTS:d<.22?PAVEMENT:VERGE;
   }
 }
}
