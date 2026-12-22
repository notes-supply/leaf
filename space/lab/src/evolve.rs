use crate::{draw, score, spread};
use rules::design::{Aim, CAP, Design, Edit, H, Orders, Range, W};
use rules::fight::{End, Fight, Rng, Ship};
use rules::parts::{Kind, PARTS, PEOPLE};
use rules::stock;
use std::collections::BTreeMap;

const LANES: usize = 35;
const IDEAS: [&str; 5] = ["bolts", "shells", "heat", "missiles", "mixed"];
const BROOD: usize = 10;
const FIRST: usize = 12;

fn chance(r: &mut Rng, p: f32) -> bool {
    r.f() < p
}

fn mutate(from: &Design, r: &mut Rng) -> Option<Design> {
    let mut d = from.clone();
    let steps = 1 + r.below(4);
    for _ in 0..steps {
        step(&mut d, r);
    }
    for _ in 0..12 {
        if d.price() <= CAP {
            break;
        }
        if !d.plates.is_empty() && chance(r, 0.4) {
            let i = r.below(d.plates.len());
            d.plates.swap_remove(i);
        } else if !d.parts.is_empty() {
            let id = d.parts[r.below(d.parts.len())].id;
            let _ = d.apply(&Edit::RemovePart { id });
        }
    }
    trim(&mut d);
    d.rewire();
    d.fill_posts();
    d.inspect().flies.then_some(d)
}

fn trim(d: &mut Design) {
    let l = d.layout();
    let bare: Vec<u16> = d
        .rooms
        .iter()
        .filter(|r| r.cells().all(|c| l.part[c] == 255))
        .map(|r| r.id)
        .collect();
    for id in bare {
        let mut without = d.clone();
        if without.apply(&Edit::RemoveRoom { id }).is_ok() && without.loose(&without.layout()).is_empty() {
            *d = without;
        }
    }
}

fn step(d: &mut Design, r: &mut Rng) {
    let some = |d: &Design, r: &mut Rng| (!d.parts.is_empty()).then(|| d.parts[r.below(d.parts.len())]);
    match r.below(11) {
        0 => {
            if let Some(p) = some(d, r) {
                let _ = d.apply(&Edit::RemovePart { id: p.id });
            }
        }
        1..=3 => {
            let kind = PARTS[r.below(PARTS.len())].kind;
            add(d, kind, r);
        }
        4 => {
            if let Some(p) = some(d, r) {
                let (at, _) = d.spots(p.kind, Some(p.id));
                if !at.is_empty() {
                    let (x, y, turn) = at[r.below(at.len())];
                    let _ = d.apply(&Edit::Move { id: p.id, x, y, turn });
                }
            }
        }
        5 => {
            if let Some(p) = some(d, r) {
                let kind = PARTS[r.below(PARTS.len())].kind;
                let _ = d.apply(&Edit::RemovePart { id: p.id });
                if d.apply(&Edit::Place { kind, x: p.x, y: p.y, turn: p.turn }).is_err() {
                    add(d, kind, r);
                }
            }
        }
        6 | 7 => {
            let (x, y) = (r.below(W) as i8, r.below(H) as i8);
            let (dx, dy) = if chance(r, 0.5) { (1, 0) } else { (0, 1) };
            let n = 1 + r.below(5) as i8;
            let l = d.layout();
            let touches = (0..n).any(|i| {
                [(1, 0), (-1, 0), (0, 1), (0, -1)].iter().any(|(a, b)| l.solid(x + dx * i + a, y + dy * i + b))
            });
            if touches {
                let cells = (0..n).map(|i| (x + dx * i, y + dy * i)).collect();
                let _ = d.apply(&Edit::Plate { cells });
            }
        }
        8 => {
            if !d.plates.is_empty() {
                for _ in 0..1 + r.below(4) {
                    if !d.plates.is_empty() {
                        let i = r.below(d.plates.len());
                        d.plates.swap_remove(i);
                    }
                }
            } else if !d.rooms.is_empty() {
                let q = d.rooms[r.below(d.rooms.len())];
                let (dx, dy) = [(1, 0), (-1, 0), (0, 1), (0, -1)][r.below(4)];
                let _ = d.apply(&Edit::Reshape { id: q.id, x: q.x, y: q.y, w: q.w + dx, h: q.h + dy });
            }
        }
        9 => {
            if chance(r, 0.35) && !d.crew.is_empty() {
                let who = d.crew[r.below(d.crew.len())].who;
                let _ = d.apply(&Edit::LetGo { who });
            } else {
                if d.crew.len() >= d.beds() {
                    add(d, Kind::Cabin, r);
                }
                let _ = d.apply(&Edit::Hire { who: r.below(PEOPLE.len()) as u8 });
            }
        }
        _ => {
            let range = [Range::Close, Range::Middle, Range::Far][r.below(3)];
            let aim = [Aim::Guns, Aim::Power, Aim::Engines, Aim::Crew][r.below(4)];
            let orders = if chance(r, 0.5) { Orders { range, ..d.orders } } else { Orders { aim, ..d.orders } };
            let _ = d.apply(&Edit::Orders { orders });
        }
    }
}

