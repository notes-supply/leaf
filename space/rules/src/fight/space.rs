use super::{BURN, Beam, Cloud, DT, Fight, Flying, Kind, Rock, SCATTER_RANGE, Shot, State, THRUST, Track, Unit, WORKS_AT, march};
use crate::design::{Aim, TURNS, cell};
use crate::fight::{BOLT_SPEED, MISSILE_SPEED, SHELL_SPEED, Ship};

const RANGES: [f32; 3] = [13.0, 24.0, 35.0];
const BURST: f32 = 0.6;
const CRUISE: f32 = 0.2;
const TOP_SPEED: f32 = 15.0;

fn unit(x: f32, y: f32) -> (f32, f32, f32) {
    let len = (x * x + y * y).sqrt().max(0.0001);
    (x / len, y / len, len)
}

fn cap(x: f32, y: f32, most: f32) -> (f32, f32) {
    let (ux, uy, len) = unit(x, y);
    let l = len.min(most);
    (ux * l, uy * l)
}

impl Ship {
    pub fn pushes(&self, dir: usize, side: f32) -> f32 {
        let all: f32 = self.push.iter().sum();
        (self.push[dir] + all * side) / self.mass.max(1.0)
    }

    pub fn agility(&self) -> f32 {
        self.push.iter().sum::<f32>() / self.mass.max(1.0)
    }

    pub fn out(&self, dx: f32, dy: f32) -> (f32, f32) {
        let dx = dx * self.way;
        (dx * self.cos - dy * self.sin, dx * self.sin + dy * self.cos)
    }

    fn inward(&self, x: f32, y: f32) -> (f32, f32) {
        ((x * self.cos + y * self.sin) * self.way, y * self.cos - x * self.sin)
    }

    pub fn aims(&self, u: &Unit) -> (f32, f32) {
        let (dx, dy) = TURNS[u.turn as usize % 4];
        self.out(dx as f32, dy as f32)
    }

    fn battery(&self) -> (f32, f32) {
        let (mut x, mut y) = (0.0, 0.0);
        for u in self.units.iter().filter(|u| u.kind.is_weapon() && u.kind != Kind::Rack && !u.gone && u.hp > 0.0) {
            let (dx, dy) = TURNS[u.turn as usize % 4];
            let worth = u.kind.spec().price as f32;
            x += dx as f32 * worth;
            y += dy as f32 * worth;
        }
        if x * x + y * y < 1.0 {
            return (1.0, 0.0);
        }
        let (ux, uy, _) = unit(x, y);
        (ux, uy)
    }
}

impl Fight {
    pub(super) fn set_out(&mut self) {
        let lift = self.rng.swing() * 5.0;
        for (s, ship) in self.ships.iter_mut().enumerate() {
            let side = if s == 0 { -1.0 } else { 1.0 };
            ship.x = side * 19.0;
            ship.y = side * lift;
            ship.way = -side;
            ship.round = side * if self.rng.f() < 0.5 { 1.0 } else { -1.0 };
        }
        let want = 3 + self.rng.below(3);
        for _ in 0..40 {
            if self.rocks.len() >= want {
                break;
            }
            let r = 1.8 + self.rng.f() * 2.6;
            let (x, y) = (self.rng.swing() * 34.0, self.rng.swing() * 26.0);
            let clear = self.ships.iter().all(|s| unit(x - s.x, y - s.y).2 > s.reach + r + 4.0);
            let apart = self.rocks.iter().all(|k| unit(x - k.x, y - k.y).2 > k.r + r + 7.0);
            let lane = y.abs() > r + 1.5;
            if clear && apart && lane {
                self.rocks.push(Rock { x, y, r });
            }
        }
    }

    pub fn apart(&self) -> f32 {
        let [a, b] = &self.ships;
        unit(a.x - b.x, a.y - b.y).2
    }

    pub(super) fn local(&self, side: usize, x: f32, y: f32) -> (f32, f32) {
        let s = &self.ships[side];
        let (dx, dy) = s.inward(x - s.x, y - s.y);
        (s.cx + dx, s.cy + dy)
    }

