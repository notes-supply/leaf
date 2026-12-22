use crate::design::{CELLS, Design, H, Layout, NONE, Orders, PLATE, W, cell, person, size, spot};
use crate::parts::{Flow, Kind, Person};
use serde::{Deserialize, Serialize};

mod space;

pub const TICKS: u32 = 20;
pub const DT: f32 = 0.05;
pub const THRUST: f32 = 420.0;
pub const SHED: f32 = 0.1;
pub const SILENT: f32 = 10.0;
pub const LAST: u32 = 150 * TICKS;

const HULL: f32 = 6.0;
const WALL: f32 = 4.0;
const CELL_HP: f32 = 80.0;
const PLATE_HP: f32 = 85.0;
const WORKS_AT: f32 = 0.4;

const BOLT: f32 = 51.0;
const BOLT_SPEED: f32 = 170.0;
const SHELL: f32 = 26.0;
const SHELL_SPEED: f32 = 29.0;
const SHELL_REACH: f32 = 1.6;
const MISSILE: f32 = 34.0;
const MISSILE_SPEED: f32 = 27.0;
const MISSILE_REACH: f32 = 1.5;
const BURN: f32 = 300.0;
const PELLET: f32 = 5.0;
const SCATTER_RANGE: f32 = 13.0;

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Shot {
    Bolt,
    Shell,
    Missile,
    Beam,
    Pellet,
    Blast,
    Heat,
    Fire,
    Broke,
    Rock,
    Ship,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum State {
    Works,
    Broken,
    Gone,
    Hot,
    NoPower,
    NoCharges,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum What {
    Broken,
    Gone,
    Fixed,
    TooHot,
    Cooled,
    LineCut,
    LineFixed,
    BlewUp,
    Fire,
    FireOut,
    Hurt,
    Down,
    BrokeOff,
    Quiet,
    Speaks,
    Empty,
    Flat,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Event {
    pub t: u32,
    pub side: u8,
    pub what: What,
    pub part: Option<u16>,
    pub other: Option<u16>,
    pub flow: Option<Flow>,
    pub state: Option<State>,
    pub who: Option<u8>,
    pub by: Option<Shot>,
    pub x: f32,
    pub y: f32,
    pub because: Option<u32>,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Track {
    pub t: u32,
    pub side: u8,
    pub kind: Shot,
    pub x0: f32,
    pub y0: f32,
    pub x1: f32,
    pub y1: f32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "do", rename_all = "snake_case")]
pub enum Command {
    Orders { side: u8, orders: Orders },
    Target { side: u8, part: Option<u16> },
    Post { side: u8, who: u8, part: Option<u16> },
    Course { side: u8, to: Option<(f32, f32)> },
    Steer { side: u8, push: (f32, f32) },
    GiveUp { side: u8 },
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum End {
    Left,
    Right,
    Nobody,
}

pub struct Rng(u32);

impl Rng {
    pub fn new(seed: u32) -> Rng {
        Rng(seed.wrapping_mul(0x9E37_79B9) | 1)
    }

    pub fn bits(&mut self) -> u32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        self.0
    }

    pub fn f(&mut self) -> f32 {
        (self.bits() >> 8) as f32 / 16_777_216.0
    }

    pub fn swing(&mut self) -> f32 {
        self.f() + self.f() - 1.0
    }

    pub fn below(&mut self, n: usize) -> usize {
        self.bits() as usize % n.max(1)
    }
}

#[derive(Clone)]
pub struct Unit {
    pub id: u16,
    pub kind: Kind,
    pub x: i8,
    pub y: i8,
    pub w: i8,
    pub h: i8,
    pub turn: u8,
    pub cells: Vec<u8>,
    pub hp: f32,
    pub temp: f32,
    pub load: f32,
    pub stored: f32,
    pub charges: i32,
    pub share: f32,
    pub busy: f32,
    pub want: f32,
    pub state: State,
    pub gone: bool,
    pub hot: bool,
    pub net: u8,
    pub feed: u8,
    pub crewed: Option<u8>,
    pub target: Option<u8>,
    pub why: Option<u32>,
    pub quiet: bool,
}

impl Unit {
    pub fn middle(&self) -> (f32, f32) {
        (self.x as f32 + self.w as f32 / 2.0, self.y as f32 + self.h as f32 / 2.0)
    }
}

#[derive(Clone)]
pub struct Wire {
    pub a: u8,
    pub b: u8,
    pub flow: Flow,
    pub path: Vec<u8>,
    pub cut: Option<u8>,
    pub why: Option<u32>,
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Task {
    Idle,
    Post(u8),
    Fix(u8),
    Splice(u8),
    Douse(u8),
    Patch(u8),
    Rest(u8),
}

#[derive(Clone)]
pub struct Mate {
    pub who: u8,
    pub skills: &'static Person,
    pub x: f32,
    pub y: f32,
    pub hp: f32,
    pub post: Option<u16>,
    pub task: Task,
    pub path: Vec<u8>,
    pub at_work: bool,
    pub facing: f32,
    pub climbing: bool,
}

#[derive(Clone)]
pub struct Ship {
    pub layout: Layout,
    pub units: Vec<Unit>,
    pub wires: Vec<Wire>,
    pub crew: Vec<Mate>,
    pub hp: [f32; CELLS],
    pub heat: [f32; CELLS],
    pub hole: [bool; CELLS],
    pub fire: [bool; CELLS],
    pub holds: [f32; CELLS],
    pub air: Vec<f32>,
    pub size: Vec<f32>,
    pub orders: Orders,
    pub target: Option<u16>,
    pub focus: Option<u8>,
    pub x: f32,
    pub y: f32,
    pub vx: f32,
    pub vy: f32,
    pub cos: f32,
    pub sin: f32,
    pub spin: f32,
    pub way: f32,
    pub flip: f32,
    pub push: [f32; 4],
    pub used: [f32; 4],
    pub mass: f32,
    pub silent: f32,
    pub cx: f32,
    pub cy: f32,
    pub top: f32,
    pub reach: f32,
    pub course: Option<(f32, f32)>,
    pub steer: (f32, f32),
    pub gave_up: bool,
    round: f32,
    links: [[f32; CELLS]; 2],
    faces: [f32; CELLS],
    dirty: bool,
    warmed: Vec<(u8, u16)>,
}

pub struct Flying {
    pub kind: Shot,
    pub side: u8,
    pub x: f32,
    pub y: f32,
    pub vx: f32,
    pub vy: f32,
    pub age: f32,
    pub hp: f32,
    pub gun: u16,
    pub aim: Option<u8>,
}

pub struct Beam {
    pub side: u8,
    pub x0: f32,
    pub y0: f32,
    pub x1: f32,
    pub y1: f32,
    pub power: f32,
}

#[derive(Clone, Copy)]
pub struct Rock {
    pub x: f32,
    pub y: f32,
    pub r: f32,
}

#[derive(Clone, Copy)]
pub struct Cloud {
    pub x: f32,
    pub y: f32,
    pub vx: f32,
    pub vy: f32,
    pub r: f32,
    pub age: f32,
}

pub struct Fight {
    pub t: u32,
    pub ships: [Ship; 2],
    pub rocks: Vec<Rock>,
    pub clouds: Vec<Cloud>,
    pub shots: Vec<Flying>,
    pub beams: Vec<Beam>,
    pub events: Vec<Event>,
    pub tracks: Vec<Track>,
    pub bangs: Vec<[f32; 7]>,
    pub end: Option<End>,
    rng: Rng,
}

impl Ship {
    pub fn new(d: &Design) -> Ship {
        let layout = d.layout();
        let units: Vec<Unit> = d
            .parts
            .iter()
            .map(|p| {
                let s = p.kind.spec();
                Unit {
                    id: p.id,
                    kind: p.kind,
                    x: p.x,
                    y: p.y,
                    w: size(p.kind, p.turn).0,
                    h: size(p.kind, p.turn).1,
                    turn: p.turn,
                    cells: p.cells().map(|c| c as u8).collect(),
                    hp: s.hp,
                    temp: 0.0,
                    load: 0.0,
                    stored: s.stores,
                    charges: s.charges,
                    share: 0.0,
                    busy: 0.0,
                    want: 0.0,
                    state: State::Works,
                    gone: false,
                    hot: false,
                    net: 0,
                    feed: 0,
                    crewed: None,
                    target: None,
                    why: None,
                    quiet: false,
                }
            })
            .collect();
        let at = |id: u16| d.parts.iter().position(|p| p.id == id).map(|i| i as u8);
        let wires = d
            .lines
            .iter()
            .filter_map(|l| {
                let (a, b) = (at(l.a)?, at(l.b)?);
                Some(Wire {
                    a,
                    b,
                    flow: d.flow(l)?,
                    path: d.route(&layout, l)?,
                    cut: None,
                    why: None,
                })
            })
            .collect();
        let beds: Vec<(f32, f32)> = d
            .parts
            .iter()
            .filter(|p| p.kind == Kind::Cabin)
            .map(|p| (p.x as f32, p.y as f32))
            .collect();
        let crew = d
            .crew
            .iter()
            .enumerate()
            .map(|(i, h)| {
                let start = h
                    .post
                    .and_then(|id| d.part(id))
                    .map(|p| {
                        let (x, y) = stand(&layout, p.x + size(p.kind, p.turn).0 / 2, p.y);
                        (x as f32, y as f32)
                    })
                    .or_else(|| beds.get(i / 2).copied())
                    .unwrap_or((0.0, 0.0));
                Mate {
                    who: h.who,
                    skills: person(h),
                    x: start.0,
                    y: start.1,
                    hp: 100.0,
                    post: h.post,
                    task: Task::Idle,
                    path: vec![],
                    at_work: false,
                    facing: 1.0,
                    climbing: false,
                }
            })
            .collect();
        let mut hp = [0.0; CELLS];
        let mut holds = [1.5; CELLS];
        let (mut left, mut right, mut top, mut bottom) = (W as f32, 0.0f32, H as f32, 0.0f32);
        for c in 0..CELLS {
            if layout.room[c] == NONE {
                continue;
            }
            hp[c] = if layout.room[c] == PLATE { PLATE_HP } else { CELL_HP };
            if layout.room[c] == PLATE {
                holds[c] = 3.0;
            }
            if layout.part[c] != NONE {
                holds[c] = units[layout.part[c] as usize].kind.spec().holds;
            }
            let (x, y) = spot(c);
            left = left.min(x as f32);
            right = right.max(x as f32 + 1.0);
            top = top.min(y as f32);
            bottom = bottom.max(y as f32 + 1.0);
        }
        let size: Vec<f32> = d.rooms.iter().map(|r| r.w as f32 * r.h as f32).collect();
        let mut ship = Ship {
            layout,
            units,
            wires,
            crew,
            hp,
            heat: [0.0; CELLS],
            hole: [false; CELLS],
            fire: [false; CELLS],
            holds,
            air: vec![1.0; size.len()],
            size,
            orders: d.orders,
            target: None,
            focus: None,
            x: 0.0,
            y: 0.0,
            vx: 0.0,
            vy: 0.0,
            cos: 1.0,
            sin: 0.0,
            spin: 0.0,
            way: 1.0,
            flip: 0.0,
            push: [0.0; 4],
            used: [0.0; 4],
            mass: d.mass(),
            silent: 0.0,
            cx: (left + right) / 2.0,
            cy: (top + bottom) / 2.0,
            top,
            reach: ((right - left) * (right - left) + (bottom - top) * (bottom - top)).sqrt() / 2.0,
            course: None,
            steer: (0.0, 0.0),
            gave_up: false,
            round: 1.0,
            links: [[0.0; CELLS]; 2],
            faces: [0.0; CELLS],
            dirty: true,
            warmed: vec![],
        };
        ship.rebuild();
        ship
    }

    fn rebuild(&mut self) {
        self.dirty = false;
        for c in 0..CELLS {
            let (x, y) = spot(c);
            self.links[0][c] = self.link(c, cell(x + 1, y));
            self.links[1][c] = self.link(c, cell(x, y + 1));
            self.faces[c] = 0.0;
            if self.layout.room[c] != NONE {
                for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                    if !self.layout.solid(x + dx, y + dy) {
                        self.faces[c] += 1.0;
                    }
                }
            }
        }
        self.nets(Flow::Power);
        self.nets(Flow::Charges);
    }

    fn link(&self, a: usize, b: Option<usize>) -> f32 {
        let Some(b) = b else { return 0.0 };
        let l = &self.layout;
        if l.room[a] == NONE || l.room[b] == NONE {
            return 0.0;
        }
        if l.part[a] != NONE && l.part[a] == l.part[b] {
            return 5.0;
        }
        match (l.room[a] == PLATE, l.room[b] == PLATE) {
            (true, true) => 0.8,
            (true, false) | (false, true) => 0.22,
            _ if l.room[a] == l.room[b] => 0.2,
            _ => 0.08,
        }
    }

    fn nets(&mut self, flow: Flow) {
        let n = self.units.len();
        let mut net: Vec<u8> = (0..n as u8).collect();
        let mut changed = true;
        while changed {
            changed = false;
            for w in &self.wires {
                if w.flow != flow || w.cut.is_some() {
                    continue;
                }
                let (a, b) = (w.a as usize, w.b as usize);
                let passes = |i: usize| !self.units[i].gone;
                if net[a] != net[b] && passes(a) && passes(b) {
                    let low = net[a].min(net[b]);
                    net[a] = low;
                    net[b] = low;
                    changed = true;
                }
            }
        }
        for (u, id) in self.units.iter_mut().zip(net) {
            match flow {
                Flow::Power => u.net = id,
                Flow::Charges => u.feed = id,
                Flow::Heat => {}
            }
        }
    }

    fn unit(&self, id: u16) -> Option<usize> {
        self.units.iter().position(|u| u.id == id)
    }

    pub fn able(&self) -> bool {
        self.units.iter().any(|u| u.kind.is_weapon() && u.state == State::Works)
    }

    fn pilot(&self) -> Option<u8> {
        self.units
            .iter()
            .find(|u| u.kind == Kind::Helm && u.state == State::Works)
            .map(|u| u.crewed.map_or(0, |c| 1 + self.crew[c as usize].skills.flying))
    }

    pub fn alive(&self) -> usize {
        self.crew.iter().filter(|m| m.hp > 0.0).count()
    }

    pub fn worth(&self) -> f32 {
        let (mut now, mut all) = (0.0, 0.0);
        for u in &self.units {
            let p = u.kind.spec().price as f32;
            all += p;
            if !u.gone && u.hp > 0.0 {
                now += p * u.hp / u.kind.spec().hp;
            }
        }
        now / all.max(1.0)
    }
}

pub fn stand(l: &Layout, x: i8, y: i8) -> (i8, i8) {
    let mut y = y;
    while !l.floor(x, y) {
        y += 1;
    }
    (x, y)
}

fn march(x: f32, y: f32, dx: f32, dy: f32, mut visit: impl FnMut(i8, i8, f32, f32) -> bool) {
    let (mut cx, mut cy) = (x.floor(), y.floor());
    let far = 1.0e9;
    let step = |d: f32| if d > 0.0 { 1.0 } else { -1.0 };
    let next = |p: f32, c: f32, d: f32| {
        if d > 0.0 {
            (c + 1.0 - p) / d
        } else if d < 0.0 {
            (c - p) / d
        } else {
            far
        }
    };
    let (mut tx, mut ty) = (next(x, cx, dx), next(y, cy, dy));
    let (sx, sy) = (if dx != 0.0 { (1.0 / dx).abs() } else { far }, if dy != 0.0 { (1.0 / dy).abs() } else { far });
    let mut t = 0.0;
    for _ in 0..80 {
        let inside = cx >= 0.0 && cy >= 0.0 && cx < W as f32 && cy < H as f32;
        if inside && !visit(cx as i8, cy as i8, x + dx * t, y + dy * t) {
            return;
        }
        if tx < ty {
            t = tx;
            tx += sx;
            cx += step(dx);
        } else {
            t = ty;
            ty += sy;
            cy += step(dy);
        }
        let leaving = (dx <= 0.0 && cx < 0.0)
            || (dx >= 0.0 && cx >= W as f32)
            || (dy > 0.0 && cy >= H as f32)
            || (dy < 0.0 && cy < 0.0);
        if leaving {
            return;
        }
    }
}

impl Fight {
    pub fn new(a: &Design, b: &Design, seed: u32) -> Fight {
        Fight::between(Ship::new(a), Ship::new(b), seed)
    }

    pub fn between(a: Ship, b: Ship, seed: u32) -> Fight {
        let mut f = Fight {
            t: 0,
            ships: [a, b],
            rocks: vec![],
            clouds: vec![],
            shots: vec![],
            beams: vec![],
            events: vec![],
            tracks: vec![],
            bangs: vec![],
            end: None,
            rng: Rng::new(seed),
        };
        f.set_out();
        f
    }

    pub fn command(&mut self, c: &Command) {
        match *c {
            Command::Orders { side, orders } => {
                let s = &mut self.ships[side as usize & 1];
                if s.orders.aim != orders.aim {
                    s.focus = None;
                    s.target = None;
                }
                s.orders = orders;
                s.course = None;
            }
            Command::Target { side, part } => {
                let s = &mut self.ships[side as usize & 1];
                s.target = part;
                s.focus = None;
            }
            Command::Post { side, who, part } => {
                let s = &mut self.ships[side as usize & 1];
                for m in &mut s.crew {
                    if m.post == part {
                        m.post = None;
                    }
                }
                if let Some(m) = s.crew.iter_mut().find(|m| m.who == who) {
                    m.post = part;
                    m.task = Task::Idle;
                    m.path.clear();
                }
            }
            Command::Course { side, to } => {
                let s = &mut self.ships[side as usize & 1];
                s.course = to;
                s.steer = (0.0, 0.0);
            }
            Command::Steer { side, push } => {
                let s = &mut self.ships[side as usize & 1];
                s.course = None;
                s.steer = push;
            }
            Command::GiveUp { side } => self.ships[side as usize & 1].gave_up = true,
        }
    }

    pub fn print(&self) -> u32 {
        let mut h = 2_166_136_261u32;
        let mut eat = |v: u32| h = (h ^ v).wrapping_mul(16_777_619);
        eat(self.t);
        for s in &self.ships {
            for v in [s.x, s.y, s.vx, s.vy, s.cos, s.sin, s.mass] {
                eat(v.to_bits());
            }
            for v in s.heat.iter().chain(&s.hp).chain(&s.air) {
                eat(v.to_bits());
            }
            for u in &s.units {
                eat(u.hp.to_bits());
            }
        }
        eat(self.events.len() as u32);
        h
    }

    pub fn run(&mut self) -> End {
        while self.end.is_none() {
            self.step();
        }
        self.end.unwrap()
    }

    pub fn step(&mut self) {
        if self.end.is_some() {
            return;
        }
        self.t += 1;
        self.beams.clear();
        for s in 0..2 {
            if self.ships[s].dirty {
                self.ships[s].rebuild();
            }
            self.power(s);
        }
        self.fly();
        for s in 0..2 {
            self.crew(s);
            self.shoot(s);
        }
        self.shots();
        if self.t.is_multiple_of(2) {
            for s in 0..2 {
                self.heat(s, DT * 2.0);
                self.air(s, DT * 2.0);
            }
        }
        for s in 0..2 {
            self.states(s);
        }
        self.drift();
        self.judge();
    }

    fn judge(&mut self) {
        let mut lost = [false; 2];
        for (s, ship) in self.ships.iter_mut().enumerate() {
            ship.silent = if ship.able() { 0.0 } else { ship.silent + DT };
            lost[s] = ship.silent >= SILENT || ship.gave_up;
        }
        self.end = match lost {
            [true, true] => Some(End::Nobody),
            [true, false] => Some(End::Right),
            [false, true] => Some(End::Left),
            _ if self.t >= LAST => Some(End::Nobody),
            _ => None,
        };
    }

    fn bang(&mut self, kind: f32, side: usize, from: (f32, f32), to: (f32, f32), size: f32) {
        self.bangs.push([kind, side as f32, from.0, from.1, to.0, to.1, size]);
    }

    fn tell(&mut self, side: usize, what: What, e: Event) -> u32 {
        self.events.push(Event {
            t: self.t,
            side: side as u8,
            what,
            ..e
        });
        self.events.len() as u32 - 1
    }

    fn power(&mut self, side: usize) {
        let mut flat = vec![];
        let ship = &mut self.ships[side];
        let n = ship.units.len();
        for u in &mut ship.units {
            let s = u.kind.spec();
            let ok = !u.gone && !u.hot && u.hp > s.hp * WORKS_AT;
            u.want = if !ok {
                0.0
            } else if u.kind.is_weapon() && u.kind != Kind::Burner && u.load >= 1.0 {
                s.draws * 0.1
            } else if u.kind == Kind::Engine && ship.used[u.turn as usize] < 0.05 {
                s.draws * 0.3
            } else {
                s.draws
            };
        }
        for net in 0..n as u8 {
            if ship.units[net as usize].net != net {
                continue;
            }
            let (mut supply, mut demand, mut spare, mut room) = (0.0, 0.0, 0.0, 0.0);
            let mut any = false;
            for u in ship.units.iter().filter(|u| u.net == net) {
                any = true;
                let s = u.kind.spec();
                let ok = !u.gone && !u.hot && u.hp > s.hp * WORKS_AT;
                demand += u.want;
                if ok && s.makes > 0.0 {
                    let hand = u.crewed.map_or(0.0, |c| 0.08 + 0.09 * ship.crew[c as usize].skills.machines as f32);
                    supply += s.makes * (1.0 + hand);
                }
                if ok && s.stores > 0.0 {
                    spare += (u.stored / DT).min(18.0);
                    room += ((s.stores - u.stored) / DT).min(6.0);
                }
            }
            if !any {
                continue;
            }
            let draw = (demand - supply).clamp(0.0, spare);
            let fill = (supply - demand).clamp(0.0, room);
            let share = if demand > 0.0 { ((supply + draw) / demand).min(1.0) } else { 1.0 };
            let load = if supply > 0.0 { ((demand + fill) / supply).min(1.0) } else { 0.0 };
            for u in ship.units.iter_mut().filter(|u| u.net == net) {
                let s = u.kind.spec();
                u.share = share;
                if s.makes > 0.0 {
                    u.busy = load;
                }
                if s.stores > 0.0 && spare > 0.0 && draw > 0.0 {
                    let before = u.stored;
                    u.stored = (u.stored - draw * DT * (u.stored / DT).min(18.0) / spare).max(0.0);
                    if before > 0.5 && u.stored <= 0.5 {
                        flat.push(u.id);
                    }
                }
                if s.stores > 0.0 && room > 0.0 {
                    u.stored += fill * DT * ((s.stores - u.stored) / DT).min(6.0) / room;
                }
            }
        }
        for id in flat {
            let e = self.about(side, id);
            let k = self.tell(side, What::Flat, e);
            let i = self.ships[side].unit(id).unwrap();
            self.ships[side].units[i].why = Some(k);
        }
    }

    fn about(&self, side: usize, id: u16) -> Event {
        let ship = &self.ships[side];
        let at = ship.unit(id).map(|i| &ship.units[i]);
        let (x, y) = at.map_or((0.0, 0.0), Unit::middle);
        Event {
            t: self.t,
            side: side as u8,
            what: What::Broken,
            part: Some(id),
            other: None,
            flow: None,
            state: None,
            who: None,
            by: None,
            x,
            y,
            because: None,
        }
    }

    fn at(&self, side: usize, x: f32, y: f32) -> Event {
        Event {
            t: self.t,
            side: side as u8,
            what: What::Broken,
            part: None,
            other: None,
            flow: None,
            state: None,
            who: None,
            by: None,
            x,
            y,
            because: None,
        }
    }

    fn arrive(&mut self, f: &Flying, foe: usize, from: (f32, f32), to: (f32, f32)) -> bool {
        let (lx, ly) = from;
        let (dx, dy) = (to.0 - lx, to.1 - ly);
        let len = (dx * dx + dy * dy).sqrt().max(0.001);
        let (ux, uy) = (dx / len, dy / len);
        let mut first = None;
        let layout = &self.ships[foe].layout;
        march(lx, ly, ux, uy, |cx, cy, px, py| {
            if (px - lx).abs().max((py - ly).abs()) > len {
                return false;
            }
            if layout.solid(cx, cy) {
                first = Some((cell(cx, cy).unwrap() as u8, px, py));
                return false;
            }
            true
        });
        let Some((c, px, py)) = first else { return false };
        match f.kind {
            Shot::Bolt => {
                let mut hits = [(0u8, 0.0f32, 0.0f32); 40];
                let mut n = 0;
                march(px - ux * 0.01, py - uy * 0.01, ux, uy, |cx, cy, qx, qy| {
                    if layout.solid(cx, cy) && n < hits.len() {
                        hits[n] = (cell(cx, cy).unwrap() as u8, qx, qy);
                        n += 1;
                    }
                    true
                });
                self.bolt(foe, &hits[..n], px, py, ux, uy);
            }
            Shot::Shell | Shot::Missile => {
                let (force, reach) = if f.kind == Shot::Shell { (SHELL, SHELL_REACH) } else { (MISSILE, MISSILE_REACH) };
                self.tracks.push(Track {
                    t: self.t,
                    side: foe as u8,
                    kind: f.kind,
                    x0: px - ux * 3.0,
                    y0: py - uy * 3.0,
                    x1: px,
                    y1: py,
                });
                self.blast(foe, c as usize, force, reach, f.kind, None);
            }
            _ => {
                let to = self.world(foe, px, py);
                self.bang(2.0, foe, to, to, 0.3);
                self.dent(foe, c as usize, PELLET, f.kind, None);
                self.hurt_near(foe, c as usize, 0.8, PELLET, f.kind);
            }
        }
        true
    }

    fn bolt(&mut self, foe: usize, hits: &[(u8, f32, f32)], lx: f32, ly: f32, ux: f32, uy: f32) {
        let mut force = BOLT;
        let mut last_part = NONE;
        let mut last_room = NONE;
        let mut end = (hits[0].1, hits[0].2);
        for &(c, px, py) in hits {
            let c = c as usize;
            end = (px, py);
            let ship = &mut self.ships[foe];
            let room = ship.layout.room[c];
            if room == NONE {
                last_room = NONE;
                continue;
            }
            if room == PLATE {
                let took = force.min(ship.hp[c]);
                force -= took;
                self.dent(foe, c, took * 0.9, Shot::Bolt, None);
            } else {
                if room != last_room {
                    force -= if last_room == NONE { HULL } else { WALL };
                    if last_room == NONE {
                        ship.hole[c] = true;
                    }
                }
                if force > 0.0 {
                    let part = ship.layout.part[c];
                    self.wreck_lines(foe, c, Shot::Bolt, None);
                    if part != NONE && part != last_part {
                        last_part = part;
                        let hp = self.ships[foe].units[part as usize].hp.max(6.0);
                        let took = force.min(hp + 8.0);
                        self.harm(foe, part as usize, took, Shot::Bolt, None);
                        force -= took * 0.75;
                    }
                    self.hurt_near(foe, c, 0.7, 45.0, Shot::Bolt);
                    self.dent(foe, c, 7.0, Shot::Bolt, None);
                }
            }
            last_room = room;
            if force <= 0.0 {
                break;
            }
        }
        if force > 0.0 {
            let c = hits[hits.len() - 1].0 as usize;
            self.ships[foe].hole[c] = self.ships[foe].layout.room[c] < PLATE;
            end = (end.0 + ux * 4.0, end.1 + uy * 4.0);
        }
        let (a, b) = (self.world(foe, hits[0].1, hits[0].2), self.world(foe, end.0, end.1));
        self.bang(0.0, foe, a, b, 1.0);
        self.tracks.push(Track {
            t: self.t,
            side: foe as u8,
            kind: Shot::Bolt,
            x0: lx - ux * 4.0,
            y0: ly - uy * 4.0,
            x1: end.0,
            y1: end.1,
        });
    }

    fn blast(&mut self, foe: usize, c: usize, force: f32, reach: f32, by: Shot, why: Option<u32>) {
        let (x, y) = spot(c);
        let centre = self.world(foe, x as f32 + 0.5, y as f32 + 0.5);
        self.bang(1.0, foe, centre, centre, reach);
        let home = self.ships[foe].layout.room[c];
        let r = reach.ceil() as i8;
        let mut hurt: Vec<(u8, f32)> = vec![];
        let mut dents: Vec<(usize, f32)> = vec![];
        for dy in -r..=r {
            for dx in -r..=r {
                let Some(n) = cell(x + dx, y + dy) else { continue };
                let room = self.ships[foe].layout.room[n];
                if room == NONE {
                    continue;
                }
                let d = ((dx * dx + dy * dy) as f32).sqrt();
                if d > reach {
                    continue;
                }
                let through = if room == home {
                    1.0
                } else if home == PLATE {
                    0.2
                } else if room == PLATE {
                    0.8
                } else {
                    0.4
                };
                let dmg = force * (1.0 - d / (reach + 1.0)) * through;
                let part = self.ships[foe].layout.part[n];
                if part != NONE {
                    match hurt.iter_mut().find(|h| h.0 == part) {
                        Some(h) => h.1 = h.1.max(dmg),
                        None => hurt.push((part, dmg)),
                    }
                }
                dents.push((n, dmg));
            }
        }
        for &(n, dmg) in &dents {
            if dmg > 9.0 {
                self.wreck_lines(foe, n, by, why);
            }
            if dmg > 7.0 && self.ships[foe].faces[n] > 0.0 && self.ships[foe].layout.room[n] < PLATE {
                self.ships[foe].hole[n] = true;
            }
        }
        for (p, dmg) in hurt {
            self.harm(foe, p as usize, dmg, by, why);
        }
        self.hurt_near(foe, c, reach, force * 0.8, by);
        for (n, dmg) in dents {
            self.dent(foe, n, dmg * 0.8, by, why);
        }
    }

    fn hurt_near(&mut self, foe: usize, c: usize, reach: f32, dmg: f32, by: Shot) {
        let (x, y) = spot(c);
        let home = self.ships[foe].layout.room[c];
        for m in 0..self.ships[foe].crew.len() {
            let mate = &self.ships[foe].crew[m];
            if mate.hp <= 0.0 {
                continue;
            }
            let (dx, dy) = (mate.x - x as f32, mate.y - y as f32);
            let d = (dx * dx + dy * dy).sqrt();
            let there = cell((mate.x + 0.5) as i8, (mate.y + 0.5) as i8).map_or(NONE, |k| self.ships[foe].layout.room[k]);
            if d <= reach {
                let part = if there == home { 1.0 } else { 0.3 };
                self.hurt(foe, m, dmg * (1.0 - d / (reach + 1.2)) * part, by);
            }
        }
    }

    fn hurt(&mut self, side: usize, m: usize, dmg: f32, by: Shot) {
        let mate = &mut self.ships[side].crew[m];
        if mate.hp <= 0.0 {
            return;
        }
        mate.hp -= dmg;
        if mate.hp <= 0.0 {
            mate.hp = 0.0;
            mate.task = Task::Idle;
            mate.at_work = false;
            let (who, x, y) = (mate.who, mate.x, mate.y);
            let e = Event {
                who: Some(who),
                by: Some(by),
                ..self.at(side, x + 0.5, y + 0.5)
            };
            self.tell(side, What::Down, e);
        }
    }

    fn wreck_lines(&mut self, side: usize, c: usize, by: Shot, why: Option<u32>) {
        for w in 0..self.ships[side].wires.len() {
            let ship = &self.ships[side];
            let wire = &ship.wires[w];
            if wire.cut.is_some() || !wire.path.contains(&(c as u8)) {
                continue;
            }
            let ends = [&ship.units[wire.a as usize], &ship.units[wire.b as usize]];
            if ends.iter().any(|u| u.cells.contains(&(c as u8))) {
                continue;
            }
            let (a, b, flow) = (ends[0].id, ends[1].id, wire.flow);
            let (x, y) = spot(c);
            let e = Event {
                part: Some(a),
                other: Some(b),
                flow: Some(flow),
                by: Some(by),
                because: why,
                ..self.at(side, x as f32 + 0.5, y as f32 + 0.5)
            };
            let k = self.tell(side, What::LineCut, e);
            let wire = &mut self.ships[side].wires[w];
            wire.cut = Some(c as u8);
            wire.why = Some(k);
            self.ships[side].dirty = true;
        }
    }

    fn harm(&mut self, side: usize, p: usize, dmg: f32, by: Shot, why: Option<u32>) {
        let u = &mut self.ships[side].units[p];
        if u.gone || dmg <= 0.0 {
            return;
        }
        let line = u.kind.spec().hp * WORKS_AT;
        let worked = u.hp > line;
        u.hp = (u.hp - dmg).max(-10.0);
        if worked && u.hp <= line {
            let id = u.id;
            let e = Event {
                by: Some(by),
                because: why,
                ..self.about(side, id)
            };
            let k = self.tell(side, What::Broken, e);
            self.ships[side].units[p].why = Some(k);
            if self.ships[side].units[p].kind == Kind::Magazine {
                self.cook(side, p, Some(k));
            }
            if self.ships[side].units[p].kind == Kind::Battery {
                let u = &mut self.ships[side].units[p];
                let (c, spill) = (u.cells[0] as usize, u.stored * 1.2);
                u.stored = 0.0;
                self.ships[side].heat[c] += spill;
            }
        }
    }

    fn cook(&mut self, side: usize, p: usize, why: Option<u32>) {
        let u = &mut self.ships[side].units[p];
        let n = u.charges;
        if n < 2 {
            return;
        }
        u.charges = 0;
        let (id, c) = (u.id, u.cells[0] as usize);
        let e = Event {
            because: why,
            ..self.about(side, id)
        };
        let k = self.tell(side, What::BlewUp, e);
        self.ships[side].units[p].why = Some(k);
        let home = self.ships[side].layout.room[c];
        for r in 0..CELLS {
            if self.ships[side].layout.room[r] == home {
                self.ships[side].heat[r] += 1.5 * n as f32;
            }
        }
        self.blast(side, c, 16.0 + 2.2 * n as f32, 1.4 + n as f32 / 20.0, Shot::Blast, Some(k));
    }

    fn dent(&mut self, side: usize, c: usize, dmg: f32, by: Shot, why: Option<u32>) {
        let ship = &mut self.ships[side];
        if ship.layout.room[c] == NONE {
            return;
        }
        ship.hp[c] -= dmg;
        if ship.hp[c] > 0.0 {
            return;
        }
        self.lose(side, c, by, why);
        let loose = {
            let ship = &self.ships[side];
            let mut group = [false; CELLS];
            let mut best = 0;
            let mut keep = [false; CELLS];
            for start in 0..CELLS {
                if ship.layout.room[start] == NONE || group[start] {
                    continue;
                }
                let mut seen = vec![start];
                group[start] = true;
                let mut i = 0;
                while i < seen.len() {
                    let (x, y) = spot(seen[i]);
                    i += 1;
                    for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                        if let Some(n) = cell(x + dx, y + dy)
                            && ship.layout.room[n] != NONE
                            && !group[n]
                        {
                            group[n] = true;
                            seen.push(n);
                        }
                    }
                }
                if seen.len() > best {
                    best = seen.len();
                    keep = [false; CELLS];
                    for &k in &seen {
                        keep[k] = true;
                    }
                }
            }
            (0..CELLS).filter(|&k| group[k] && !keep[k]).collect::<Vec<_>>()
        };
        if loose.is_empty() {
            return;
        }
        let (x, y) = spot(loose[0]);
        let e = Event {
            by: Some(by),
            because: why,
            ..self.at(side, x as f32 + 0.5, y as f32 + 0.5)
        };
        let k = self.tell(side, What::BrokeOff, e);
        for c in loose {
            self.lose(side, c, Shot::Broke, Some(k));
        }
    }

    fn lose(&mut self, side: usize, c: usize, by: Shot, why: Option<u32>) {
        self.wreck_lines(side, c, by, why);
        let ship = &mut self.ships[side];
        let (room, part) = (ship.layout.room[c], ship.layout.part[c]);
        ship.mass -= if room == PLATE { crate::design::PLATE_MASS } else { crate::design::CELL_MASS + 0.6 };
        ship.layout.room[c] = NONE;
        ship.layout.part[c] = NONE;
        ship.fire[c] = false;
        ship.hole[c] = false;
        ship.hp[c] = 0.0;
        ship.dirty = true;
        let (x, y) = spot(c);
        if room < PLATE {
            for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                if let Some(n) = cell(x + dx, y + dy)
                    && ship.layout.room[n] == room
                {
                    ship.hole[n] = true;
                }
            }
        }
        for m in 0..self.ships[side].crew.len() {
            let mate = &self.ships[side].crew[m];
            if mate.hp > 0.0 && (mate.x + 0.5) as i8 == x && (mate.y + 0.5) as i8 == y {
                self.hurt(side, m, 60.0, by);
                self.flee(side, m, c);
            }
        }
        if part == NONE || self.ships[side].units[part as usize].gone {
            return;
        }
        let p = part as usize;
        if self.ships[side].units[p].kind == Kind::Magazine {
            self.cook(side, p, why);
        }
        let u = &mut self.ships[side].units[p];
        if u.gone {
            return;
        }
        u.gone = true;
        u.hp = 0.0;
        let id = u.id;
        ship_mass(&mut self.ships[side], p);
        for k in 0..CELLS {
            if self.ships[side].layout.part[k] == part {
                self.ships[side].layout.part[k] = NONE;
                self.ships[side].holds[k] = 1.5;
            }
        }
        let e = Event {
            by: Some(by),
            because: why.or(self.ships[side].units[p].why),
            ..self.about(side, id)
        };
        let k = self.tell(side, What::Gone, e);
        self.ships[side].units[p].why = Some(k);
    }

    fn flee(&mut self, side: usize, m: usize, c: usize) {
        let (x, y) = spot(c);
        let to = [(0, 1), (-1, 0), (1, 0), (0, -1)]
            .iter()
            .find(|(dx, dy)| self.ships[side].layout.is_room(x + dx, y + dy));
        let mate = &mut self.ships[side].crew[m];
        mate.path.clear();
        mate.task = Task::Idle;
        match to {
            Some((dx, dy)) => {
                mate.x = (x + dx) as f32;
                mate.y = (y + dy) as f32;
            }
            None => self.hurt(side, m, 200.0, Shot::Broke),
        }
    }

    fn heat(&mut self, side: usize, dt: f32) {
        let ship = &mut self.ships[side];
        for u in &mut ship.units {
            if u.gone {
                continue;
            }
            let s = u.kind.spec();
            if s.warms > 0.0 && u.state == State::Works && u.busy > 0.0 {
                let each = s.warms * u.busy * dt / u.cells.len() as f32;
                for &c in &u.cells {
                    ship.heat[c as usize] += each / ship.holds[c as usize];
                }
            }
        }
        for w in &ship.wires {
            if w.flow != Flow::Heat || w.cut.is_some() {
                continue;
            }
            let (a, b) = (&ship.units[w.a as usize], &ship.units[w.b as usize]);
            if a.gone || b.gone {
                continue;
            }
            let moved = (a.temp - b.temp) * 0.4 * dt;
            let (na, nb) = (a.cells.len() as f32, b.cells.len() as f32);
            for &c in &a.cells {
                ship.heat[c as usize] -= moved / na / ship.holds[c as usize];
            }
            for &c in &b.cells {
                ship.heat[c as usize] += moved / nb / ship.holds[c as usize];
            }
        }
        let mut change = [0.0f32; CELLS];
        for c in 0..CELLS - 1 {
            let q = ship.links[0][c] * (ship.heat[c] - ship.heat[c + 1]);
            change[c] -= q;
            change[c + 1] += q;
        }
        for c in 0..CELLS - W {
            let q = ship.links[1][c] * (ship.heat[c] - ship.heat[c + W]);
            change[c] -= q;
            change[c + W] += q;
        }
        for c in 0..CELLS {
            if ship.layout.room[c] == NONE {
                ship.heat[c] = 0.0;
                continue;
            }
            let lost = 0.012 * ship.faces[c] * ship.heat[c];
            ship.heat[c] = (ship.heat[c] + (change[c] - lost) * dt / ship.holds[c]).max(0.0);
        }
        let mut burnt = vec![];
        let mut cooked = vec![];
        let mut hot = vec![];
        for (i, u) in ship.units.iter_mut().enumerate() {
            if u.gone {
                continue;
            }
            let n = u.cells.len() as f32;
            if u.kind == Kind::Radiator && u.hp > 0.0 {
                for &c in &u.cells {
                    ship.heat[c as usize] -= SHED * ship.heat[c as usize] * dt / n / ship.holds[c as usize];
                }
            }
            u.temp = u.cells.iter().map(|&c| ship.heat[c as usize]).sum::<f32>() / n;
            let s = u.kind.spec();
            if !u.hot && u.temp >= s.limit {
                u.hot = true;
                if u.kind == Kind::Magazine {
                    cooked.push(i);
                } else {
                    hot.push(i);
                }
            } else if u.hot && u.temp < s.limit * 0.75 {
                u.hot = false;
            }
            if u.temp > s.limit * 1.5 {
                burnt.push(i);
            }
        }
        for i in hot {
            let ship = &self.ships[side];
            let id = ship.units[i].id;
            let cooling = ship
                .wires
                .iter()
                .filter(|w| w.flow == Flow::Heat && (w.a as usize == i || w.b as usize == i))
                .flat_map(|w| {
                    let other = if w.a as usize == i { w.b } else { w.a };
                    let o = &ship.units[other as usize];
                    let lost = (o.gone || o.hp <= 0.0).then_some(o.why).flatten();
                    [w.cut.and(w.why), lost]
                })
                .flatten()
                .max();
            let lit = ship.units[i].cells.iter().any(|&c| ship.warmed.iter().any(|w| near(w.0, c, 3)));
            let e = Event {
                because: cooling,
                by: (cooling.is_none() && lit).then_some(Shot::Beam),
                ..self.about(side, id)
            };
            let k = self.tell(side, What::TooHot, e);
            self.ships[side].units[i].why = Some(k);
        }
        for i in cooked {
            let ship = &self.ships[side];
            let id = ship.units[i].id;
            let lit = ship.units[i].cells.iter().any(|&c| ship.warmed.iter().any(|w| near(w.0, c, 4)));
            let e = Event {
                by: lit.then_some(Shot::Beam),
                ..self.about(side, id)
            };
            let k = self.tell(side, What::TooHot, e);
            self.cook(side, i, Some(k));
        }
        for i in burnt {
            self.harm(side, i, 8.0 * dt, Shot::Heat, None);
        }
        self.flames(side, dt);
    }

    fn flames(&mut self, side: usize, dt: f32) {
        for c in 0..CELLS {
            let ship = &mut self.ships[side];
            let room = ship.layout.room[c];
            if room == NONE || ship.heat[c] < 60.0 {
                continue;
            }
            if ship.heat[c] > 240.0 {
                let melt = (ship.heat[c] - 240.0) * 0.3 * dt;
                self.dent(side, c, melt, Shot::Heat, None);
                if self.ships[side].layout.room[c] == NONE {
                    continue;
                }
            }
            let ship = &mut self.ships[side];
            if room >= PLATE {
                continue;
            }
            let air = ship.air[room as usize];
            if !ship.fire[c] {
                if ship.heat[c] > 150.0 && air > 0.35 {
                    ship.fire[c] = true;
                    let (x, y) = spot(c);
                    let e = Event {
                        by: ship.warmed.iter().any(|w| near(w.0, c as u8, 3)).then_some(Shot::Beam),
                        ..self.at(side, x as f32 + 0.5, y as f32 + 0.5)
                    };
                    self.tell(side, What::Fire, e);
                }
                continue;
            }
            if air < 0.15 || ship.heat[c] < 110.0 {
                ship.fire[c] = false;
                continue;
            }
            ship.air[room as usize] -= 0.05 * dt / ship.size[room as usize];
            ship.heat[c] = (ship.heat[c] + 16.0 * dt).min(320.0);
            let (x, y) = spot(c);
            for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                if let Some(n) = cell(x + dx, y + dy)
                    && ship.layout.room[n] == room
                {
                    ship.heat[n] += 9.0 * dt / ship.holds[n];
                }
            }
            let part = ship.layout.part[c];
            if part != NONE {
                self.harm(side, part as usize, 2.0 * dt, Shot::Fire, None);
            }
            self.dent(side, c, 0.8 * dt, Shot::Fire, None);
        }
        for m in 0..self.ships[side].crew.len() {
            let mate = &self.ships[side].crew[m];
            if mate.hp <= 0.0 {
                continue;
            }
            let Some(c) = cell((mate.x + 0.5) as i8, (mate.y + 0.5) as i8) else { continue };
            let hot = self.ships[side].heat[c];
            if self.ships[side].fire[c] {
                self.hurt(side, m, 7.0 * dt, Shot::Fire);
            } else if hot > 75.0 {
                self.hurt(side, m, ((hot - 75.0) * 0.08).min(6.0) * dt, Shot::Heat);
            }
            let room = self.ships[side].layout.room[c];
            if room < PLATE && self.ships[side].air[room as usize] < 0.2 {
                self.hurt(side, m, 2.0 * dt, Shot::Broke);
            }
        }
    }

    fn air(&mut self, side: usize, dt: f32) {
        let ship = &mut self.ships[side];
        let mut holes = [0.0f32; 64];
        for c in 0..CELLS {
            if ship.hole[c] && ship.layout.room[c] < PLATE {
                holes[ship.layout.room[c] as usize & 63] += 1.0;
            }
        }
        for (i, air) in ship.air.iter_mut().enumerate() {
            *air -= *air * holes[i & 63] * 1.1 * dt / ship.size[i].max(1.0);
        }
        let mut supply: f32 = ship
            .units
            .iter()
            .filter(|u| u.kind == Kind::Air && u.state == State::Works)
            .map(|u| 0.9 * u.share * dt)
            .sum();
        for i in 0..ship.air.len() {
            if ship.air[i] < 1.0 && holes[i & 63] == 0.0 && supply > 0.0 {
                let need = (1.0 - ship.air[i]) * ship.size[i];
                let give = need.min(supply);
                ship.air[i] += give / ship.size[i];
                supply -= give;
            }
        }
    }

    fn states(&mut self, side: usize) {
        for i in 0..self.ships[side].units.len() {
            let ship = &self.ships[side];
            let u = &ship.units[i];
            let s = u.kind.spec();
            let fed = s.burns == 0
                || ship
                    .units
                    .iter()
                    .any(|m| m.kind == Kind::Magazine && !m.gone && m.hp > 0.0 && m.feed == u.feed && m.charges >= s.burns);
            let state = if u.gone {
                State::Gone
            } else if u.hp <= s.hp * WORKS_AT {
                State::Broken
            } else if u.hot {
                State::Hot
            } else if s.draws > 0.0 && u.share < 0.12 {
                State::NoPower
            } else if !fed {
                State::NoCharges
            } else {
                State::Works
            };
            let was = u.state;
            if state == was {
                continue;
            }
            let (id, kind) = (u.id, u.kind);
            self.ships[side].units[i].state = state;
            if state == State::Works {
                if was == State::Broken {
                    let e = self.about(side, id);
                    self.tell(side, What::Fixed, e);
                }
                if kind.is_weapon() && self.ships[side].units[i].quiet {
                    self.ships[side].units[i].quiet = false;
                    let e = self.about(side, id);
                    self.tell(side, What::Speaks, e);
                }
                continue;
            }
            if !kind.is_weapon() {
                continue;
            }
            let because = match state {
                State::Gone | State::Broken | State::Hot => self.ships[side].units[i].why,
                State::NoPower => self.why_dry(side, i, Flow::Power),
                _ => self.why_dry(side, i, Flow::Charges),
            };
            self.ships[side].units[i].quiet = true;
            let e = Event {
                state: Some(state),
                because,
                ..self.about(side, id)
            };
            self.tell(side, What::Quiet, e);
        }
    }

    fn why_dry(&self, side: usize, i: usize, flow: Flow) -> Option<u32> {
        let ship = &self.ships[side];
        let mut seen = vec![i];
        let mut found = None;
        let mut k = 0;
        while k < seen.len() {
            let at = seen[k];
            k += 1;
            let u = &ship.units[at];
            let source = if flow == Flow::Power { u.kind.is_source() } else { u.kind == Kind::Magazine };
            if at != i && source && u.state != State::Works || u.kind == Kind::Battery && u.stored < 1.0 {
                found = found.max(u.why);
            }
            for w in ship.wires.iter().filter(|w| w.flow == flow) {
                let other = if w.a as usize == at {
                    w.b
                } else if w.b as usize == at {
                    w.a
                } else {
                    continue;
                } as usize;
                if w.cut.is_some() {
                    found = found.max(w.why);
                }
                if !seen.contains(&other) {
                    seen.push(other);
                }
            }
        }
        found
    }

    fn crew(&mut self, side: usize) {
        for u in &mut self.ships[side].units {
            u.crewed = None;
        }
        let silent = self.ships[side].silent > 0.0;
        for m in 0..self.ships[side].crew.len() {
            if self.ships[side].crew[m].hp <= 0.0 {
                continue;
            }
            if (self.t as usize + m * 3).is_multiple_of(10) || self.done(side, m) {
                self.decide(side, m, silent);
            }
            self.walk(side, m);
            if self.ships[side].crew[m].at_work {
                self.work(side, m);
            }
        }
    }

    fn done(&self, side: usize, m: usize) -> bool {
        let ship = &self.ships[side];
        match ship.crew[m].task {
            Task::Idle => false,
            Task::Post(p) => ship.units[p as usize].gone,
            Task::Fix(p) => {
                let u = &ship.units[p as usize];
                u.gone || u.hp >= u.kind.spec().hp * 0.8
            }
            Task::Splice(w) => ship.wires[w as usize].cut.is_none(),
            Task::Douse(c) => !ship.fire[c as usize],
            Task::Patch(c) => !ship.hole[c as usize],
            Task::Rest(_) => ship.crew[m].hp >= 90.0,
        }
    }

    fn decide(&mut self, side: usize, m: usize, silent: bool) {
        let ship = &self.ships[side];
        let mate = &ship.crew[m];
        let resting = matches!(mate.task, Task::Rest(_)) && mate.hp < 90.0;
        if !silent && (mate.hp < 35.0 || resting) {
            let bed = ship.units.iter().position(|u| u.kind == Kind::Cabin && !u.gone && u.hp > 0.0);
            if let Some(b) = bed {
                self.send(side, m, Task::Rest(b as u8));
                return;
            }
        }
        let post = mate.post.and_then(|id| ship.unit(id)).filter(|&p| !ship.units[p].gone);
        let here = cell((mate.x + 0.5) as i8, (mate.y + 0.5) as i8).unwrap_or(0);
        let claimed = |t: Task| ship.crew.iter().enumerate().any(|(k, o)| k != m && o.hp > 0.0 && o.task == t);
        let mut best: Option<(f32, Task)> = None;
        let mut offer = |task: Task, worth: f32, c: u8| {
            let (x, y) = spot(c as usize);
            let far = (x as f32 - mate.x).abs() + (y as f32 - mate.y).abs();
            let keep = if mate.task == task { 6.0 } else { 0.0 };
            let score = worth - far * 1.2 + keep;
            if !claimed(task) && best.is_none_or(|b| score > b.0) {
                best = Some((score, task));
            }
        };
        let free = post.is_none();
        for (i, u) in ship.units.iter().enumerate() {
            if u.gone || u.hp >= u.kind.spec().hp * 0.8 {
                continue;
            }
            let broken = u.hp <= u.kind.spec().hp * WORKS_AT;
            let mine = post == Some(i);
            let worth = match u.kind {
                Kind::Reactor => 46.0,
                k if k.is_weapon() => 42.0,
                Kind::Engine | Kind::Helm => 34.0,
                Kind::Battery | Kind::Scatter => 32.0,
                Kind::Radiator => 36.0,
                Kind::Magazine | Kind::Water | Kind::Cabin => 12.0,
                _ => 22.0,
            } * if broken { 1.0 } else { 0.4 };
            if free || (mine && broken) || (silent && broken) {
                offer(Task::Fix(i as u8), worth, u.cells[0]);
            }
        }
        for (i, w) in ship.wires.iter().enumerate() {
            let Some(c) = w.cut else { continue };
            if ship.units[w.a as usize].gone || ship.units[w.b as usize].gone || ship.layout.room[c as usize] >= PLATE {
                continue;
            }
            let starves = post.is_some_and(|p| p == w.a as usize || p == w.b as usize);
            let worth = if w.flow == Flow::Heat { 38.0 } else { 44.0 };
            if free || starves || silent {
                offer(Task::Splice(i as u8), worth, c);
            }
        }
        for c in 0..CELLS {
            if ship.fire[c] {
                let same = ship.layout.room[c] == ship.layout.room[here];
                let beside = ship.layout.part[c] != NONE;
                if free || same {
                    offer(Task::Douse(c as u8), 40.0 + if beside { 6.0 } else { 0.0 }, c as u8);
                }
            } else if free && ship.hole[c] && ship.layout.room[c] < PLATE {
                let thin = ship.air[ship.layout.room[c] as usize] < 0.6;
                offer(Task::Patch(c as u8), if thin { 20.0 } else { 15.0 }, c as u8);
            }
        }
        let task = best.map(|b| b.1).or(post.map(|p| Task::Post(p as u8))).unwrap_or(Task::Idle);
        self.send(side, m, task);
    }

    fn goal(&self, side: usize, task: Task) -> Option<usize> {
        let ship = &self.ships[side];
        let of = |p: u8| {
            let u = &ship.units[p as usize];
            let (x, y) = stand(&ship.layout, u.x + u.w / 2, u.y);
            cell(x, y).or(Some(u.cells[0] as usize))
        };
        match task {
            Task::Idle => None,
            Task::Post(p) | Task::Fix(p) | Task::Rest(p) => of(p),
            Task::Splice(w) => ship.wires[w as usize].cut.map(|c| c as usize),
            Task::Douse(c) | Task::Patch(c) => Some(c as usize),
        }
    }

    fn send(&mut self, side: usize, m: usize, task: Task) {
        let mate = &self.ships[side].crew[m];
        if mate.task == task && (mate.at_work || !mate.path.is_empty()) {
            return;
        }
        let Some(goal) = self.goal(side, task) else {
            let mate = &mut self.ships[side].crew[m];
            mate.task = task;
            mate.at_work = false;
            mate.path.clear();
            return;
        };
        let from = cell((mate.x + 0.5) as i8, (mate.y + 0.5) as i8).unwrap_or(0);
        let path = walk_path(&self.ships[side].layout, from, goal);
        let mate = &mut self.ships[side].crew[m];
        mate.at_work = false;
        match path {
            Some(p) => {
                mate.task = task;
                mate.path = p;
            }
            None => {
                mate.task = Task::Idle;
                mate.path.clear();
            }
        }
    }

    fn walk(&mut self, side: usize, m: usize) {
        let ship = &mut self.ships[side];
        let mate = &mut ship.crew[m];
        let Some(&next) = mate.path.first() else {
            mate.at_work = mate.task != Task::Idle;
            mate.climbing = false;
            return;
        };
        let here = cell((mate.x + 0.5) as i8, (mate.y + 0.5) as i8).unwrap_or(0);
        if ship.layout.room[next as usize] == NONE {
            mate.path.clear();
            mate.task = Task::Idle;
            return;
        }
        let (x, y) = spot(next as usize);
        let (dx, dy) = (x as f32 - mate.x, y as f32 - mate.y);
        let thin = ship.layout.room[here] < PLATE && ship.air[ship.layout.room[here] as usize] < 0.2;
        mate.climbing = dy.abs() > 0.01;
        let speed = if mate.climbing { 2.4 } else { 3.6 } * if thin { 0.6 } else { 1.0 } * if mate.hp < 35.0 { 0.7 } else { 1.0 };
        let go = speed * DT;
        let len = (dx * dx + dy * dy).sqrt();
        if dx.abs() > 0.01 {
            mate.facing = if dx > 0.0 { 1.0 } else { -1.0 };
        }
        if len <= go {
            mate.x = x as f32;
            mate.y = y as f32;
            mate.path.remove(0);
        } else {
            mate.x += dx / len * go;
            mate.y += dy / len * go;
        }
    }

    fn work(&mut self, side: usize, m: usize) {
        let ship = &mut self.ships[side];
        let mate = &mut ship.crew[m];
        let hands = 1.0 + 0.45 * mate.skills.machines as f32;
        match mate.task {
            Task::Idle => {}
            Task::Post(p) => {
                mate.facing = 1.0;
                if ship.units[p as usize].hp > 0.0 {
                    ship.units[p as usize].crewed = Some(m as u8);
                }
            }
            Task::Fix(p) => {
                let u = &mut ship.units[p as usize];
                u.hp = (u.hp.max(0.0) + 3.6 * hands * DT).min(u.kind.spec().hp);
                for &c in &u.cells {
                    ship.hp[c as usize] = (ship.hp[c as usize] + 2.5 * hands * DT).min(CELL_HP);
                }
            }
            Task::Splice(w) => {
                let i = w as usize;
                mate.climbing = false;
                let done = self.rng.f() < 0.5 * hands * DT;
                if done {
                    let ship = &mut self.ships[side];
                    let c = ship.wires[i].cut.take();
                    ship.dirty = true;
                    let (a, b, flow) = (
                        ship.units[ship.wires[i].a as usize].id,
                        ship.units[ship.wires[i].b as usize].id,
                        ship.wires[i].flow,
                    );
                    let (x, y) = spot(c.unwrap_or(0) as usize);
                    let e = Event {
                        part: Some(a),
                        other: Some(b),
                        flow: Some(flow),
                        ..self.at(side, x as f32 + 0.5, y as f32 + 0.5)
                    };
                    self.tell(side, What::LineFixed, e);
                }
            }
            Task::Douse(c) => {
                let (x, y) = spot(c as usize);
                for (dx, dy) in [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)] {
                    if let Some(n) = cell(x + dx, y + dy) {
                        ship.heat[n] = (ship.heat[n] - 34.0 * hands * DT).max(0.0);
                    }
                }
            }
            Task::Patch(c) => {
                if self.rng.f() < 0.35 * hands * DT {
                    self.ships[side].hole[c as usize] = false;
                }
            }
            Task::Rest(_) => mate.hp = (mate.hp + 5.0 * DT).min(100.0),
        }
    }
}

