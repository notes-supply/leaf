use super::{DT, Event, Fight, SHED, Shot, State, WORKS_AT, What};
use crate::design::{CELLS, NONE, PLATE, W, cell, spot};
use crate::parts::{Flow, Kind};

impl Fight {
    pub(super) fn power(&mut self, side: usize) {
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

    pub(super) fn heat(&mut self, side: usize, dt: f32) {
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

    pub(super) fn flames(&mut self, side: usize, dt: f32) {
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

    pub(super) fn air(&mut self, side: usize, dt: f32) {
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

    pub(super) fn states(&mut self, side: usize) {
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

    pub(super) fn why_dry(&self, side: usize, i: usize, flow: Flow) -> Option<u32> {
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
}

fn near(a: u8, b: u8, r: i8) -> bool {
    let ((ax, ay), (bx, by)) = (spot(a as usize), spot(b as usize));
    (ax - bx).abs() <= r && (ay - by).abs() <= r
}