    pub fn world(&self, side: usize, x: f32, y: f32) -> (f32, f32) {
        let s = &self.ships[side];
        let (dx, dy) = s.out(x - s.cx, y - s.cy);
        (s.x + dx, s.y + dy)
    }

    pub(super) fn drift(&mut self) {
        for c in &mut self.clouds {
            c.age += DT;
            c.x += c.vx * DT;
            c.y += c.vy * DT;
            c.vx *= 1.0 - 1.6 * DT;
            c.vy *= 1.0 - 1.6 * DT;
            c.r = 2.0 + 3.2 * (c.age * 0.7).min(1.0);
        }
        self.clouds.retain(|c| c.age < 13.0);
    }

    fn haze(&self, a: (f32, f32), b: (f32, f32)) -> f32 {
        let (ux, uy, len) = unit(b.0 - a.0, b.1 - a.1);
        self.clouds
            .iter()
            .map(|c| {
                let along = ((c.x - a.0) * ux + (c.y - a.1) * uy).clamp(0.0, len);
                let off = unit(a.0 + ux * along - c.x, a.1 + uy * along - c.y).2;
                (1.0 - off / c.r).max(0.0) * (1.0 - c.age / 13.0)
            })
            .sum()
    }

    fn rock_in(&self, a: (f32, f32), b: (f32, f32)) -> Option<(f32, f32)> {
        let (ux, uy, len) = unit(b.0 - a.0, b.1 - a.1);
        let mut near = len;
        let mut hit = None;
        for k in &self.rocks {
            let along = (k.x - a.0) * ux + (k.y - a.1) * uy;
            let off = (k.x - a.0) * uy - (k.y - a.1) * ux;
            let half = k.r * k.r - off * off;
            if half <= 0.0 {
                continue;
            }
            let t = along - half.sqrt();
            if t > 0.0 && t < near {
                near = t;
                hit = Some((a.0 + ux * t, a.1 + uy * t));
            }
        }
        hit
    }

    pub(super) fn fly(&mut self) {
        for s in 0..2 {
            let (wish, dodging) = self.wish(s);
            let foe = (self.ships[1 - s].x, self.ships[1 - s].y);
            let ship = &mut self.ships[s];
            ship.push = [0.0; 4];
            for u in ship.units.iter().filter(|u| u.kind == Kind::Engine && u.state == State::Works) {
                ship.push[u.turn as usize % 4] += THRUST * u.share;
            }
            let pilot = ship.pilot();
            let grip = pilot.map_or(0.0, |p| 0.8 + 0.08 * p as f32);
            let keen = if dodging { 9.0 } else { 2.2 };
            let flown = ship.course.is_some() || ship.steer != (0.0, 0.0);
            let side = if dodging || flown { BURST } else { CRUISE };
            let (ax, ay) = ship.inward((wish.0 - ship.vx) * keen, (wish.1 - ship.vy) * keen);
            let limit = |v: f32, plus: f32, minus: f32| v.clamp(-minus * grip, plus * grip);
            let gx = limit(ax, ship.pushes(0, side), ship.pushes(2, side));
            let gy = limit(ay, ship.pushes(3, side), ship.pushes(1, side));
            let most = |v: f32, dir: usize| (v / ship.pushes(dir, side).max(0.01)).clamp(0.0, 1.0);
            let now = [most(gx, 0), most(-gy, 1), most(-gx, 2), most(gy, 3)];
            for (u, n) in ship.used.iter_mut().zip(now) {
                *u += (n - *u) * 0.35;
            }
            let (ox, oy) = ship.out(gx, gy);
            ship.vx += ox * DT;
            ship.vy += oy * DT;
            ship.x += ship.vx * DT;
            ship.y += ship.vy * DT;

            let nimble = (ship.agility() * grip * 2.4 / ship.reach.max(3.0)).clamp(0.0, 6.0);
            let (tx, ty, _) = unit(foe.0 - ship.x, foe.1 - ship.y);
            let (bx, by) = ship.battery();
            let turn = |way: f32| {
                let fx = bx * way;
                (fx * tx + by * ty, fx * ty - by * tx)
            };
            let (keep, other) = (turn(ship.way), turn(-ship.way));
            if ship.flip <= 0.0 && other.0 > keep.0 + 0.25 && nimble > 0.2 {
                ship.flip = 1.0;
            }
            if ship.flip > 0.0 {
                let before = ship.flip;
                ship.flip = (ship.flip - DT * (0.35 + nimble * 0.16)).max(0.0);
                if before > 0.5 && ship.flip <= 0.5 {
                    ship.way = -ship.way;
                }
            }
            let (wc, ws) = if ship.flip > 0.5 { other } else { keep };
            let off = wc * ship.cos + ws * ship.sin;
            let across = ws * ship.cos - wc * ship.sin;
            let error = if off > 0.0 { across } else { across.signum() * (2.0 - across.abs()) };
            let want = (error * 2.6).clamp(-1.5, 1.5);
            ship.spin += (want - ship.spin).clamp(-nimble * DT, nimble * DT);
            let a = ship.spin * DT;
            let (c, k) = (1.0 - a * a / 2.0, a - a * a * a / 6.0);
            let (nc, ns, _) = unit(ship.cos * c - ship.sin * k, ship.sin * c + ship.cos * k);
            ship.cos = nc;
            ship.sin = ns;
        }
        self.bump();
    }