fn add(d: &mut Design, kind: Kind, r: &mut Rng) {
    let (inside, new) = d.spots(kind, None);
    let list = if inside.is_empty() || (!new.is_empty() && chance(r, 0.4)) { new } else { inside };
    if !list.is_empty() {
        let (x, y, turn) = list[r.below(list.len())];
        let _ = d.apply(&Edit::Place { kind, x, y, turn });
    }
}

pub fn main_gun(d: &Design) -> &'static str {
    let spend = |k: Kind| d.count(k) as i32 * k.spec().price;
    let guns = [(Kind::LongGun, "bolts"), (Kind::Cannon, "shells"), (Kind::Burner, "heat"), (Kind::Rack, "missiles")];
    let total: i32 = guns.iter().map(|g| spend(g.0)).sum();
    let (best, name) = guns.iter().map(|g| (spend(g.0), g.1)).max().unwrap();
    if best * 3 >= total * 2 { name } else { "mixed" }
}

pub fn idea(d: &Design) -> String {
    let main = main_gun(d);
    let how = match d.orders.range {
        Range::Close => "close",
        Range::Middle => "middle",
        Range::Far => "far",
    };
    format!("{main} {how}")
}

pub fn main(rounds: usize, out: &str, salt: u32) {
    let start = std::time::Instant::now();
    let base = stock::plans();
    let mut lanes: Vec<Design> = (0..LANES)
        .map(|i| {
            let from: Vec<&Design> = base.iter().filter(|d| IDEAS[i % 5] == "mixed" || main_gun(d) == IDEAS[i % 5]).collect();
            from[(i / 5) % from.len()].clone()
        })
        .collect();
    let mut kept: Vec<Design> = vec![];
    for round in 0..rounds {
        let rivals = &lanes;
        let ships: Vec<Ship> = lanes.iter().map(Ship::new).collect();
        let jobs = LANES * (BROOD + 1);
        let trial = |lane: usize, d: &Ship, from: usize, to: usize| {
            let mut sum = 0.0;
            for g in from..to {
                let i = (lane + 1 + (g * 7) % (LANES - 1)) % LANES;
                sum += score(d, &ships[i], (round * 7919 + i * 31 + g / (LANES - 1)) as u32 + 1);
            }
            sum
        };
        let start_of = spread(LANES, |lane| trial(lane, &ships[lane], 0, FIRST));
        let tried = spread(jobs, |j| {
            let (lane, k) = (j / (BROOD + 1), j % (BROOD + 1));
            let mut r = Rng::new((round * jobs + j) as u32 + 77 + salt * 100_003);
            let d = if k == 0 { Some(rivals[lane].clone()) } else { mutate(&rivals[lane], &mut r) };
            let d = d?;
            if k > 0 && IDEAS[lane % 5] != "mixed" && main_gun(&d) != IDEAS[lane % 5] {
                return None;
            }
            let mine = Ship::new(&d);
            let first = trial(lane, &mine, 0, FIRST);
            if k > 0 && first <= start_of[lane] {
                return None;
            }
            let sum = first + trial(lane, &mine, FIRST, 2 * (LANES - 1));
            Some((sum / (2 * (LANES - 1)) as f32, d))
        });
        let mut next = vec![];
        for lane in 0..LANES {
            let mine = &tried[lane * (BROOD + 1)..(lane + 1) * (BROOD + 1)];
            let best = mine.iter().flatten().max_by(|a, b| a.0.total_cmp(&b.0)).unwrap();
            let own = mine[0].as_ref().map_or(0.0, |m| m.0);
            next.push(if best.0 > own + 0.02 { best.1.clone() } else { lanes[lane].clone() });
        }
        lanes = next;
    }
    kept.extend(lanes.iter().cloned());
    let children = spread(LANES * 24, |i| {
        let mut r = Rng::new(i as u32 * 7 + 9001 + salt);
        mutate(&lanes[i % LANES], &mut r).map(|d| (i % LANES, d))
    });
    let mut each = [0; LANES];
    for (lane, d) in children.into_iter().flatten() {
        if each[lane] < 5 {
            each[lane] += 1;
            kept.push(d);
        }
    }
    let mut pool: Vec<Design> = vec![];
    for d in kept {
        if !pool.iter().any(|p| p.parts == d.parts && p.plates == d.plates && p.crew == d.crew && p.orders == d.orders) {
            pool.push(d);
        }
    }
    let n = pool.len();
    println!("bred in {:.0} s", start.elapsed().as_secs_f32());
    let ships: Vec<Ship> = pool.iter().map(Ship::new).collect();
    let results = spread(n * n, |i| if i / n == i % n { 0.5 } else { score(&ships[i / n], &ships[i % n], (i % 7919) as u32 + 1) });
    let all: Vec<f32> = (0..n)
        .map(|a| (0..n).filter(|&b| b != a).map(|b| results[a * n + b] + 1.0 - results[b * n + a]).sum::<f32>() / (2 * (n - 1)) as f32)
        .collect();
    let done: Vec<usize> = (0..n).filter(|&i| i < LANES).collect();
    let among = spread(done.len() * done.len(), |k| {
        let (a, b) = (done[k / done.len()], done[k % done.len()]);
        if a == b { 0.5 } else { (0..6).map(|s| score(&ships[a], &ships[b], s * 977 + k as u32)).sum::<f32>() / 6.0 }
    });
    let mut champs: Vec<(f32, usize)> = (0..done.len()).map(|a| ((0..done.len()).filter(|&b| b != a).map(|b| among[a * done.len() + b]).sum::<f32>() / (done.len() - 1) as f32, done[a])).collect();
    champs.sort_by(|a, b| b.0.total_cmp(&a.0));
    println!("finished designs against each other: {}", champs.iter().take(12).map(|c| format!("{:.0} {}", c.0 * 100.0, idea(&pool[c.1]))).collect::<Vec<_>>().join(", "));
    let mut order: Vec<usize> = (0..n).collect();
    order.sort_by(|&a, &b| all[b].total_cmp(&all[a]));
    let mut groups: BTreeMap<String, Vec<usize>> = BTreeMap::new();
    for &i in &order {
        groups.entry(idea(&pool[i])).or_default().push(i);
    }
    println!("{n} designs, best beats {:.0}%, tenth best {:.0}%, {:.0} s", all[order[0]] * 100.0, all[order[9.min(n - 1)]] * 100.0, start.elapsed().as_secs_f32());
    let mut names: Vec<(&String, &Vec<usize>)> = groups.iter().collect();
    names.sort_by(|a, b| all[b.1[0]].total_cmp(&all[a.1[0]]));
    print!("{:>16}{:>5}{:>6}{:>6} |", "idea", "n", "best", "mean");
    for (g, _) in &names {
        print!("{:>16}", g);
    }
    println!();
    for (g, mine) in &names {
        let mean = mine.iter().map(|&i| all[i]).sum::<f32>() / mine.len() as f32;
        print!("{g:>16}{:>5}{:>6.0}{:>6.0} |", mine.len(), all[mine[0]] * 100.0, mean * 100.0);
        for (_, theirs) in &names {
            let mut v = 0.0;
            for &a in *mine {
                for &b in *theirs {
                    v += results[a * n + b] + 1.0 - results[b * n + a];
                }
            }
            print!("{:>16.0}", v * 50.0 / (mine.len() * theirs.len()) as f32);
        }
        println!();
    }
    let (mut used, mut top) = ([0.0f32; 15], [0.0f32; 15]);
    for (k, &i) in order.iter().enumerate() {
        for p in &pool[i].parts {
            used[p.kind as usize] += 1.0 / n as f32;
            if k < n / 10 {
                top[p.kind as usize] += 10.0 / n as f32;
            }
        }
    }
    print!("each ship carries:");
    for p in &PARTS {
        print!(" {} {:.1}/{:.1},", p.name, used[p.kind as usize], top[p.kind as usize]);
    }
    println!();
    for (g, mine) in names.iter().take(8) {
        let i = mine[0];
        let mut foes: Vec<usize> = (0..n).filter(|&b| b != i).collect();
        let v = |b: usize| (results[i * n + b] + 1.0 - results[b * n + i]) * 50.0;
        foes.sort_by(|&a, &b| v(a).total_cmp(&v(b)));
        let lost = foes.iter().filter(|&&b| v(b) < 50.0).count();
        println!("best {g} loses to {lost} of {n}, among them {}", foes.iter().take(40).map(|&b| idea(&pool[b])).fold(Vec::<String>::new(), |mut l, k| { if !l.contains(&k) { l.push(k); } l }).join(", "));
    }
    let mean = |f: fn(&Design) -> f32| pool.iter().map(f).sum::<f32>() / n as f32;
    println!(" plates {:.1}, crew {:.1}", mean(|d| d.plates.len() as f32), mean(|d| d.crew.len() as f32));
    let ends = spread(1000, |i| {
        let mut r = Rng::new(i as u32 + 5);
        let (a, b) = (r.below(n), r.below(n));
        let mut f = Fight::between(ships[a].clone(), ships[b].clone(), i as u32);
        f.run();
        let lost = usize::from(f.end == Some(End::Left));
        let story = f.story(lost);
        let root = story.causes.first().map(|c| (format!("{:?}", c[0].what), c[0].by.map_or("itself".into(), |b| format!("{b:?}"))));
        let guns: Vec<String> = f.ships[lost].units.iter().filter(|u| u.kind.is_weapon()).map(|u| format!("{:?}", u.state)).collect();
        let down = f.ships[lost].crew.iter().filter(|m| m.hp <= 0.0).count() as f32 / f.ships[lost].crew.len().max(1) as f32;
        (f.t as f32 / 20.0, f.end == Some(End::Nobody), root, guns, down, f.ships[lost].worth())
    });
    let mut secs: Vec<f32> = ends.iter().map(|l| l.0).collect();
    secs.sort_by(f32::total_cmp);
    println!("fights last {:.0} s, one in ten under {:.0} s, one in ten over {:.0} s, {:.1}% draws", secs[500], secs[100], secs[900], ends.iter().filter(|l| l.1).count() as f32 / 10.0);
    let tally = |list: Vec<String>| {
        let mut m: BTreeMap<String, usize> = BTreeMap::new();
        let all = list.len().max(1);
        for k in list {
            *m.entry(k).or_default() += 1;
        }
        let mut v: Vec<_> = m.into_iter().collect();
        v.sort_by_key(|x| std::cmp::Reverse(x.1));
        v.iter().take(9).map(|(k, c)| format!("{k} {}%", c * 100 / all)).collect::<Vec<_>>().join(", ")
    };
    println!("first cause: {}", tally(ends.iter().filter_map(|e| e.2.as_ref().map(|r| format!("{} by {}", r.0, r.1))).collect()));
    println!("beaten guns are: {}", tally(ends.iter().flat_map(|e| e.3.clone()).collect()));
    println!("beaten ships have {:.0}% of their parts and {:.0}% of their crew left", ends.iter().map(|e| e.5).sum::<f32>() / 10.0, 100.0 - ends.iter().map(|e| e.4).sum::<f32>() / 10.0);
    for (g, mine) in names.iter().take(6) {
        let i = mine[0];
        println!("\n{g} {:.0}% price {} from {}  crew {:?} aim {:?}\n{}", all[i] * 100.0, pool[i].price(), pool[i].name, pool[i].crew.iter().map(|h| PEOPLE[h.who as usize].name).collect::<Vec<_>>(), pool[i].orders.aim, draw(&pool[i]));
    }
    if !out.is_empty() {
        let top: Vec<&Design> = names.iter().map(|(_, m)| &pool[m[0]]).collect();
        std::fs::write(out, serde_json::to_string(&top).unwrap()).unwrap();
    }
}