fn near(a: u8, b: u8, r: i8) -> bool {
    let ((ax, ay), (bx, by)) = (spot(a as usize), spot(b as usize));
    (ax - bx).abs() <= r && (ay - by).abs() <= r
}

fn ship_mass(ship: &mut Ship, p: usize) {
    ship.mass -= ship.units[p].kind.spec().mass;
}

pub fn walk_path(l: &Layout, from: usize, to: usize) -> Option<Vec<u8>> {
    if from == to {
        return Some(vec![]);
    }
    let mut best = [u16::MAX; CELLS];
    let mut prev = [u8::MAX; CELLS];
    let mut open: Vec<(u16, u8)> = vec![(0, from as u8)];
    best[from] = 0;
    while let Some(i) = (0..open.len()).min_by_key(|&i| open[i]) {
        let (cost, c) = open.swap_remove(i);
        let c = c as usize;
        if cost > best[c] {
            continue;
        }
        if c == to {
            let mut path = vec![c as u8];
            let mut at = c;
            while at != from {
                at = prev[at] as usize;
                path.push(at as u8);
            }
            path.pop();
            path.reverse();
            return Some(path);
        }
        for dir in 0..4 {
            let Some(n) = l.open(c, dir) else { continue };
            let (x, y) = spot(c);
            let step = if dir >= 2 {
                6
            } else if l.floor(x, y) {
                4
            } else {
                11
            };
            if cost + step < best[n] {
                best[n] = cost + step;
                prev[n] = c as u8;
                open.push((cost + step, n as u8));
            }
        }
    }
    None
}

