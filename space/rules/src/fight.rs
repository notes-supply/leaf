use crate::design::{CELLS, Design, H, Layout, NONE, Orders, PLATE, W, cell, person, size, spot};
use crate::parts::{Flow, Kind, Person};
use serde::{Deserialize, Serialize};

mod crew;
mod damage;
mod space;
mod systems;

pub use crew::walk_path;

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
const SCATTER_RANGE: f32 = 17.0;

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