    fn wish(&mut self, s: usize) -> ((f32, f32), bool) {
        if self.t.is_multiple_of(120) && self.rng.f() < 0.35 {
            self.ships[s].round = -self.ships[s].round;
        }
        let (dx, dy, _) = unit(self.ships[1 - s].x - self.ships[s].x, self.ships[1 - s].y - self.ships[s].y);
        if let Some(round) = self.blind_side(s, dx, dy) {
            self.ships[s].round = round;
        } else if dy.abs() > 0.42 {
            self.ships[s].round = (dx * dy).signum();
        }
        let ship = &self.ships[s];
        let foe = &self.ships[1 - s];
        let fast = (ship.agility() * 1.1).min(TOP_SPEED);
        let (tx, ty, away) = unit(foe.x - ship.x, foe.y - ship.y);
        let mut v = if ship.steer != (0.0, 0.0) {
            cap(ship.steer.0 * fast, ship.steer.1 * fast, fast)
        } else if let Some((cx, cy)) = ship.course {
            cap((cx - ship.x) * 0.9, (cy - ship.y) * 0.9, fast)
        } else {
            let gap = away - RANGES[ship.orders.range as usize] - (ship.reach + foe.reach - 10.0) * 0.5;
            let along = (gap * 0.7).clamp(-fast, fast);
            let round = fast * if self.blind_side(s, tx, ty).is_some() || self.rock_in((ship.x, ship.y), (foe.x, foe.y)).is_some() { 0.8 } else { 0.42 } * ship.round;
            (tx * along - ty * round + foe.vx * 0.3, ty * along + tx * round + foe.vy * 0.3)
        };
        for k in &self.rocks {
            let (ux, uy, d) = unit(ship.x - k.x, ship.y - k.y);
            let room = d - k.r - ship.reach;
            if room < 5.0 {
                let shove = (5.0 - room) * 1.6;
                let way = if v.1 * ux - v.0 * uy >= 0.0 { 1.1 } else { -1.1 };
                v.0 += (ux - uy * way) * shove;
                v.1 += (uy + ux * way) * shove;
            }
        }
        if let Some((dx, dy)) = self.dodge(s) {
            return ((ship.vx + dx * 12.0, ship.vy + dy * 12.0), true);
        }
        (cap(v.0, v.1, fast), false)
    }

    fn blind_side(&self, s: usize, tx: f32, ty: f32) -> Option<f32> {
        let (me, foe) = (&self.ships[s], &self.ships[1 - s]);
        me.pilot().filter(|&p| p > 0)?;
        let away = unit(foe.x - me.x, foe.y - me.y).2;
        let swing = (me.agility() * 1.1).min(TOP_SPEED) * 0.8 / away.max(6.0);
        let turns = foe.pilot().map_or(0.0, |p| foe.agility() * (0.8 + 0.08 * p as f32) * 2.4 / foe.reach.max(3.0));
        if turns > swing * 1.6 {
            return None;
        }
        let (bx, by) = foe.battery();
        let (wx, wy) = foe.out(bx, by);
        let across = wy * tx - wx * ty;
        Some(if across.abs() < 0.03 { me.round } else { -across.signum() })
    }

