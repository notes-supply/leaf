type Rule = {
  readonly name: string;
  readonly wages: number;
  readonly wear: number;
  readonly fuelled: boolean;
  readonly losses: boolean;
  readonly fieldsGrow: boolean;
  readonly pool: number;
  readonly size: number;
  readonly imports: number;
};

const PORTS = ["home", "dark", "tide", "belt", "deep"] as const;
const P = PORTS.length;
const HOURS = [
  [0, 3, 3, 1, 4],
  [3, 0, 3, 2, 4],
  [3, 3, 0, 2, 4],
  [1, 2, 2, 0, 3],
  [4, 4, 4, 3, 0],
];
const GOODS = ["plate", "oil", "rock", "salt", "metal", "crystal", "fuel", "shell", "hull", "engine", "gun", "ship"] as const;
const G = GOODS.length;
const [PLATE, OIL, ROCK, SALT, METAL, CRYSTAL, FUEL, SHELL, HULL, ENGINE, GUN, SHIP] = GOODS.map((_, i) => i) as number[];
const BASE = [4, 4, 3, 5, 6, 20, 5.5, 2.2, 7.5, 37.5, 40, 552];
const BULK = [1, 1, 1, 1, 1, 1, 1, 0.5, 2, 6, 6, 60];
const HOLD = 240;

type Way = { i: number; j: number; g: number; per: number };
type Lode = { readonly port: number; readonly good: number; readonly rate: number };
const LODES: readonly Lode[] = [
  { port: 0, good: PLATE!, rate: 8 },
  { port: 0, good: OIL!, rate: 8 },
  { port: 3, good: ROCK!, rate: 11 },
  { port: 1, good: SALT!, rate: 7 },
  { port: 2, good: METAL!, rate: 6 },
  { port: 4, good: CRYSTAL!, rate: 2.2 },
];
type Recipe = { readonly out: number; readonly n: number; readonly from: readonly (readonly [number, number])[]; readonly runs: number };
const RECIPES: readonly Recipe[] = [
  { out: FUEL!, n: 3, from: [[OIL!, 2], [SALT!, 1]], runs: 8 },
  { out: SHELL!, n: 4, from: [[PLATE!, 1], [ROCK!, 1]], runs: 16 },
  { out: HULL!, n: 2, from: [[METAL!, 1], [ROCK!, 2]], runs: 10 },
  { out: ENGINE!, n: 1, from: [[METAL!, 2], [SALT!, 2], [PLATE!, 2]], runs: 4 },
  { out: GUN!, n: 1, from: [[PLATE!, 3], [CRYSTAL!, 1]], runs: 4 },
  { out: SHIP!, n: 1, from: [[HULL!, 20], [ENGINE!, 4], [GUN!, 4]], runs: 0.35 },
];
const LODE_COST: readonly (readonly [number, number])[] = [[PLATE!, 20], [HULL!, 20], [ENGINE!, 2]];
const MAKER_COST: readonly (readonly [number, number])[] = [[PLATE!, 40], [ENGINE!, 4]];
const STEPS = 6;
const FEE = 0.03;

type Offer = { p: number; q: number; who: number; until: number };
type Trip = { to: number; good: number; q: number; paid: number; at: number; lost: boolean };
type Member = {
  id: number;
  joined: number;
  keen: number;
  hours: number;
  wit: number;
  money: number;
  store: Float64Array;
  brought: Float64Array;
  cost: Float64Array;
  lodes: Float64Array;
  makers: Float64Array;
  ships: number;
  busy: number;
  trips: Trip[];
  second: number;
  income: Float64Array;
  worthAtJoin: number;
};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : NaN);
const sum = (xs: Iterable<number>) => {
  let s = 0;
  for (const x of xs) s += x;
  return s;
};

