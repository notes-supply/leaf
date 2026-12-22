use super::{CELL_HP, DT, Event, Fight, Task, WORKS_AT, What, stand};
use crate::design::{CELLS, Layout, NONE, PLATE, cell, spot};
use crate::parts::{Flow, Kind};

impl Fight {
    pub(super) fn crew(&mut self, side: usize) {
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

    pub(super) fn done(&self, side: usize, m: usize) -> bool {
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

    pub(super) fn decide(&mut self, side: usize, m: usize, silent: bool) {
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

    pub(super) fn goal(&self, side: usize, task: Task) -> Option<usize> {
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

    pub(super) fn send(&mut self, side: usize, m: usize, task: Task) {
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

    pub(super) fn walk(&mut self, side: usize, m: usize) {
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

    pub(super) fn work(&mut self, side: usize, m: usize) {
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