    fn dodge(&self, s: usize) -> Option<(f32, f32)> {
        let ship = &self.ships[s];
        let pilot = ship.pilot()?;
        let sees = 0.6 + 0.35 * pilot as f32;
        let mut soonest = f32::MAX;
        let mut to = None;
        for f in self.shots.iter().filter(|f| f.side as usize != s && f.kind == Shot::Shell) {
            let (rx, ry) = (ship.x - f.x, ship.y - f.y);
            let (vx, vy) = (f.vx - ship.vx, f.vy - ship.vy);
            let speed2 = (vx * vx + vy * vy).max(1.0);
            let t = (rx * vx + ry * vy) / speed2;
            if t < 0.0 || t > sees || t >= soonest {
                continue;
            }
            let (mx, my) = (rx - vx * t, ry - vy * t);
            let (ux, uy, miss) = unit(mx, my);
            let (lx, ly) = ship.inward(-vy, vx);
            let (nx, ny, _) = unit(lx, ly);
            let wide = ship.reach * (0.62 + 0.38 * nx.abs().max(ny.abs()) - 0.2 * nx.abs());
            if miss > wide {
                continue;
            }
            let (ix, iy) = ship.inward(ux, uy);
            let most = if ix.abs() > iy.abs() {
                ship.pushes(if ix > 0.0 { 0 } else { 2 }, BURST)
            } else {
                ship.pushes(if iy > 0.0 { 3 } else { 1 }, BURST)
            };
            if wide - miss < 0.5 * most * t * t + 0.4 {
                soonest = t;
                to = Some((ux, uy));
            }
        }
        to
    }

    fn bump(&mut self) {
        for s in 0..2 {
            for k in 0..self.rocks.len() {
                let rock = self.rocks[k];
                let ship = &self.ships[s];
                let (ux, uy, d) = unit(ship.x - rock.x, ship.y - rock.y);
                if d > rock.r + ship.reach {
                    continue;
                }
                let mut deep = 0.0;
                let mut at = 0;
                for c in 0..ship.hp.len() {
                    if ship.faces[c] == 0.0 {
                        continue;
                    }
                    let (x, y) = crate::design::spot(c);
                    let (wx, wy) = self.world(s, x as f32 + 0.5, y as f32 + 0.5);
                    let into = rock.r + 0.5 - unit(wx - rock.x, wy - rock.y).2;
                    if into > deep {
                        deep = into;
                        at = c;
                    }
                }
                if deep <= 0.0 {
                    continue;
                }
                let ship = &mut self.ships[s];
                let speed = -(ship.vx * ux + ship.vy * uy);
                ship.x += ux * deep;
                ship.y += uy * deep;
                if speed > 0.0 {
                    ship.vx += ux * speed * 1.3;
                    ship.vy += uy * speed * 1.3;
                }
                if speed > 3.0 {
                    self.blast(s, at, (speed * 3.0).min(40.0), 1.2, Shot::Rock, None);
                }
            }
        }
        let [a, b] = &self.ships;
        let (ux, uy, d) = unit(b.x - a.x, b.y - a.y);
        if d > a.reach + b.reach + 1.0 {
            return;
        }
        let mut touch = None;
        for c in 0..a.hp.len() {
            if a.faces[c] == 0.0 {
                continue;
            }
            let (x, y) = crate::design::spot(c);
            let (wx, wy) = self.world(0, x as f32 + 0.5, y as f32 + 0.5);
            let (lx, ly) = self.local(1, wx, wy);
            if let Some(n) = cell(lx.floor() as i8, ly.floor() as i8).filter(|&n| b.layout.room[n] != crate::design::NONE && lx >= 0.0 && ly >= 0.0) {
                touch = Some((c, n));
                break;
            }
        }
        let Some((ca, cb)) = touch else { return };
        let (ma, mb) = (a.mass, b.mass);
        let speed = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
        let shared = ma * mb / (ma + mb);
        for (s, sign, m) in [(0, -1.0, ma), (1, 1.0, mb)] {
            let ship = &mut self.ships[s];
            ship.x += ux * 0.25 * sign;
            ship.y += uy * 0.25 * sign;
            if speed > 0.0 {
                ship.vx += ux * speed * 1.25 * sign * shared / m;
                ship.vy += uy * speed * 1.25 * sign * shared / m;
            }
        }
        if speed > 2.0 {
            let force = (shared * speed * speed * 0.02).min(120.0);
            self.blast(0, ca, force, 1.8, Shot::Ship, None);
            self.blast(1, cb, force, 1.8, Shot::Ship, None);
        }
    }