export function run(people: number, days: number, rule: Rule, seed: number, corner = false) {
  const R = rng(seed);
  const cell = (port: number, good: number) => port * G + good;
  const asks: Offer[][] = Array.from({ length: P * G }, () => []);
  const ref = new Float64Array(P * G);
  for (let i = 0; i < P; i++)
    for (let g = 0; g < G; g++) {
      const home = LODES.find((l) => l.good === g)?.port;
      ref[cell(i, g)] = BASE[g]! * (home === undefined ? 1.1 : 1 + 0.16 * HOURS[home]![i]!);
    }
  const portStock = new Float64Array(P * G);
  const portNeed = new Float64Array(P * G);
  const portMoney = new Float64Array(P);
  const crewLeft = new Float64Array(P * G);
  const sold7 = new Float64Array(P * G);
  let made = 0;
  let burnt = 0;
  let step = 0;
  let memberValue = 0;
  let crewValue = 0;
  const wants: readonly (readonly [number, number])[] = [
    [FUEL!, 7],
    [SHELL!, 8],
    [HULL!, 4],
    [PLATE!, 1.5],
    [OIL!, 1],
    [ROCK!, 1.5],
    [SALT!, 1.5],
    [METAL!, 1.5],
    [ENGINE!, 0.6],
    [GUN!, 0.4],
  ];

  const members: Member[] = [];
  for (let id = 0; id < people; id++) {
    const late = id % 5 === 4;
    const keen = clamp(0.15 + 0.85 * R() ** 1.4, 0.15, 1);
    const hours = clamp(Math.exp(Math.log(0.9) + 0.8 * (R() + R() + R() - 1.5) * 1.6), 0.2, 7);
    const yard = clamp(Math.floor((1 - R()) ** -0.9), 1, 20);
    const lodes = new Float64Array(LODES.length);
    lodes[0] = Math.ceil(yard / 2);
    lodes[1] = Math.max(1, Math.floor(yard / 2));
    members.push({
      id,
      joined: late ? Math.floor(days / 2) : 0,
      keen,
      hours,
      wit: 0.5 + R(),
      money: 300,
      store: new Float64Array(P * G),
      brought: new Float64Array(P * G),
      cost: new Float64Array(P * G),
      lodes,
      makers: new Float64Array(P * RECIPES.length),
      ships: 1,
      busy: 0,
      trips: [],
      second: -1,
      income: new Float64Array(5),
      worthAtJoin: 0,
    });
  }
  let start = 300 * members.length;
  let handed = 0;

  const seen = (c: number, p: number, q: number) => {
    const w = clamp(q / 40, 0.01, 0.25);
    ref[c] = ref[c]! * (1 - w) + p * w;
  };
  const crewPrice = (c: number) => {
    const g = c % G;
    const near = LODES.some((l) => l.good === g && l.port === Math.floor(c / G));
    return near ? clamp(ref[c]! * 1.1, BASE[g]! * 1.25, BASE[g]! * 3) : clamp(ref[c]! * 1.2, BASE[g]! * rule.imports, BASE[g]! * (rule.imports + 1.5));
  };
  const cheapest = (c: number) => {
    const o = asks[c]![0];
    const crew = crewLeft[c]! > 0.01 ? crewPrice(c) : Infinity;
    return Math.min(o ? o.p : Infinity, crew);
  };
  function earn(m: Member, c: number, q: number, p: number) {
    const b = Math.min(q, m.brought[c]!);
    if (b > 0) {
      m.income[2]! += b * (p * (1 - FEE) - m.cost[c]!);
      m.brought[c]! -= b;
    }
    m.income[c % G < FUEL! ? 0 : 1]! += (q - b) * p * (1 - FEE);
  }
  function buy(m: Member, c: number, want: number, most: number): number {
    let got = 0;
    const list = asks[c]!;
    while (want - got > 1e-6 && m.money > 0.01) {
      const o = list[0];
      const crew = crewLeft[c]! > 0.01 ? crewPrice(c) : Infinity;
      const p = Math.min(o ? o.p : Infinity, crew);
      if (!(p <= most)) break;
      const fromCrew = crew < (o ? o.p : Infinity);
      const q = Math.min(want - got, m.money / p, fromCrew ? crewLeft[c]! : o!.q);
      if (q <= 1e-9) break;
      m.money -= q * p;
      got += q;
      seen(c, p, q);
      if (fromCrew) {
        crewLeft[c]! -= q;
        burnt += q * p;
        crewValue += q * p;
      } else {
        const s = members[o!.who]!;
        s.money += q * p * (1 - FEE);
        earn(s, c, q, p);
        burnt += q * p * FEE;
        memberValue += q * p;
        sold7[c]! += q;
        o!.q -= q;
        if (o!.q <= 1e-6) list.shift();
      }
    }
    m.store[c]! += got;
    return got;
  }
  const portBid = (c: number) => {
    const need = portNeed[c]!;
    if (need <= 0) return 0;
    const p = Math.floor(c / G);
    if (portMoney[p]! < 1) return 0;
    const home = LODES.find((l) => l.good === c % G)?.port;
    const far = home === undefined ? 1.15 : 1 + 0.2 * HOURS[home]![p]!;
    return BASE[c % G]! * far * clamp(1.5 - 0.45 * (portStock[c]! / need), 0.35, 1.5);
  };
  function sell(m: Member, c: number, q: number, least: number): number {
    let gone = 0;
    while (q - gone > 1e-6) {
      const p = portBid(c);
      if (p <= 0 || p < least) break;
      const port = Math.floor(c / G);
      const n = Math.min(q - gone, Math.max(0.5, portNeed[c]! / 8), portMoney[port]! / p);
      if (n <= 1e-6) break;
      portMoney[port]! -= n * p;
      portStock[c]! += n;
      m.money += n * p * (1 - FEE);
      earn(m, c, n, p);
      made += n * p;
      burnt += n * p * FEE;
      memberValue += n * p;
      sold7[c]! += n;
      seen(c, p, n);
      gone += n;
    }
    m.store[c]! -= gone;
    return gone;
  }
  function list(m: Member, c: number, q: number, floor: number) {
    if (q < 0.05) return;
    const l = asks[c]!;
    const best = l[0]?.p ?? Infinity;
    const p = Math.max(floor, Math.min(ref[c]! * (0.97 + 0.08 * R()), best * 0.995));
    m.store[c]! -= q;
    const o = { p, q, who: m.id, until: step + STEPS * 3 };
    let k = l.length;
    while (k > 0 && l[k - 1]!.p > p) k--;
    l.splice(k, 0, o);
  }
  const worth = (m: Member) => {
    let w = m.money + m.ships * rule.size * BASE[SHIP!]!;
    for (let c = 0; c < P * G; c++) if (m.store[c]! > 0) w += m.store[c]! * BASE[c % G]!;
    for (const t of m.trips) w += t.q * BASE[t.good]!;
    w += sum(m.lodes) * 305 + sum(m.makers) * 310;
    return w;
  };
  const listed = new Float64Array(people);
  const lodeTotal = new Float64Array(LODES.length);
  const index: number[] = [];
  const daily: number[][] = Array.from({ length: P * G }, () => []);
  const supply: number[] = [];
  let stocked = 0;
  let stockedByMembers = 0;
  let looked = 0;
  let cornerPaid = 0;
  let shipPay = 0;
  let shipDays = 0;
  let haulAt = 0;
  let cornerGot = 0;
  let cornerQ = 0;
  let cornerPeak = 0;
  let cornerBack = -1;
  let cornerWho = -1;
  const cornerDay = Math.floor(days * 0.75);
  const cornerCell = cell(3, FUEL!);
  let cornerBefore = 0;

  for (let day = 0; day < days; day++) {
    const here = members.filter((m) => m.joined <= day);
    const n = here.length;
    for (const m of here) if (m.joined === day) m.worthAtJoin = worth(m);
    for (let p = 0; p < P; p++) {
      const budget = 140 + 34 * n * (p === 0 ? 1.4 : 1) * 0.5;
      portMoney[p] = Math.min(portMoney[p]! + budget, budget * 2);
      for (const [g, per] of wants) {
        const c = cell(p, g);
        portNeed[c] = per * (2 + 0.5 * n);
        portStock[c] = Math.max(0, portStock[c]! - portNeed[c]! * 0.45);
      }
    }
    for (let c = 0; c < P * G; c++) {
      sold7[c]! *= 6 / 7;
      const g = c % G;
      const need = (portNeed[c]! || 2) + (g === SHIP ? 0.4 : 4);
      crewLeft[c] = Math.max(0, need * 1.2 - sold7[c]! / 7) * (g === SHIP ? 0.5 : 1);
    }
    lodeTotal.fill(0);
    for (const m of here) for (let k = 0; k < LODES.length; k++) lodeTotal[k]! += m.lodes[k]!;
    const room = LODES.map((_, k) => (k < 2 ? 1e9 : rule.fieldsGrow ? 6 + 1.6 * n : 30));

    if (corner && day === cornerDay) {
      const rich = here.reduce((a, b) => (a.money > b.money ? a : b));
      cornerWho = rich.id;
      cornerBefore = ref[cornerCell]!;
      const had = rich.money;
      rich.store[cornerCell] = 0;
      cornerQ = buy(rich, cornerCell, 1e9, cornerBefore * 3);
      cornerPaid = had - rich.money;
      const l = asks[cornerCell]!;
      l.unshift({ p: cornerBefore * 3, q: cornerQ, who: rich.id, until: step + STEPS * 12 });
      l.sort((a, b) => a.p - b.p);
      rich.store[cornerCell] = 0;
    }

    let ways: Way[] = [];
    for (let s = 0; s < STEPS; s++, step++) {
      for (let c = 0; c < P * G; c++) {
        const l = asks[c]!;
        for (let i = l.length - 1; i >= 0; i--)
          if (l[i]!.until <= step) {
            members[l[i]!.who]!.store[c]! += l[i]!.q;
            l.splice(i, 1);
          }
      }
      ways = [];
      for (let i = 0; i < P; i++)
        for (let g = 0; g < G; g++) {
          const c = cell(i, g);
          const from = cheapest(c);
          if (from === Infinity) continue;
          for (let j = 0; j < P; j++) {
            if (i === j) continue;
            const d = cell(j, g);
            const to = Math.max(portBid(d), Math.min(ref[d]!, cheapest(d) * 0.98)) * (1 - FEE);
            const hold = (HOLD * rule.size) / BULK[g]!;
            const cost = (rule.fuelled ? HOURS[i]![j]! * rule.size ** 0.75 * ref[cell(i, FUEL!)]! : 0) + HOURS[i]![j]! * rule.wear * rule.size * BASE[HULL!]!;
            const per = ((to - from) * hold - cost) / (HOURS[i]![j]! + 1);
            if (per > 0) ways.push({ i, j, g, per });
          }
        }
      ways.sort((a, b) => b.per - a.per);

      const order = here.map((m) => m.id);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(R() * (i + 1));
        [order[i], order[j]] = [order[j]!, order[i]!];
      }
      for (const id of order) {
        const m = members[id]!;
        for (let k = 0; k < LODES.length; k++) {
          if (!m.lodes[k]) continue;
          const L = LODES[k]!;
          const thin = Math.min(1, room[k]! / Math.max(1, lodeTotal[k]!));
          const q = (m.lodes[k]! * L.rate * thin) / STEPS;
          m.store[cell(L.port, L.good)]! += q;
        }
        for (let k = 0; k < m.makers.length; k++) {
          const count = m.makers[k]!;
          if (!count) continue;
          const port = Math.floor(k / RECIPES.length);
          const r = RECIPES[k % RECIPES.length]!;
          const runs = (count * r.runs) / STEPS;
          const worthOut = Math.max(portBid(cell(port, r.out)), ref[cell(port, r.out)]!) * r.n * (1 - FEE);
          const costIn = sum(r.from.map(([g, q]) => q * Math.min(cheapest(cell(port, g)), ref[cell(port, g)]! * 1.3)));
          if (worthOut < costIn) continue;
          for (const [g, q] of r.from) {
            const c = cell(port, g);
            const lack = q * runs - m.store[c]!;
            if (lack > 0) buy(m, c, lack, (ref[c]! * worthOut) / Math.max(costIn, 0.01));
          }
          const can = Math.min(runs, ...r.from.map(([g, q]) => m.store[cell(port, g)]! / q));
          if (can <= 0) continue;
          for (const [g, q] of r.from) m.store[cell(port, g)]! -= q * can;
          m.store[cell(port, r.out)]! += r.n * can;
          m.income[1]! -= can * costIn;
        }
        for (let t = m.trips.length - 1; t >= 0; t--) {
          const trip = m.trips[t]!;
          if (trip.at > step) continue;
          m.trips.splice(t, 1);
          m.busy--;
          if (trip.lost) {
            if (m.ships > 1) m.ships--;
            continue;
          }
          const c = cell(trip.to, trip.good);
          m.store[c]! += trip.q;
          const all = m.brought[c]! + trip.q;
          m.cost[c] = (m.brought[c]! * m.cost[c]! + trip.paid) / all;
          m.brought[c] = all;
          const gone = sell(m, c, trip.q, (trip.paid / trip.q) * 0.9);
          list(m, c, trip.q - gone, (trip.paid / trip.q) * 0.9);
        }
        let free = m.ships - m.busy;
        for (let w = 0; w < ways.length && free > 0; w++) {
          const way = ways[Math.min(ways.length - 1, Math.floor(R() * Math.min(6, ways.length)))]!;
          const c = cell(way.i, way.g);
          const d = cell(way.j, way.g);
          const to = Math.max(portBid(d), ref[d]!) * (1 - FEE);
          const hold = (HOLD * rule.size) / BULK[way.g]!;
          const hours = HOURS[way.i]![way.j]!;
          const burn = rule.fuelled ? hours * rule.size ** 0.75 : 0;
          const f = cell(way.i, FUEL!);
          if (burn && m.store[f]! < burn) buy(m, f, burn - m.store[f]!, ref[f]! * 2.5);
          if (burn && m.store[f]! < burn) break;
          const had = m.money;
          const q = buy(m, c, hold, to * 0.94);
          if (q < hold * 0.1) {
            m.store[c]! -= 0;
            if (w > 8) break;
            continue;
          }
          m.store[f]! -= burn;
          if (rule.wear) {
            const h = cell(way.i, HULL!);
            const due = hours * rule.wear * rule.size;
            if (m.store[h]! < due) buy(m, h, due * 4, ref[h]! * 2.5);
            m.store[h] = Math.max(0, m.store[h]! - due);
          }
          m.store[c]! -= q;
          const risky = way.i === 4 || way.j === 4;
          m.trips.push({
            to: way.j,
            good: way.g,
            q,
            paid: had - m.money,
            at: step + Math.max(1, Math.ceil(hours / 4)),
            lost: rule.losses && risky && R() < 0.05,
          });
          m.busy++;
          free--;
        }
        for (let c = 0; c < P * G; c++) {
          const q = m.store[c]!;
          if (q < 0.5 && !(c % G === SHIP && q >= 1)) continue;
          const port = Math.floor(c / G);
          const g = c % G;
          let keep = 0;
          for (let k = 0; k < RECIPES.length; k++)
            if (m.makers[port * RECIPES.length + k]) for (const [f, x] of RECIPES[k]!.from) if (f === g) keep += x * RECIPES[k]!.runs * m.makers[port * RECIPES.length + k]! * 0.5;
          if (g === FUEL) keep += 6;
          const spare = q - keep;
          if (spare <= 0.5 && g !== SHIP) continue;
          const gone = sell(m, c, spare, ref[c]! * 0.9);
          if (R() < 0.35) list(m, c, spare - gone, BASE[g]! * 0.45);
        }
      }
      for (let p = 0; p < P; p++)
        for (const g of [FUEL!, SHELL!, HULL!]) {
          looked++;
          const c = cell(p, g);
          const ours = sum(asks[c]!.filter((o) => o.p <= BASE[g]! * 2.2).map((o) => o.q));
          if (ours >= 6) stockedByMembers++;
          if (ours >= 6 || (crewLeft[c]! >= 6 && crewPrice(c) <= BASE[g]! * 2.2)) stocked++;
        }
      if (cornerWho >= 0 && day < cornerDay + 25) {
        cornerPeak = Math.max(cornerPeak, ref[cornerCell]! / cornerBefore);
        if (cornerBack < 0 && step > cornerDay * STEPS + 2 && ref[cornerCell]! < cornerBefore * 1.15) cornerBack = step / STEPS - cornerDay;
      }
    }

    if (day >= days / 2) shipDays += sum(here.map((m) => m.ships));
    if (day === Math.floor(days / 2)) {
      shipPay = 0;
      haulAt = sum(members.map((m) => m.income[2]!));
    }
    const flown = sum(here.map((m) => Math.max(0, m.ships - 1)));
    const wage = rule.wages * rule.size ** 0.75 * (rule.pool ? Math.max(0.6, ((flown * rule.size ** 0.75) / (4 + rule.pool * n)) ** 2) : 1);
    for (const m of here) {
      if (rule.wages) {
        const pay = Math.min(m.money, wage * Math.max(0, m.ships - 1));
        m.money -= pay;
        burnt += pay;
        shipPay += pay;
        if (pay < wage * Math.max(0, m.ships - 1) * 0.5 && m.ships - m.busy > 0 && m.ships > 1) {
          m.ships--;
          m.store[cell(3, SHIP!)]! += rule.size;
        }
      }
      if (R() > m.keen) continue;
      let left = m.hours * (0.5 + R());
      while (left > 0.3) {
        left -= 1;
        const deep = R() < 0.25 && m.ships > 0;
        const p = deep ? 4 : 3;
        const shells = deep ? 9 : 4;
        const fuel = deep ? 5 : 2;
        const hull = deep ? 1.6 : 0.5;
        const cost = shells * ref[cell(p, SHELL!)]! + fuel * ref[cell(p, FUEL!)]! + hull * ref[cell(p, HULL!)]!;
        const pays = (deep ? 120 : 48) * m.wit;
        if (pays > cost * 1.1 && portMoney[p]! > pays) {
          const need: [number, number][] = [
            [SHELL!, shells],
            [FUEL!, fuel],
            [HULL!, hull],
          ];
          let ok = true;
          for (const [g, q] of need) {
            const c = cell(p, g);
            if (m.store[c]! < q) buy(m, c, q - m.store[c]!, ref[c]! * 2.5);
            if (m.store[c]! < q * 0.7) ok = false;
          }
          if (ok) {
            for (const [g, q] of need) m.store[cell(p, g)] = Math.max(0, m.store[cell(p, g)]! - q);
            portMoney[p]! -= pays;
            m.money += pays;
            made += pays;
            m.income[3]! += pays - cost;
            m.store[cell(p, ROCK!)]! += 3;
            if (deep) m.store[cell(p, CRYSTAL!)]! += 2 * m.wit;
            if (deep && rule.losses && R() < 0.035 && m.ships > 1) m.ships--;
            continue;
          }
        }
        const L = LODES[2 + Math.floor(R() * 4)]!;
        m.store[cell(L.port, L.good)]! += L.rate * 0.5 * m.wit;
      }
      for (let tries = 0; tries < 4; tries++) {
        type Plan = { cost: number; back: number; make: () => boolean };
        const plans: Plan[] = [];
        const at = (port: number, list: readonly (readonly [number, number])[]) =>
          sum(list.map(([g, q]) => q * Math.min(cheapest(cell(port, g)), BASE[g]! * 4)));
        const take = (port: number, list: readonly (readonly [number, number])[]) => {
          for (const [g, q] of list) {
            const c = cell(port, g);
            if (m.store[c]! < q) buy(m, c, q - m.store[c]!, BASE[g]! * 4);
          }
          if (list.some(([g, q]) => m.store[cell(port, g)]! < q - 1e-6)) return false;
          for (const [g, q] of list) m.store[cell(port, g)]! -= q;
          return true;
        };
        for (let k = 2; k < LODES.length; k++) {
          const L = LODES[k]!;
          const thin = Math.min(1, room[k]! / Math.max(1, lodeTotal[k]! + 1));
          const gain = L.rate * thin * Math.max(portBid(cell(L.port, L.good)), ref[cell(L.port, L.good)]!) * 0.9;
          const cost = at(L.port, LODE_COST);
          plans.push({ cost, back: cost / Math.max(gain, 0.01), make: () => take(L.port, LODE_COST) && ((m.lodes[k]! += 1), (lodeTotal[k]! += 1), true) });
        }
        for (let p = 0; p < P; p++)
          for (let k = 0; k < RECIPES.length; k++) {
            const r = RECIPES[k]!;
            const out = ref[cell(p, r.out)]! * r.n * (1 - FEE);
            const from = sum(r.from.map(([g, q]) => q * Math.min(cheapest(cell(p, g)), BASE[g]! * 4)));
            const gain = (out - from) * r.runs * 0.8;
            if (gain <= 0) continue;
            const cost = at(p, MAKER_COST);
            plans.push({ cost, back: cost / gain, make: () => take(p, MAKER_COST) && ((m.makers[p * RECIPES.length + k]! += 1), true) });
          }
        const best = ways.length ? ways[Math.min(ways.length - 1, 4)]!.per : 0;
        const gain = best * 24 * 0.35 - wage;
        let where = 0;
        for (let p = 1; p < P; p++) if (cheapest(cell(p, SHIP!)) < cheapest(cell(where, SHIP!))) where = p;
        const price = cheapest(cell(where, SHIP!));
        if (gain > 0 && price < Infinity)
          plans.push({
            cost: price * rule.size,
            back: (price * rule.size) / gain,
            make: () => {
              const c = cell(where, SHIP!);
              if (buy(m, c, rule.size, price * 1.05) < rule.size * 0.999) {
                return false;
              }
              m.store[c]! -= rule.size;
              m.ships++;
              if (m.second < 0) m.second = day;
              return true;
            },
          });
        const good = plans
          .filter((x) => x.back < 35)
          .map((x) => ({ x, by: x.back * (0.8 + 0.4 * R()) }))
          .sort((a, b) => a.by - b.by);
        const pick = good[0]?.x;
        if (!pick || pick.cost * 1.15 > m.money || !pick.make()) break;
      }
    }
    listed.fill(0);
    for (let c = 0; c < P * G; c++) for (const o of asks[c]!) listed[o.who]! += o.q * BASE[c % G]!;
    for (let c = 0; c < P * G; c++) daily[c]!.push(ref[c]!);
    index.push(sum([...ref].map((r, c) => r / BASE[c % G]!)) / (P * G));
    supply.push(sum(here.map((m) => m.money)) / n);
    handed = sum(here.map((m) => m.money));
  }
  const all = members.filter((m) => m.joined < days);
  const drift = sum(all.map((m) => m.money)) - (start + made - burnt);
  const worths = all.map((m) => worth(m) + listed[m.id]!).sort((a, b) => b - a);
  const total = sum(worths);
  const swings: number[] = [];
  for (let c = 0; c < P * G; c++) {
    const d = daily[c]!.slice(-40);
    const rel = d.slice(1).map((x, i) => Math.abs(Math.log(x / d[i]!)));
    swings.push(sum(rel) / rel.length);
  }
  const old = all.filter((m) => m.joined === 0);
  const fresh = all.filter((m) => m.joined > 0);
  const wait = (list: Member[]) => median(list.map((m) => (m.second < 0 ? 999 : m.second - m.joined)));
  const got = [0, 1, 2, 3, 4].map((k) => sum(all.map((m) => m.income[k]!)));
  const earned = sum(got);
  if (corner) {
    const m = members[cornerWho]!;
    cornerGot = m ? 1 : 0;
  }
  return {
    drift,
    perShip: (got[2]! - haulAt - shipPay) / Math.max(1, shipDays),
    top1: worths[0]! / total,
    top3: sum(worths.slice(0, 3)) / total,
    tenth: sum(worths.slice(0, Math.ceil(worths.length / 10))) / total,
    median: median(worths),
    richest: worths[0]!,
    swing: median(swings) * 100,
    prices: index.at(-1)! / index[Math.floor(days / 3)]!,
    level: index.at(-1)!,
    money: supply.at(-1)! / supply[Math.floor(days / 3)]!,
    stocked: stocked / looked,
    ours: stockedByMembers / looked,
    crews: crewValue / (crewValue + memberValue),
    waitOld: wait(old),
    waitNew: wait(fresh),
    never: all.filter((m) => m.second < 0).length / all.length,
    ships: sum(all.map((m) => m.ships)) / all.length,
    mostShips: Math.max(...all.map((m) => m.ships)),
    dig: got[0]! / earned,
    make: got[1]! / earned,
    haul: got[2]! / earned,
    hunt: got[3]! / earned,
    hand: got[4]! / earned,
    cornerPeak,
    cornerBack,
    cornerPaid,
    cornerQ,
    cornerGot,
    handed,
  };
}

