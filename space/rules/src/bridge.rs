use crate::design::{CAP, CELLS, Design, Edit, H, NONE, PLATE, W};
use crate::fight::{Command, End, Fight, Shot, Task};
use crate::parts::{Kind, PARTS, PEOPLE};
use crate::stock;
use serde::Deserialize;
use serde_json::{Value, json};
use std::cell::RefCell;

thread_local! {
    static FIGHT: RefCell<Option<Fight>> = const { RefCell::new(None) };
    static TEXT: RefCell<Vec<u8>> = const { RefCell::new(vec![]) };
    static VIEW: RefCell<Vec<f32>> = const { RefCell::new(vec![]) };
}

#[derive(Deserialize)]
#[serde(tag = "ask", rename_all = "snake_case")]
enum Ask {
    Begin,
    Edit {
        design: Design,
        edits: Vec<Edit>,
    },
    Spots {
        design: Design,
        kind: Kind,
        ignore: Option<u16>,
    },
    Fight {
        a: Design,
        b: Design,
        seed: u32,
    },
    Command {
        command: Command,
    },
    News {
        from: usize,
    },
    Story {
        side: usize,
    },
    Prints {
        n: u32,
    },
    Odds {
        a: Design,
        b: Design,
        n: u32,
    },
}

fn answer(ask: Ask) -> Value {
    match ask {
        Ask::Begin => json!({
            "w": W, "h": H, "cap": CAP,
            "parts": PARTS.iter().map(|p| {
                let mut v = serde_json::to_value(p).unwrap();
                v["cooling"] = json!(p.kind.wants_cooling());
                v["weapon"] = json!(p.kind.is_weapon());
                v
            }).collect::<Vec<_>>(),
            "people": PEOPLE.iter().map(|p| {
                let mut v = serde_json::to_value(p).unwrap();
                v["price"] = json!(p.price());
                v
            }).collect::<Vec<_>>(),
            "stock": stock::all().iter().map(|d| json!({ "design": d, "report": d.inspect() })).collect::<Vec<_>>(),
            "empty": Design::empty(),
        }),
        Ask::Edit { mut design, edits } => {
            let mut last = None;
            for e in &edits {
                match design.apply(e) {
                    Ok(id) => last = id.or(last),
                    Err(no) => return json!({ "no": no }),
                }
            }
            json!({ "design": design, "report": design.inspect(), "id": last })
        }
        Ask::Spots { design, kind, ignore } => {
            let (inside, new) = design.spots(kind, ignore);
            json!({ "inside": inside, "new": new })
        }
        Ask::Fight { a, b, seed } => {
            FIGHT.with_borrow_mut(|f| *f = Some(Fight::new(&a, &b, seed)));
            json!({})
        }
        Ask::Command { command } => {
            FIGHT.with_borrow_mut(|f| {
                if let Some(f) = f {
                    f.command(&command);
                }
            });
            json!({})
        }
        Ask::News { from } => FIGHT.with_borrow(|f| match f {
            Some(f) => json!(f.events[from.min(f.events.len())..]),
            None => json!([]),
        }),
        Ask::Story { side } => FIGHT.with_borrow(|f| f.as_ref().map_or(json!(null), |f| json!(f.story(side)))),
        Ask::Prints { n } => json!(crate::prints(n)),
        Ask::Odds { a, b, n } => {
            let mut won = 0.0;
            for seed in 0..n {
                won += match Fight::new(&a, &b, seed + 100).run() {
                    End::Left => 1.0,
                    End::Nobody => 0.5,
                    End::Right => 0.0,
                };
            }
            json!(won / n.max(1) as f32)
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn room(n: usize) -> *mut u8 {
    TEXT.with_borrow_mut(|t| {
        t.clear();
        t.resize(n, 0);
        t.as_mut_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn ask() -> usize {
    let asked = TEXT.with_borrow(|t| serde_json::from_slice::<Ask>(t));
    let said = match asked {
        Ok(a) => answer(a),
        Err(e) => json!({ "broken": e.to_string() }),
    };
    TEXT.with_borrow_mut(|t| {
        *t = serde_json::to_vec(&said).unwrap();
        t.len()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn text() -> *const u8 {
    TEXT.with_borrow(|t| t.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn step(n: u32) -> u32 {
    FIGHT.with_borrow_mut(|f| {
        let Some(f) = f else { return 0 };
        for _ in 0..n {
            f.step();
        }
        f.t
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn view() -> *const f32 {
    VIEW.with_borrow_mut(|v| {
        v.clear();
        FIGHT.with_borrow_mut(|f| {
            if let Some(f) = f {
                show(f, v);
                f.bangs.clear();
            }
        });
        v.as_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn view_len() -> usize {
    VIEW.with_borrow(|v| v.len())
}

fn flag(b: bool) -> f32 {
    f32::from(u8::from(b))
}

fn show(f: &Fight, v: &mut Vec<f32>) {
    let end = match f.end {
        None => 0.0,
        Some(End::Left) => 1.0,
        Some(End::Right) => 2.0,
        Some(End::Nobody) => 3.0,
    };
    v.extend([
        f.t as f32,
        f.rocks.len() as f32,
        f.clouds.len() as f32,
        end,
        f.shots.len() as f32,
        f.beams.len() as f32,
        f.bangs.len() as f32,
        f.apart(),
    ]);
    for s in &f.ships {
        v.extend([
            s.x,
            s.y,
            s.cos,
            s.sin,
            s.way,
            s.flip,
            s.used[0],
            s.used[1],
            s.used[2],
            s.used[3],
            s.cx,
            s.cy,
            s.vx,
            s.vy,
            s.reach,
            s.silent,
            s.worth(),
            s.course.map_or(f32::NAN, |c| c.0),
            s.course.map_or(f32::NAN, |c| c.1),
            s.agility(),
            s.units.len() as f32,
            s.wires.len() as f32,
            s.crew.len() as f32,
            s.focus.map_or(-1.0, |p| p as f32),
        ]);
        let live: Vec<u8> = s
            .units
            .iter()
            .filter(|u| u.kind.is_source() && !u.gone && (u.busy > 0.0 || u.stored > 1.0) && u.state != crate::fight::State::Broken && !u.hot)
            .map(|u| u.net)
            .collect();
        let mut lit = vec![!live.is_empty(); s.air.len()];
        let mut dark = vec![false; s.air.len()];
        for u in &s.units {
            if u.kind.is_electric() && !u.gone {
                let room = s.layout.room[u.cells[0] as usize];
                if room < PLATE {
                    let on = live.contains(&u.net) && u.share > 0.15;
                    lit[room as usize] |= on;
                    dark[room as usize] |= !on;
                }
            }
        }
        for c in 0..CELLS {
            let room = s.layout.room[c];
            let air = if room < PLATE { s.air[room as usize] } else { 0.0 };
            let light = room < PLATE && lit[room as usize] && !dark[room as usize];
            v.extend([
                s.heat[c],
                if room == NONE { 0.0 } else { (s.hp[c] / 80.0).clamp(0.02, 1.0) },
                air,
                flag(room == NONE) + 2.0 * flag(s.fire[c]) + 4.0 * flag(s.hole[c]) + 8.0 * flag(light),
            ]);
        }
        for u in &s.units {
            let spec = u.kind.spec();
            let level = if spec.stores > 0.0 {
                u.stored / spec.stores
            } else if spec.charges > 0 {
                u.charges as f32 / spec.charges as f32
            } else {
                0.0
            };
            v.extend([
                (u.hp / spec.hp).max(0.0),
                u.state as u8 as f32,
                u.temp,
                u.load,
                level,
                u.crewed.map_or(-1.0, |c| c as f32),
                u.share,
                u.busy,
            ]);
        }
        for w in &s.wires {
            v.push(w.cut.map_or(-1.0, |c| c as f32));
        }
        for m in &s.crew {
            let (task, at) = match m.task {
                Task::Idle => (0.0, -1.0),
                Task::Post(p) => (1.0, p as f32),
                Task::Fix(p) => (2.0, p as f32),
                Task::Splice(w) => (3.0, w as f32),
                Task::Douse(c) => (4.0, c as f32),
                Task::Patch(c) => (5.0, c as f32),
                Task::Rest(p) => (6.0, p as f32),
            };
            v.extend([m.x, m.y, m.hp, task, flag(m.at_work), m.facing, flag(m.climbing), at]);
        }
    }
    for s in &f.shots {
        let kind = match s.kind {
            Shot::Bolt => 0.0,
            Shot::Shell => 1.0,
            Shot::Missile => 2.0,
            _ => 3.0,
        };
        v.extend([kind, s.side as f32, s.x, s.y, s.vx, s.vy, s.age, s.gun as f32]);
    }
    for b in &f.beams {
        v.extend([b.side as f32, b.x0, b.y0, b.x1, b.y1, b.power]);
    }
    for b in &f.bangs {
        v.extend(b);
    }
    for r in &f.rocks {
        v.extend([r.x, r.y, r.r]);
    }
    for c in &f.clouds {
        v.extend([c.x, c.y, c.r, c.age]);
    }
}