    fn pick(&mut self, s: usize) -> Option<u8> {
        let foe = &self.ships[1 - s];
        let stands = |i: usize| {
            let u = &foe.units[i];
            !u.gone && u.hp > u.kind.spec().hp * WORKS_AT
        };
        if let Some(i) = self.ships[s].target.and_then(|id| foe.unit(id)).filter(|&i| !foe.units[i].gone) {
            return Some(i as u8);
        }
        let shoots = |i: usize| foe.units[i].state == State::Works || !foe.units[i].kind.is_weapon();
        if let Some(f) = self.ships[s].focus.filter(|&f| stands(f as usize) && shoots(f as usize)) {
            return Some(f);
        }
        let likes = |k: Kind| match self.ships[s].orders.aim {
            Aim::Guns => k.is_weapon(),
            Aim::Power => k.is_source(),
            Aim::Engines => matches!(k, Kind::Engine | Kind::Helm),
            Aim::Crew => matches!(k, Kind::Cabin | Kind::Air | Kind::Helm),
        };
        let mut best = None;
        let mut top = f32::MIN;
        for i in 0..foe.units.len() {
            if !stands(i) {
                continue;
            }
            let u = &foe.units[i];
            let (mx, my) = u.middle();
            let (wx, wy) = self.world(1 - s, mx, my);
            let near = unit(wx - self.ships[s].x, wy - self.ships[s].y).2;
            let score = if likes(u.kind) {
                100.0
            } else if u.kind.is_weapon() {
                50.0
            } else {
                0.0
            } + if shoots(i) { 0.0 } else { -70.0 }
                + u.kind.spec().price as f32 * 0.05
                - near
                + self.rng.f() * 4.0;
            if score > top {
                top = score;
                best = Some(i as u8);
            }
        }
        self.ships[s].focus = best;
        best
    }

    pub(super) fn shoot(&mut self, s: usize) {
        let target = self.pick(s);
        let mut fired: Vec<(usize, Kind)> = vec![];
        let turning = self.ships[s].flip > 0.0;
        for i in 0..self.ships[s].units.len() {
            let ship = &self.ships[s];
            let u = &ship.units[i];
            let spec = u.kind.spec();
            if u.state != State::Works || !(u.kind.is_weapon() || matches!(u.kind, Kind::Scatter | Kind::Dust)) {
                continue;
            }
            let hand = u.crewed.map_or(0.7, |c| 1.0 + 0.12 * ship.crew[c as usize].skills.guns as f32);
            let rate = hand * u.share;
            let u = &mut self.ships[s].units[i];
            u.target = target;
            if u.kind == Kind::Burner {
                u.load = rate;
                u.busy = 0.0;
                if !turning {
                    fired.push((i, u.kind));
                }
                continue;
            }
            u.load = (u.load + rate * DT / spec.reload).min(1.0);
            u.busy = if u.load < 1.0 { u.share } else { 0.0 };
            if u.load >= 1.0 && !turning {
                fired.push((i, u.kind));
            }
        }
        for (i, kind) in fired {
            let done = match kind {
                Kind::Scatter => self.scatter(s, i),
                Kind::Dust => self.throw(s, i),
                Kind::Burner => {
                    if let Some(t) = target {
                        self.burn(s, i, t);
                    }
                    false
                }
                _ => target.is_some_and(|t| self.fire(s, i, kind, t)),
            };
            if done {
                let ship = &mut self.ships[s];
                ship.units[i].load = 0.0;
                let (feed, n) = (ship.units[i].feed, kind.spec().burns);
                if n > 0
                    && let Some(m) = ship
                        .units
                        .iter_mut()
                        .find(|m| m.kind == Kind::Magazine && !m.gone && m.hp > 0.0 && m.feed == feed && m.charges >= n)
                {
                    m.charges -= n;
                }
            }
        }
    }