pub fn ladder(files: &[String]) {
    let mut pool: Vec<Design> = vec![];
    let mut named: Vec<(String, Design)> = stock::all().into_iter().map(|d| (d.name.clone(), d)).collect();
    for f in files {
        let list: Vec<Design> = serde_json::from_str(&std::fs::read_to_string(f).unwrap()).unwrap();
        let stem = f.rsplit('/').next().unwrap_or(f).trim_end_matches(".json");
        for (i, d) in list.into_iter().enumerate() {
            named.push((format!("{stem}[{i}]"), d.clone()));
            pool.push(d);
        }
    }
    let ships: Vec<Ship> = named.iter().map(|n| Ship::new(&n.1)).collect();
    let foes: Vec<Ship> = pool.iter().map(Ship::new).collect();
    let mut rows = spread(ships.len(), |i| {
        let mut won = 0.0;
        for (k, f) in foes.iter().enumerate() {
            for s in 0..6 {
                won += score(&ships[i], f, (k * 31 + s) as u32 + 3);
            }
        }
        (won / (6 * foes.len()) as f32, i)
    });
    rows.sort_by(|a, b| a.0.total_cmp(&b.0));
    for (v, i) in rows {
        let d = &named[i].1;
        println!("{:>4.0} {:<14} {:<16} price {} parts {} plates {} crew {}", v * 100.0, named[i].0, idea(d), d.price(), d.parts.len(), d.plates.len(), d.crew.len());
    }
}