const COST: Rule = { name: "A fleets cost, crews import cheap", wages: 9, wear: 0.08, fuelled: true, losses: true, fieldsGrow: true, pool: 0, size: 1, imports: 1.5 };
const FREE: Rule = { ...COST, name: "B fleets fly free", wages: 0, wear: 0, fuelled: false, losses: false, imports: 2.2 };
const DEAR: Rule = { ...COST, name: "C fleets cost, imports dear", imports: 2.2 };
const SMALL: Rule = { ...DEAR, name: "D like C, small ships exist", size: 0.25 };
const CREW: Rule = { ...SMALL, name: "E like D, crew are scarce", pool: 1.2 };

if (import.meta.main) {
  const days = Number(process.argv[2] ?? 120);
  const seeds = Number(process.argv[3] ?? 5);
  const sizes = (process.argv[4] ?? "12,50,500").split(",").map(Number);
  const rules = [COST, FREE, DEAR, SMALL, CREW];
  const out: Record<string, unknown>[] = [];
  for (const rule of rules)
    for (const n of sizes) {
      const t = performance.now();
      const rs = Array.from({ length: seeds }, (_, i) => run(n, days, rule, 1000 + i * 77 + n));
      const mid = (f: (r: (typeof rs)[number]) => number) => median(rs.map(f));
      const pct = (f: (r: (typeof rs)[number]) => number) => Math.round(mid(f) * 100);
      out.push({
        rule: rule.name,
        n,
        "top1%": pct((r) => r.top1),
        "top tenth%": pct((r) => r.tenth),
        "swing%/day": +mid((r) => r.swing).toFixed(1),
        "price x": +mid((r) => r.prices).toFixed(2),
        "money x": +mid((r) => r.money).toFixed(2),
        "stocked%": pct((r) => r.stocked),
        "by members%": pct((r) => r.ours),
        "crews%": pct((r) => r.crews),
        "2nd ship old": mid((r) => r.waitOld),
        "2nd ship new": mid((r) => r.waitNew),
        "never%": pct((r) => r.never),
        ships: +mid((r) => r.ships).toFixed(1),
        most: mid((r) => r.mostShips),
        "ship pays/day": +mid((r) => r.perShip).toFixed(1),
        "raw/made/haul/hunt": [pct((r) => r.dig), pct((r) => r.make), pct((r) => r.haul), pct((r) => r.hunt)].join("/"),
        drift: +Math.max(...rs.map((r) => Math.abs(r.drift))).toFixed(4),
        s: +((performance.now() - t) / 1000).toFixed(1),
      });
    }
  console.table(out);
  console.log("CORNER: the richest buys all fuel at the belt and asks 3x");
  const c: Record<string, unknown>[] = [];
  for (const n of sizes) {
    const rs = Array.from({ length: seeds }, (_, i) => run(n, days, CREW, 5000 + i * 31 + n, true));
    c.push({
      n,
      "peak x": +median(rs.map((r) => r.cornerPeak)).toFixed(2),
      "days until normal": +median(rs.map((r) => (r.cornerBack < 0 ? 99 : r.cornerBack))).toFixed(1),
      bought: Math.round(median(rs.map((r) => r.cornerQ))),
      paid: Math.round(median(rs.map((r) => r.cornerPaid))),
    });
  }
  console.table(c);
}