    fn throw(&mut self, s: usize, i: usize) -> bool {
        let foe = &self.ships[1 - s];
        let worth = foe.units.iter().any(|u| matches!(u.kind, Kind::Burner | Kind::LongGun) && u.state == State::Works);
        let me = (self.ships[s].x, self.ships[s].y);
        if !worth || self.haze(me, (foe.x, foe.y)) > 1.0 {
            return false;
        }
        let (ux, uy, _) = unit(foe.x - me.0, foe.y - me.1);
        let (x, y) = self.muzzle(s, i);
        let ship = &self.ships[s];
        self.clouds.push(Cloud {
            x,
            y,
            vx: ux * 13.0 + ship.vx,
            vy: uy * 13.0 + ship.vy,
            r: 1.0,
            age: 0.0,
        });
        true
    }

    fn muzzle(&self, s: usize, i: usize) -> (f32, f32) {
        let u = &self.ships[s].units[i];
        let (mx, my) = u.middle();
        let (dx, dy) = TURNS[u.turn as usize % 4];
        self.world(s, mx + dx as f32 * u.w as f32 / 2.0, my + dy as f32 * u.h as f32 / 2.0)
    }

    fn spot_on(&self, foe: usize, t: u8) -> (f32, f32) {
        let (x, y) = self.ships[foe].units[t as usize].middle();
        self.world(foe, x, y)
    }

    fn wobble(&mut self, s: usize, i: usize, base: f32, haze: f32) -> f32 {
        let u = &self.ships[s].units[i];
        let hand = u.crewed.map_or(1.5, |c| 1.15 - 0.2 * self.ships[s].crew[c as usize].skills.guns as f32);
        self.rng.swing() * base * hand * (1.0 + 2.0 * haze)
    }

    fn bears(&self, s: usize, i: usize, ux: f32, uy: f32) -> bool {
        let ship = &self.ships[s];
        let u = &ship.units[i];
        let (ax, ay) = ship.aims(u);
        ax * ux + ay * uy >= u.kind.spec().arc
    }

    pub fn bearing(&self, s: usize) -> bool {
        let foe = &self.ships[1 - s];
        (0..self.ships[s].units.len()).any(|i| {
            let u = &self.ships[s].units[i];
            let from = self.muzzle(s, i);
            let (ux, uy, _) = unit(foe.x - from.0, foe.y - from.1);
            u.kind.is_weapon() && self.bears(s, i, ux, uy)
        })
    }