pub fn study(file: &str) {
    let list: Vec<Design> = serde_json::from_str(&std::fs::read_to_string(file).unwrap()).unwrap();
    let me = Ship::new(&list[0]);
    for d in stock::all() {
        let foe = Ship::new(&d);
        let n = 60;
        let rows = spread(n, |i| {
            let mut f = Fight::between(me.clone(), foe.clone(), i as u32 + 1);
            let (mut apart, mut bearing, mut rocks) = (0.0, [0.0f32; 2], 0.0);
            while f.end.is_none() {
                f.step();
                apart += f.apart();
                for s in 0..2 {
                    bearing[s] += f32::from(f.bearing(s));
                }
                rocks += 1.0;
            }
            (f.end == Some(End::Left), rocks / 20.0, apart / rocks, bearing[0] / rocks, bearing[1] / rocks, f.ships[1].units.iter().map(|u| u.kind.spec().warms * 0.0).sum::<f32>())
        });
        let mean = |g: fn(&(bool, f32, f32, f32, f32, f32)) -> f32| rows.iter().map(g).sum::<f32>() / n as f32;
        println!("{:<9} won {:>3.0}%  {:>3.0} s  {:>4.1} apart  my guns bear {:>3.0}%  theirs {:>3.0}%", d.name, mean(|r| f32::from(r.0)) * 100.0, mean(|r| r.1), mean(|r| r.2), mean(|r| r.3) * 100.0, mean(|r| r.4) * 100.0);
    }
}