#[derive(Clone, Debug, Serialize)]
pub struct Story {
    pub end: Option<End>,
    pub seconds: f32,
    pub causes: Vec<Vec<Event>>,
    pub tracks: Vec<Track>,
}

impl Fight {
    pub fn story(&self, side: usize) -> Story {
        let mut causes: Vec<(u32, Vec<u32>)> = vec![];
        for u in self.ships[side].units.iter().filter(|u| u.quiet) {
            let last = self
                .events
                .iter()
                .rposition(|e| e.side as usize == side && e.what == What::Quiet && e.part == Some(u.id));
            let Some(last) = last else { continue };
            let mut chain = vec![last as u32];
            while let Some(b) = self.events[*chain.last().unwrap() as usize].because {
                if chain.contains(&b) || chain.len() > 12 {
                    break;
                }
                chain.push(b);
            }
            chain.reverse();
            match causes.iter_mut().find(|c| c.0 == chain[0]) {
                Some(c) => c.1.extend(chain),
                None => causes.push((chain[0], chain)),
            }
        }
        causes.sort_by_key(|c| c.0);
        let tell = |mut ids: Vec<u32>| {
            ids.sort_unstable();
            ids.dedup();
            let events: Vec<Event> = ids.iter().map(|&i| self.events[i as usize]).collect();
            let mut out: Vec<Event> = vec![];
            for e in &events {
                let same = |o: &Event| o.part == e.part && matches!(o.what, What::Broken | What::Gone | What::BlewUp | What::TooHot);
                let dull = e.what == What::Gone || (e.what == What::Quiet && !matches!(e.state, Some(State::NoPower | State::NoCharges)));
                if !(dull && out.iter().any(same)) {
                    out.push(*e);
                }
            }
            out
        };
        Story {
            end: self.end,
            seconds: self.t as f32 * DT,
            causes: causes.into_iter().map(|c| tell(c.1)).collect(),
            tracks: self.tracks.iter().filter(|t| t.side as usize == side).copied().collect(),
        }
    }
}