    fn fire(&mut self, s: usize, i: usize, kind: Kind, t: u8) -> bool {
        let from = self.muzzle(s, i);
        let at = self.spot_on(1 - s, t);
        let gun = self.ships[s].units[i].id;
        let (fvx, fvy) = (self.ships[1 - s].vx, self.ships[1 - s].vy);
        if kind == Kind::Rack {
            let (ax, ay) = self.ships[s].aims(&self.ships[s].units[i]);
            self.bang(10.0 + kind as u8 as f32, s, from, (gun as f32, 0.0), 1.0);
            for k in 0..2 {
                let (side, speed) = (self.rng.swing() * 4.0, 11.0 + 5.0 * k as f32);
                self.shots.push(Flying {
                    kind: Shot::Missile,
                    side: s as u8,
                    x: from.0,
                    y: from.1,
                    vx: ax * speed - ay * side + self.ships[s].vx,
                    vy: ay * speed + ax * side + self.ships[s].vy,
                    age: 0.0,
                    hp: 1.0,
                    gun,
                    aim: Some(t),
                });
            }
            return true;
        }
        let (shot, speed, base) = if kind == Kind::LongGun {
            (Shot::Bolt, BOLT_SPEED, 0.02)
        } else {
            (Shot::Shell, SHELL_SPEED, 0.045)
        };
        let far = unit(at.0 - from.0, at.1 - from.1).2;
        let time = far / speed;
        let lead = (at.0 + fvx * time, at.1 + fvy * time);
        let (ux, uy, _) = unit(lead.0 - from.0, lead.1 - from.1);
        if !self.bears(s, i, ux, uy) || self.rock_in(from, lead).is_some() {
            return false;
        }
        let haze = self.haze(from, lead);
        let off = self.wobble(s, i, base, haze);
        let (ux, uy, _) = unit(ux - uy * off, uy + ux * off);
        self.bang(10.0 + kind as u8 as f32, s, from, (gun as f32, 0.0), 1.0);
        self.shots.push(Flying {
            kind: shot,
            side: s as u8,
            x: from.0,
            y: from.1,
            vx: ux * speed,
            vy: uy * speed,
            age: 0.0,
            hp: 1.0,
            gun,
            aim: None,
        });
        true
    }

    fn burn(&mut self, s: usize, i: usize, t: u8) {
        let from = self.muzzle(s, i);
        let at = self.spot_on(1 - s, t);
        let (ux, uy, far) = unit(at.0 - from.0, at.1 - from.1);
        if !self.bears(s, i, ux, uy) {
            return;
        }
        let share = self.ships[s].units[i].share;
        self.ships[s].units[i].busy = share;
        let foe = 1 - s;
        let gun = self.ships[s].units[i].id;
        let spread = 17.0 / far.max(17.0);
        let reach = spread * spread;
        let power = reach * self.ships[s].units[i].load / (1.0 + 2.5 * self.haze(from, at));
        let beam = |f: &mut Fight, to: (f32, f32)| {
            f.beams.push(Beam {
                side: s as u8,
                x0: from.0,
                y0: from.1,
                x1: to.0,
                y1: to.1,
                power,
            });
        };
        if let Some(rock) = self.rock_in(from, at) {
            beam(self, rock);
            return;
        }
        let (lx, ly) = self.local(foe, from.0, from.1);
        let (ex, ey) = self.local(foe, at.0, at.1);
        let (dx, dy, _) = unit(ex - lx, ey - ly);
        let mut hit = None;
        let layout = &self.ships[foe].layout;
        march(lx, ly, dx, dy, |cx, cy, px, py| {
            if layout.solid(cx, cy) {
                hit = Some((cell(cx, cy).unwrap(), px, py));
                return false;
            }
            true
        });
        let Some((c, px, py)) = hit else { return };
        let ship = &mut self.ships[foe];
        ship.heat[c] = (ship.heat[c] + BURN * power * DT / ship.holds[c]).min(600.0);
        if !ship.warmed.iter().any(|w| w.0 == c as u8) {
            ship.warmed.push((c as u8, gun));
        }
        let to = self.world(foe, px, py);
        beam(self, to);
        if self.t.is_multiple_of(40) {
            self.tracks.push(Track {
                t: self.t,
                side: foe as u8,
                kind: Shot::Beam,
                x0: px - dx * 3.0,
                y0: py - dy * 3.0,
                x1: px,
                y1: py,
            });
        }
    }

