use crate::parts::{Flow, Kind, Mount, PEOPLE, Person};
use serde::{Deserialize, Serialize};

pub const W: usize = 16;
pub const H: usize = 12;
pub const CELLS: usize = W * H;
pub const NONE: u8 = 255;
pub const PLATE: u8 = 254;

pub const CAP: i32 = 1200;
pub const ROOM_CELL_PRICE: i32 = 3;
pub const PLATE_PRICE: i32 = 8;
pub const PLATE_MASS: f32 = 5.0;
pub const CELL_MASS: f32 = 0.8;
pub const WALL_MASS: f32 = 0.3;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Room {
    pub id: u16,
    pub x: i8,
    pub y: i8,
    pub w: i8,
    pub h: i8,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Part {
    pub id: u16,
    pub kind: Kind,
    pub x: i8,
    pub y: i8,
    #[serde(default)]
    pub turn: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Line {
    pub a: u16,
    pub b: u16,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub via: Option<(i8, i8)>,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Hand {
    pub who: u8,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub post: Option<u16>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Range {
    Close,
    Middle,
    Far,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Aim {
    Guns,
    Power,
    Engines,
    Crew,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Orders {
    pub range: Range,
    pub aim: Aim,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Design {
    pub name: String,
    pub rooms: Vec<Room>,
    pub plates: Vec<(i8, i8)>,
    pub parts: Vec<Part>,
    pub lines: Vec<Line>,
    pub crew: Vec<Hand>,
    pub orders: Orders,
    pub next: u16,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "do", rename_all = "snake_case")]
pub enum Edit {
    Room { x: i8, y: i8, w: i8, h: i8 },
    Reshape { id: u16, x: i8, y: i8, w: i8, h: i8 },
    Plate { cells: Vec<(i8, i8)> },
    Place { kind: Kind, x: i8, y: i8, #[serde(default)] turn: u8 },
    Move { id: u16, x: i8, y: i8, #[serde(default)] turn: u8 },
    Link { a: u16, b: u16 },
    Unlink { a: u16, b: u16 },
    Bend { a: u16, b: u16, via: Option<(i8, i8)> },
    RemovePart { id: u16 },
    RemoveRoom { id: u16 },
    RemovePlate { x: i8, y: i8 },
    Hire { who: u8 },
    LetGo { who: u8 },
    Post { who: u8, part: Option<u16> },
    Orders { orders: Orders },
    Name { name: String },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum No {
    OffTheBoard,
    NoRoomHere,
    Taken,
    NeedsOpenSpace,
    InTheWay,
    NeedsOutside,
    OneHelm,
    NothingFlows,
    AlreadyJoined,
    NoWay,
    NoBeds,
    AlreadyHired,
    RoomInUse,
    Apart,
    Missing,
}

pub fn cell(x: i8, y: i8) -> Option<usize> {
    (x >= 0 && y >= 0 && (x as usize) < W && (y as usize) < H).then(|| y as usize * W + x as usize)
}

pub fn spot(c: usize) -> (i8, i8) {
    ((c % W) as i8, (c / W) as i8)
}

const SIDES: [(i8, i8); 4] = [(1, 0), (-1, 0), (0, 1), (0, -1)];
pub const TURNS: [(i8, i8); 4] = [(1, 0), (0, -1), (-1, 0), (0, 1)];

pub fn size(kind: Kind, turn: u8) -> (i8, i8) {
    let s = kind.spec();
    if turn % 2 == 1 { (s.h, s.w) } else { (s.w, s.h) }
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Door {
    pub a: u8,
    pub b: u8,
    pub x: i8,
    pub y: i8,
    pub down: bool,
}

#[derive(Clone, Debug)]
pub struct Layout {
    pub room: [u8; CELLS],
    pub part: [u8; CELLS],
    pub doors: Vec<Door>,
    pub right: [bool; CELLS],
    pub below: [bool; CELLS],
}

impl Layout {
    pub fn solid(&self, x: i8, y: i8) -> bool {
        cell(x, y).is_some_and(|c| self.room[c] != NONE)
    }

    pub fn is_room(&self, x: i8, y: i8) -> bool {
        cell(x, y).is_some_and(|c| self.room[c] < PLATE)
    }

    pub fn floor(&self, x: i8, y: i8) -> bool {
        let Some(c) = cell(x, y) else { return false };
        cell(x, y + 1).is_none_or(|d| self.room[d] != self.room[c])
    }

    pub fn open(&self, from: usize, dir: usize) -> Option<usize> {
        let (x, y) = spot(from);
        let (dx, dy) = SIDES[dir];
        let to = cell(x + dx, y + dy)?;
        if self.room[from] >= PLATE || self.room[to] >= PLATE {
            return None;
        }
        if self.room[from] == self.room[to] {
            return Some(to);
        }
        let through = match dir {
            0 => self.right[from],
            1 => self.right[to],
            2 => self.below[from],
            _ => self.below[to],
        };
        through.then_some(to)
    }
}

impl Design {
    pub fn empty() -> Design {
        Design {
            name: "My ship".into(),
            rooms: vec![],
            plates: vec![],
            parts: vec![],
            lines: vec![],
            crew: vec![],
            orders: Orders {
                range: Range::Middle,
                aim: Aim::Guns,
            },
            next: 1,
        }
    }

    pub fn part(&self, id: u16) -> Option<&Part> {
        self.parts.iter().find(|p| p.id == id)
    }

    fn index(&self, id: u16) -> Option<usize> {
        self.parts.iter().position(|p| p.id == id)
    }

    pub fn layout(&self) -> Layout {
        let mut l = Layout {
            room: [NONE; CELLS],
            part: [NONE; CELLS],
            doors: vec![],
            right: [false; CELLS],
            below: [false; CELLS],
        };
        for &(x, y) in &self.plates {
            if let Some(c) = cell(x, y) {
                l.room[c] = PLATE;
            }
        }
        for (i, r) in self.rooms.iter().enumerate() {
            for c in r.cells() {
                l.room[c] = i as u8;
            }
        }
        for (i, p) in self.parts.iter().enumerate() {
            for c in p.cells() {
                l.part[c] = i as u8;
            }
        }
        for a in 0..self.rooms.len() {
            for b in 0..self.rooms.len() {
                self.door(a, b, &mut l);
            }
        }
        l
    }

    fn door(&self, a: usize, b: usize, l: &mut Layout) {
        let (p, q) = (self.rooms[a], self.rooms[b]);
        if p.x + p.w == q.x {
            let (top, end) = (p.y.max(q.y), (p.y + p.h).min(q.y + q.h));
            if top < end {
                let (x, y) = (p.x + p.w - 1, end - 1);
                l.right[cell(x, y).unwrap()] = true;
                l.doors.push(Door {
                    a: a as u8,
                    b: b as u8,
                    x,
                    y,
                    down: false,
                });
            }
        }
        if p.y + p.h == q.y {
            let (left, end) = (p.x.max(q.x), (p.x + p.w).min(q.x + q.w));
            if left < end {
                let (x, y) = ((left + end - 1) / 2, p.y + p.h - 1);
                l.below[cell(x, y).unwrap()] = true;
                l.doors.push(Door {
                    a: a as u8,
                    b: b as u8,
                    x,
                    y,
                    down: true,
                });
            }
        }
    }

    pub fn price(&self) -> i32 {
        let rooms: i32 = self.rooms.iter().map(|r| r.w as i32 * r.h as i32).sum();
        rooms * ROOM_CELL_PRICE
            + self.plates.len() as i32 * PLATE_PRICE
            + self.parts.iter().map(|p| p.kind.spec().price).sum::<i32>()
            + self.crew.iter().map(|h| person(h).price()).sum::<i32>()
    }

    pub fn beds(&self) -> usize {
        self.count(Kind::Cabin) * 2
    }

    pub fn count(&self, kind: Kind) -> usize {
        self.parts.iter().filter(|p| p.kind == kind).count()
    }

    pub fn fits(&self, l: &Layout, p: &Part, ignore: Option<u16>) -> Option<No> {
        if p.kind == Kind::Helm && self.parts.iter().any(|q| q.kind == p.kind && Some(q.id) != ignore) {
            return Some(No::OneHelm);
        }
        let ignore = ignore.and_then(|id| self.index(id)).map(|i| i as u8);
        let (w, h) = size(p.kind, p.turn);
        let mut home = None;
        for dy in 0..h {
            for dx in 0..w {
                let Some(c) = cell(p.x + dx, p.y + dy) else {
                    return Some(No::OffTheBoard);
                };
                if l.room[c] >= PLATE {
                    return Some(No::NoRoomHere);
                }
                if *home.get_or_insert(l.room[c]) != l.room[c] {
                    return Some(No::NoRoomHere);
                }
                if l.part[c] != NONE && Some(l.part[c]) != ignore {
                    return Some(No::Taken);
                }
            }
        }
        mount(l, p)
    }

    pub fn fits_new_room(&self, l: &Layout, p: &Part) -> Option<No> {
        if p.kind == Kind::Helm && self.count(p.kind) > 0 {
            return Some(No::OneHelm);
        }
        let (w, h) = size(p.kind, p.turn);
        let ahead = self.ahead();
        let mut touches = self.rooms.is_empty();
        for dy in 0..h {
            for dx in 0..w {
                let Some(c) = cell(p.x + dx, p.y + dy) else {
                    return Some(No::OffTheBoard);
                };
                if l.room[c] != NONE {
                    return Some(No::Taken);
                }
                if ahead[c] {
                    return Some(No::InTheWay);
                }
                touches |= SIDES.iter().any(|&(a, b)| l.is_room(p.x + dx + a, p.y + dy + b));
            }
        }
        if !touches {
            return Some(No::Apart);
        }
        mount(l, p)
    }

    pub fn spots(&self, kind: Kind, ignore: Option<u16>) -> (Vec<(i8, i8, u8)>, Vec<(i8, i8, u8)>) {
        let l = self.layout();
        let turns = if kind.spec().mount == Mount::FacingOut { 4 } else { 1 };
        let every = || (0..turns).flat_map(|turn| (0..CELLS).map(move |c| (spot(c), turn)));
        let part = |((x, y), turn)| Part { id: 0, kind, x, y, turn };
        let place = |p: Part| (p.x, p.y, p.turn);
        (
            every().map(part).filter(|p| self.fits(&l, p, ignore).is_none()).map(place).collect(),
            every().map(part).filter(|p| ignore.is_none() && self.fits_new_room(&l, p).is_none()).map(place).collect(),
        )
    }

    pub fn apply(&mut self, edit: &Edit) -> Result<Option<u16>, No> {
        match edit {
            &Edit::Room { x, y, w, h } => {
                let r = Room { id: self.next, x, y, w, h };
                let l = self.layout();
                self.room_fits(&l, &r, None)?;
                self.rooms.push(r);
                self.next += 1;
                Ok(Some(r.id))
            }
            &Edit::Reshape { id, x, y, w, h } => {
                let i = self.rooms.iter().position(|r| r.id == id).ok_or(No::Missing)?;
                let r = Room { id, x, y, w, h };
                let l = self.layout();
                self.room_fits(&l, &r, Some(i as u8))?;
                let inside = |p: &Part| {
                    let (pw, ph) = size(p.kind, p.turn);
                    p.x >= x && p.y >= y && p.x + pw <= x + w && p.y + ph <= y + h
                };
                let mut mine = self.parts.iter().filter(|p| l.room[cell(p.x, p.y).unwrap()] == i as u8);
                if !mine.all(inside) {
                    return Err(No::RoomInUse);
                }
                self.rooms[i] = r;
                Ok(Some(id))
            }
            Edit::Plate { cells } => {
                let l = self.layout();
                let ahead = self.ahead();
                let mut solid: Vec<bool> = l.room.iter().map(|&r| r != NONE).collect();
                let mut left: Vec<(i8, i8)> = cells
                    .iter()
                    .copied()
                    .filter(|&(x, y)| cell(x, y).is_some_and(|c| !solid[c] && !ahead[c]))
                    .collect();
                if left.is_empty() {
                    return Err(No::Taken);
                }
                let before = self.plates.len();
                while let Some(i) = left
                    .iter()
                    .position(|&(x, y)| SIDES.iter().any(|(a, b)| cell(x + a, y + b).is_some_and(|n| solid[n])))
                {
                    let (x, y) = left.swap_remove(i);
                    let c = cell(x, y).unwrap();
                    if !solid[c] {
                        solid[c] = true;
                        self.plates.push((x, y));
                    }
                }
                if self.plates.len() == before { Err(No::Apart) } else { Ok(None) }
            }
            &Edit::Place { kind, x, y, turn } => {
                let l = self.layout();
                let p = Part { id: self.next, kind, x, y, turn: turn % 4 };
                if let Some(no) = self.fits(&l, &p, None) {
                    if self.fits_new_room(&l, &p).is_some() {
                        return Err(no);
                    }
                    let (w, h) = size(kind, turn);
                    self.apply(&Edit::Room { x, y, w, h })?;
                }
                let id = self.next;
                self.next += 1;
                self.parts.push(Part { id, ..p });
                self.join_up(id);
                self.fill_posts();
                Ok(Some(id))
            }
            &Edit::Move { id, x, y, turn } => {
                let i = self.index(id).ok_or(No::Missing)?;
                let p = Part { x, y, turn: turn % 4, ..self.parts[i] };
                if let Some(no) = self.fits(&self.layout(), &p, Some(id)) {
                    return Err(no);
                }
                self.parts[i] = p;
                Ok(Some(id))
            }
            &Edit::Link { a, b } => {
                let (p, q) = (self.part(a).ok_or(No::Missing)?, self.part(b).ok_or(No::Missing)?);
                if a == b || p.kind.flow_to(q.kind).is_none() {
                    return Err(No::NothingFlows);
                }
                let l = self.layout();
                let first = Line { a, b, via: None };
                let path = self.route(&l, &first).ok_or(No::NoWay)?;
                let line = match self.lines.iter().filter(|l| same(l, a, b)).count() {
                    0 => first,
                    1 => self.second_way(&l, &first, &path).ok_or(No::AlreadyJoined)?,
                    _ => return Err(No::AlreadyJoined),
                };
                self.lines.push(line);
                Ok(None)
            }
            &Edit::Unlink { a, b } => {
                let i = self.lines.iter().rposition(|l| same(l, a, b)).ok_or(No::Missing)?;
                self.lines.remove(i);
                Ok(None)
            }
            &Edit::Bend { a, b, via } => {
                let l = self.layout();
                let i = self.lines.iter().position(|l| same(l, a, b)).ok_or(No::Missing)?;
                let line = Line { via, ..self.lines[i] };
                self.route(&l, &line).ok_or(No::NoWay)?;
                self.lines[i] = line;
                Ok(None)
            }
            &Edit::RemovePart { id } => {
                let i = self.index(id).ok_or(No::Missing)?;
                self.parts.remove(i);
                self.lines.retain(|l| l.a != id && l.b != id);
                for h in &mut self.crew {
                    if h.post == Some(id) {
                        h.post = None;
                    }
                }
                let beds = self.beds();
                self.crew.truncate(beds);
                Ok(None)
            }
            &Edit::RemoveRoom { id } => {
                let i = self.rooms.iter().position(|r| r.id == id).ok_or(No::Missing)?;
                let l = self.layout();
                let inside: Vec<u16> = self
                    .parts
                    .iter()
                    .filter(|p| l.room[cell(p.x, p.y).unwrap()] == i as u8)
                    .map(|p| p.id)
                    .collect();
                for p in inside {
                    self.apply(&Edit::RemovePart { id: p })?;
                }
                self.rooms.remove(i);
                Ok(None)
            }
            &Edit::RemovePlate { x, y } => {
                let before = self.plates.len();
                self.plates.retain(|&p| p != (x, y));
                if self.plates.len() == before { Err(No::Missing) } else { Ok(None) }
            }
            &Edit::Hire { who } => {
                if who as usize >= PEOPLE.len() {
                    return Err(No::Missing);
                }
                if self.crew.iter().any(|h| h.who == who) {
                    return Err(No::AlreadyHired);
                }
                if self.crew.len() >= self.beds() {
                    return Err(No::NoBeds);
                }
                self.crew.push(Hand { who, post: None });
                self.fill_posts();
                Ok(None)
            }
            &Edit::LetGo { who } => {
                self.crew.retain(|h| h.who != who);
                Ok(None)
            }
            &Edit::Post { who, part } => {
                if let Some(id) = part {
                    let p = self.part(id).ok_or(No::Missing)?;
                    p.kind.spec().post.ok_or(No::NothingFlows)?;
                    for h in &mut self.crew {
                        if h.post == part {
                            h.post = None;
                        }
                    }
                }
                let h = self.crew.iter_mut().find(|h| h.who == who).ok_or(No::Missing)?;
                h.post = part;
                Ok(None)
            }
            &Edit::Orders { orders } => {
                self.orders = orders;
                Ok(None)
            }
            Edit::Name { name } => {
                self.name = name.chars().take(24).collect();
                Ok(None)
            }
        }
    }

    pub fn ahead(&self) -> [bool; CELLS] {
        let mut out = [false; CELLS];
        for p in self.parts.iter().filter(|p| p.kind.spec().mount == Mount::FacingOut) {
            let (dx, dy) = p.outward();
            for c in p.cells() {
                let (x, y) = spot(c);
                for k in 1..=W as i8 {
                    if let Some(n) = cell(x + dx * k, y + dy * k) {
                        out[n] = true;
                    }
                }
            }
        }
        out
    }

    fn room_fits(&self, l: &Layout, r: &Room, ignore: Option<u8>) -> Result<(), No> {
        if r.w < 1 || r.h < 1 || cell(r.x, r.y).is_none() || cell(r.x + r.w - 1, r.y + r.h - 1).is_none() {
            return Err(No::OffTheBoard);
        }
        if r.cells().any(|c| l.room[c] != NONE && Some(l.room[c]) != ignore) {
            return Err(No::Taken);
        }
        let ahead = self.ahead();
        if r.cells().any(|c| ahead[c] && l.room[c] == NONE) {
            return Err(No::InTheWay);
        }
        Ok(())
    }

    fn second_way(&self, l: &Layout, line: &Line, first: &[u8]) -> Option<Line> {
        let (a, b) = (self.part(line.a)?, self.part(line.b)?);
        let ends: Vec<usize> = a.cells().chain(b.cells()).collect();
        let mut without = l.clone();
        let mut shut = false;
        for &c in first {
            if !ends.contains(&(c as usize)) {
                without.room[c as usize] = NONE;
                shut = true;
            }
        }
        if !shut {
            return None;
        }
        let other = trace(&without, &a.cells().collect::<Vec<_>>(), &b.cells().collect::<Vec<_>>())?;
        let open: Vec<u8> = other.iter().copied().filter(|&c| !ends.contains(&(c as usize))).collect();
        let far = |c: u8| {
            let (x, y) = spot(c as usize);
            first.iter().map(|&f| (spot(f as usize).0 - x).abs() + (spot(f as usize).1 - y).abs()).min().unwrap_or(0)
        };
        let via = open.iter().copied().max_by_key(|&c| far(c))?;
        Some(Line { via: Some(spot(via as usize)), ..*line })
    }

    fn joined(&self, a: u16, b: u16) -> bool {
        self.lines.iter().any(|l| same(l, a, b))
    }

    fn reaches(&self, from: u16, flow: Flow, want: impl Fn(Kind) -> bool) -> bool {
        let mut seen = vec![from];
        let mut i = 0;
        while i < seen.len() {
            let at = seen[i];
            i += 1;
            if at != from && self.part(at).is_some_and(|p| want(p.kind)) {
                return true;
            }
            for l in &self.lines {
                let other = if l.a == at {
                    l.b
                } else if l.b == at {
                    l.a
                } else {
                    continue;
                };
                if !seen.contains(&other) && self.flow(l) == Some(flow) {
                    seen.push(other);
                }
            }
        }
        false
    }

    pub fn flow(&self, l: &Line) -> Option<Flow> {
        self.part(l.a)?.kind.flow_to(self.part(l.b)?.kind)
    }

    fn nearest(&self, from: u16, want: impl Fn(&Part) -> bool) -> Option<u16> {
        let l = self.layout();
        self.parts
            .iter()
            .filter(|p| p.id != from && want(p) && !self.joined(from, p.id))
            .filter_map(|p| {
                let path = self.route(&l, &Line { a: from, b: p.id, via: None })?;
                Some((path.len(), p.id))
            })
            .min()
            .map(|(_, id)| id)
    }

    fn join(&mut self, a: u16, b: Option<u16>) {
        if let Some(b) = b {
            self.lines.push(Line { a, b, via: None });
        }
    }

    pub fn join_up(&mut self, id: u16) {
        let kind = self.part(id).unwrap().kind;
        let spec = kind.spec();
        if kind.is_electric() {
            let source = self.nearest(id, |p| p.kind.is_source());
            self.join(id, source);
            if kind.is_source() {
                for other in self.ids(|k| k.is_electric() && !k.is_source()) {
                    if !self.reaches(other, Flow::Power, Kind::is_source) {
                        self.join(id, Some(other));
                    }
                }
            }
        }
        if spec.burns > 0 || spec.charges > 0 {
            let store = self.nearest(id, |p| p.kind == Kind::Magazine);
            self.join(id, store);
            if spec.charges > 0 {
                for other in self.ids(|k| k.spec().burns > 0) {
                    if !self.reaches(other, Flow::Charges, |k| k == Kind::Magazine) {
                        self.join(id, Some(other));
                    }
                }
            }
        }
        if kind.wants_cooling() {
            let cooler = self.nearest(id, |p| p.kind.is_cooler());
            self.join(id, cooler);
        }
        if kind.is_cooler() {
            let bare: Vec<u16> = self
                .ids(Kind::wants_cooling)
                .into_iter()
                .filter(|&o| !self.lines.iter().any(|l| (l.a == o || l.b == o) && self.flow(l) == Some(Flow::Heat)))
                .collect();
            for &o in &bare {
                self.join(id, Some(o));
            }
            let hot = if bare.is_empty() {
                self.nearest(id, |p| p.kind == Kind::Reactor).or_else(|| self.nearest(id, |p| p.kind.wants_cooling()))
            } else {
                None
            };
            self.join(id, hot);
        }
    }

    pub fn rewire(&mut self) {
        self.lines.clear();
        let all = self.parts.clone();
        self.parts.clear();
        for early in [true, false] {
            for p in all.iter().filter(|p| (p.kind.is_source() || p.kind.is_cooler() || p.kind == Kind::Magazine) == early) {
                self.parts.push(*p);
                self.join_up(p.id);
            }
        }
        self.parts = all;
    }

    fn ids(&self, want: impl Fn(Kind) -> bool) -> Vec<u16> {
        self.parts.iter().filter(|p| want(p.kind)).map(|p| p.id).collect()
    }

    pub fn fill_posts(&mut self) {
        loop {
            let free: Vec<Part> = self
                .parts
                .iter()
                .filter(|p| p.kind.spec().post.is_some() && !self.crew.iter().any(|h| h.post == Some(p.id)))
                .copied()
                .collect();
            let best = self
                .crew
                .iter()
                .enumerate()
                .filter(|(_, h)| h.post.is_none())
                .flat_map(|(i, h)| {
                    free.iter().filter_map(move |p| {
                        let skill = p.kind.spec().post?;
                        let level = person(h).skill(skill);
                        let worth = level * 2 + u8::from(p.kind.is_weapon());
                        (level > 0 && p.kind != Kind::Reactor).then_some((worth, i, p.id))
                    })
                })
                .max_by_key(|&(worth, i, id)| (worth, 100 - i, 1000 - id as i32));
            let Some((_, i, id)) = best else { break };
            self.crew[i].post = Some(id);
        }
    }

    pub fn route(&self, l: &Layout, line: &Line) -> Option<Vec<u8>> {
        let (a, b) = (self.part(line.a)?, self.part(line.b)?);
        match line.via {
            None => trace(l, &a.cells().collect::<Vec<_>>(), &b.cells().collect::<Vec<_>>()),
            Some((x, y)) => {
                let mid = [cell(x, y)?];
                let mut path = trace(l, &a.cells().collect::<Vec<_>>(), &mid)?;
                path.extend(trace(l, &mid, &b.cells().collect::<Vec<_>>())?.into_iter().skip(1));
                Some(path)
            }
        }
    }
}

fn same(l: &Line, a: u16, b: u16) -> bool {
    (l.a == a && l.b == b) || (l.a == b && l.b == a)
}

fn mount(l: &Layout, p: &Part) -> Option<No> {
    let (w, h) = size(p.kind, p.turn);
    match p.kind.spec().mount {
        Mount::Anywhere => None,
        Mount::FacingOut => {
            let (dx, dy) = p.outward();
            let blocked = p.cells().any(|c| {
                let (x, y) = spot(c);
                (1..=W as i8).any(|k| {
                    let (ax, ay) = (x + dx * k, y + dy * k);
                    let own = ax >= p.x && ax < p.x + w && ay >= p.y && ay < p.y + h;
                    !own && l.solid(ax, ay)
                })
            });
            blocked.then_some(No::NeedsOpenSpace)
        }
        Mount::OnTheSkin => {
            let outside = (0..h).any(|r| !l.solid(p.x - 1, p.y + r) || !l.solid(p.x + w, p.y + r))
                || (0..w).any(|c| !l.solid(p.x + c, p.y - 1) || !l.solid(p.x + c, p.y + h));
            (!outside).then_some(No::NeedsOutside)
        }
    }
}

fn trace(l: &Layout, from: &[usize], to: &[usize]) -> Option<Vec<u8>> {
    let mut best = [u16::MAX; CELLS * 4];
    let mut prev = [u16::MAX; CELLS * 4];
    let mut buckets: Vec<Vec<u16>> = vec![vec![]; 1];
    for &c in from {
        for d in 0..4 {
            best[c * 4 + d] = 0;
            buckets[0].push((c * 4 + d) as u16);
        }
    }
    let mut cost = 0;
    while cost < buckets.len() {
        let mut i = 0;
        while i < buckets[cost].len() {
            let s = buckets[cost][i] as usize;
            i += 1;
            if (best[s] as usize) < cost {
                continue;
            }
            let (c, dir) = (s / 4, s % 4);
            if to.contains(&c) {
                let mut path = vec![c as u8];
                let mut at = s;
                while prev[at] != u16::MAX {
                    at = prev[at] as usize;
                    if *path.last().unwrap() as usize != at / 4 {
                        path.push((at / 4) as u8);
                    }
                }
                path.reverse();
                return Some(path);
            }
            let (x, y) = spot(c);
            for (d, &(dx, dy)) in SIDES.iter().enumerate() {
                let Some(n) = cell(x + dx, y + dy).filter(|&n| l.room[n] < PLATE) else {
                    continue;
                };
                let next = cost + 4 + usize::from(d != dir);
                if (best[n * 4 + d] as usize) > next {
                    best[n * 4 + d] = next as u16;
                    prev[n * 4 + d] = s as u16;
                    if buckets.len() <= next {
                        buckets.resize(next + 1, vec![]);
                    }
                    buckets[next].push((n * 4 + d) as u16);
                }
            }
        }
        cost += 1;
    }
    None
}

impl Room {
    pub fn cells(&self) -> impl Iterator<Item = usize> + use<> {
        let r = *self;
        (0..r.h).flat_map(move |dy| (0..r.w).map(move |dx| (r.y + dy) as usize * W + (r.x + dx) as usize))
    }
}

impl Part {
    pub fn outward(&self) -> (i8, i8) {
        let (dx, dy) = TURNS[self.turn as usize % 4];
        if self.kind == Kind::Engine { (-dx, -dy) } else { (dx, dy) }
    }

    pub fn cells(&self) -> impl Iterator<Item = usize> + use<> {
        let (w, h) = size(self.kind, self.turn);
        let (x, y) = (self.x, self.y);
        (0..h).flat_map(move |dy| (0..w).map(move |dx| (y + dy) as usize * W + (x + dx) as usize))
    }
}

pub fn person(h: &Hand) -> &'static Person {
    &PEOPLE[h.who as usize % PEOPLE.len()]
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Wrong {
    NoRooms,
    NoPower,
    NoEngine,
    NoWeapon,
    NoHelm,
    Loose,
    LooseArmour,
    PartNoPower,
    PartNoCharges,
    PartNoCooling,
    PartBlocked,
    TooDear,
    ShortOfPower,
    LineLost,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Problem {
    pub what: Wrong,
    pub part: Option<u16>,
    pub room: Option<u16>,
    pub stops: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct Route {
    pub a: u16,
    pub b: u16,
    pub flow: Flow,
    pub path: Vec<u8>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Report {
    pub price: i32,
    pub cap: i32,
    pub mass: f32,
    pub push: f32,
    pub makes: f32,
    pub draws: f32,
    pub warms: f32,
    pub sheds: f32,
    pub soaks: f32,
    pub charges: i32,
    pub spends: f32,
    pub beds: usize,
    pub problems: Vec<Problem>,
    pub flies: bool,
    pub routes: Vec<Route>,
    pub doors: Vec<Door>,
    pub ahead: Vec<u8>,
}

impl Design {
    pub fn mass(&self) -> f32 {
        let l = self.layout();
        let mut mass = self.plates.len() as f32 * PLATE_MASS;
        for c in 0..CELLS {
            if l.room[c] >= PLATE {
                continue;
            }
            mass += CELL_MASS;
            let (x, y) = spot(c);
            for (dx, dy) in SIDES {
                if cell(x + dx, y + dy).is_none_or(|n| l.room[n] != l.room[c]) {
                    mass += WALL_MASS;
                }
            }
        }
        mass + self.parts.iter().map(|p| p.kind.spec().mass).sum::<f32>()
    }

    pub fn loose(&self, l: &Layout) -> Vec<usize> {
        let mut group = [0u8; CELLS];
        let mut sizes = vec![0usize];
        for start in 0..CELLS {
            if l.room[start] == NONE || group[start] != 0 {
                continue;
            }
            let id = sizes.len() as u8;
            sizes.push(0);
            let mut stack = vec![start];
            group[start] = id;
            while let Some(c) = stack.pop() {
                sizes[id as usize] += 1;
                let (x, y) = spot(c);
                for (dx, dy) in SIDES {
                    if let Some(n) = cell(x + dx, y + dy)
                        && l.room[n] != NONE
                        && group[n] == 0
                    {
                        group[n] = id;
                        stack.push(n);
                    }
                }
            }
        }
        let main = (0..sizes.len()).max_by_key(|&i| (sizes[i], usize::MAX - i)).unwrap_or(0) as u8;
        (0..CELLS).filter(|&c| group[c] != 0 && group[c] != main).collect()
    }

    pub fn inspect(&self) -> Report {
        let l = self.layout();
        let mut problems = vec![];
        let mut wrong = |what, part, room, stops| problems.push(Problem { what, part, room, stops });
        if self.rooms.is_empty() {
            wrong(Wrong::NoRooms, None, None, true);
        }
        if self.count(Kind::Reactor) + self.count(Kind::Battery) == 0 {
            wrong(Wrong::NoPower, None, None, true);
        }
        if self.count(Kind::Engine) == 0 {
            wrong(Wrong::NoEngine, None, None, true);
        }
        if !self.parts.iter().any(|p| p.kind.is_weapon()) {
            wrong(Wrong::NoWeapon, None, None, true);
        }
        if self.count(Kind::Helm) == 0 {
            wrong(Wrong::NoHelm, None, None, false);
        }
        let loose = self.loose(&l);
        for (i, r) in self.rooms.iter().enumerate() {
            if loose.iter().any(|&c| l.room[c] == i as u8) {
                wrong(Wrong::Loose, None, Some(r.id), true);
            }
        }
        if loose.iter().any(|&c| l.room[c] == PLATE) {
            wrong(Wrong::LooseArmour, None, None, true);
        }
        for p in &self.parts {
            if mount(&l, p).is_some() {
                wrong(Wrong::PartBlocked, Some(p.id), None, true);
            }
            let s = p.kind.spec();
            if s.draws > 0.0 && !self.reaches(p.id, Flow::Power, Kind::is_source) {
                wrong(Wrong::PartNoPower, Some(p.id), None, p.kind.is_weapon() || p.kind == Kind::Engine);
            }
            if s.burns > 0 && !self.reaches(p.id, Flow::Charges, |k| k == Kind::Magazine) {
                wrong(Wrong::PartNoCharges, Some(p.id), None, p.kind.is_weapon());
            }
            if p.kind.wants_cooling() && !self.reaches(p.id, Flow::Heat, Kind::is_cooler) {
                wrong(Wrong::PartNoCooling, Some(p.id), None, false);
            }
        }
        let sum = |f: fn(Kind) -> f32| self.parts.iter().map(|p| f(p.kind)).sum::<f32>();
        let (makes, draws) = (sum(|k| k.spec().makes), sum(|k| k.spec().draws));
        if draws > makes + 0.01 {
            wrong(Wrong::ShortOfPower, None, None, false);
        }
        let price = self.price();
        if price > CAP {
            wrong(Wrong::TooDear, None, None, true);
        }
        let mut routes = vec![];
        for line in &self.lines {
            match (self.route(&l, line), self.flow(line)) {
                (Some(path), Some(flow)) => routes.push(Route { a: line.a, b: line.b, flow, path }),
                _ => wrong(Wrong::LineLost, Some(line.a), None, true),
            }
        }
        let mass = self.mass();
        Report {
            price,
            cap: CAP,
            mass,
            push: self.count(Kind::Engine) as f32 * crate::fight::THRUST / mass.max(1.0),
            makes,
            draws,
            warms: sum(|k| k.spec().warms),
            sheds: self.count(Kind::Radiator) as f32 * crate::fight::SHED * 80.0,
            soaks: self.parts.iter().filter(|p| p.kind == Kind::Water).map(|p| p.kind.spec().holds * 90.0).sum(),
            charges: self.parts.iter().map(|p| p.kind.spec().charges).sum(),
            spends: self.parts.iter().map(|p| p.kind.spec().burns as f32 / p.kind.spec().reload).sum(),
            beds: self.beds(),
            flies: !problems.iter().any(|p| p.stops),
            problems,
            routes,
            doors: l.doors.clone(),
            ahead: self.ahead().iter().enumerate().filter(|a| *a.1).map(|a| a.0 as u8).collect(),
        }
    }
}
