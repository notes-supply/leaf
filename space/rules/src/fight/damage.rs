use super::{BOLT, Event, Fight, Flying, HULL, MISSILE, MISSILE_REACH, PELLET, SHELL, SHELL_REACH, Ship, Shot, Task, Track, WALL, WORKS_AT, What, march};
use crate::design::{CELLS, NONE, PLATE, cell, spot};
use crate::parts::Kind;

impl Fight {
    pub(super) fn arrive(&mut self, f: &Flying, foe: usize, from: (f32, f32), to: (f32, f32)) -> bool {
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

    pub(super) fn bolt(&mut self, foe: usize, hits: &[(u8, f32, f32)], lx: f32, ly: f32, ux: f32, uy: f32) {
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

    pub(super) fn blast(&mut self, foe: usize, c: usize, force: f32, reach: f32, by: Shot, why: Option<u32>) {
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

    pub(super) fn hurt_near(&mut self, foe: usize, c: usize, reach: f32, dmg: f32, by: Shot) {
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

    pub(super) fn hurt(&mut self, side: usize, m: usize, dmg: f32, by: Shot) {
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

    pub(super) fn wreck_lines(&mut self, side: usize, c: usize, by: Shot, why: Option<u32>) {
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

    pub(super) fn harm(&mut self, side: usize, p: usize, dmg: f32, by: Shot, why: Option<u32>) {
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

    pub(super) fn cook(&mut self, side: usize, p: usize, why: Option<u32>) {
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

    pub(super) fn dent(&mut self, side: usize, c: usize, dmg: f32, by: Shot, why: Option<u32>) {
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

    pub(super) fn lose(&mut self, side: usize, c: usize, by: Shot, why: Option<u32>) {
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

    pub(super) fn flee(&mut self, side: usize, m: usize, c: usize) {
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
}

fn ship_mass(ship: &mut Ship, p: usize) {
    ship.mass -= ship.units[p].kind.spec().mass;
}