    fn scatter(&mut self, s: usize, i: usize) -> bool {
        let (x, y) = self.muzzle(s, i);
        let mut near = None;
        let mut best = SCATTER_RANGE;
        for (k, f) in self.shots.iter().enumerate() {
            if f.side as usize == s || !matches!(f.kind, Shot::Missile | Shot::Shell) {
                continue;
            }
            let (ux, uy, d) = unit(f.x - x, f.y - y);
            if d < best && self.bears(s, i, ux, uy) {
                best = d;
                near = Some(k);
            }
        }
        let gun = self.ships[s].units[i].id;
        if let Some(k) = near {
            let hand = self.ships[s].units[i]
                .crewed
                .map_or(1.0, |c| 1.1 + 0.12 * self.ships[s].crew[c as usize].skills.guns as f32);
            let chance = hand * if self.shots[k].kind == Shot::Missile { 0.62 } else { 0.32 };
            let (fx, fy) = (self.shots[k].x, self.shots[k].y);
            if self.rng.f() < chance {
                self.shots[k].hp = 0.0;
                self.bang(3.0, s, (fx, fy), (fx, fy), 0.5);
            }
            self.beams.push(Beam {
                side: s as u8 + 2,
                x0: x,
                y0: y,
                x1: fx,
                y1: fy,
                power: 1.0,
            });
            return true;
        }
        let foe = &self.ships[1 - s];
        let (ux, uy, d) = unit(foe.x - x, foe.y - y);
        if d < SCATTER_RANGE + foe.reach && self.bears(s, i, ux, uy) {
            let off = self.rng.swing() * 0.24;
            self.shots.push(Flying {
                kind: Shot::Pellet,
                side: s as u8,
                x,
                y,
                vx: (ux - uy * off) * 90.0,
                vy: (uy + ux * off) * 90.0,
                age: 0.0,
                hp: 1.0,
                gun,
                aim: None,
            });
            return true;
        }
        false
    }

    pub(super) fn shots(&mut self) {
        let mut shots = std::mem::take(&mut self.shots);
        shots.retain_mut(|f| {
            if f.hp <= 0.0 {
                return false;
            }
            f.age += DT;
            let foe = 1 - f.side as usize;
            if f.kind == Shot::Missile {
                self.home(f, foe);
            }
            let from = (f.x, f.y);
            f.x += f.vx * DT;
            f.y += f.vy * DT;
            let to = (f.x, f.y);
            let stone = self.rock_in(from, to);
            let end = stone.unwrap_or(to);
            let ship = &self.ships[foe];
            let (ux, uy, len) = unit(end.0 - from.0, end.1 - from.1);
            let along = ((ship.x - from.0) * ux + (ship.y - from.1) * uy).clamp(0.0, len);
            let miss = unit(from.0 + ux * along - ship.x, from.1 + uy * along - ship.y).2;
            if miss < ship.reach + 1.0 {
                let a = self.local(foe, from.0, from.1);
                let b = self.local(foe, end.0, end.1);
                if self.arrive(f, foe, a, b) {
                    return false;
                }
            }
            if let Some(at) = stone {
                self.bang(if f.kind == Shot::Pellet { 2.0 } else { 4.0 }, foe, at, at, 0.8);
                return false;
            }
            f.age < if f.kind == Shot::Missile { 11.0 } else { 3.0 }
        });
        shots.append(&mut self.shots);
        self.shots = shots;
    }

    fn home(&mut self, f: &mut Flying, foe: usize) {
        let t = f.aim.unwrap_or(0) as usize;
        let ship = &self.ships[foe];
        let u = &ship.units[t.min(ship.units.len() - 1)];
        let (mx, my) = u.middle();
        let (lx, ly) = self.local(foe, f.x, f.y);
        let above = ly < ship.top - 1.0;
        let over = (lx - mx).abs() < if above { 3.0 } else { 0.5 };
        let (gx, gy) = if over { (mx, my) } else { (mx, ship.top - 5.0) };
        let (wx, wy) = self.world(foe, gx, gy);
        let (mut ux, mut uy, _) = unit(wx + ship.vx * 0.3 - f.x, wy + ship.vy * 0.3 - f.y);
        for k in &self.rocks {
            let (rx, ry, d) = unit(f.x - k.x, f.y - k.y);
            let room = d - k.r;
            if room < 3.0 {
                ux += rx * (3.0 - room) * 0.5;
                uy += ry * (3.0 - room) * 0.5;
            }
        }
        let (ux, uy, _) = unit(ux, uy);
        let speed = (9.0 + f.age * 11.0).min(MISSILE_SPEED);
        let (dx, dy) = cap(ux * speed - f.vx, uy * speed - f.vy, 80.0 * DT * (0.3 + f.age).min(1.0));
        f.vx += dx;
        f.vy += dy;
    }
}
