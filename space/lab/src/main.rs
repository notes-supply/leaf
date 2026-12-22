use rules::design::{Design, H, W, cell};
use rules::fight::{End, Fight, Ship};
use rules::parts::PARTS;
use rules::stock;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Instant;

mod evolve;

pub fn spread<T: Send, F: Fn(usize) -> T + Sync>(n: usize, f: F) -> Vec<T> {
    let next = AtomicUsize::new(0);
    let hands: usize = std::env::var("LAB_HANDS").ok().and_then(|v| v.parse().ok()).unwrap_or(8);
    let mut done: Vec<(usize, T)> = std::thread::scope(|s| {
        let hands: Vec<_> = (0..hands)
            .map(|_| {
                s.spawn(|| {
                    let mut mine = vec![];
                    loop {
                        let i = next.fetch_add(1, Ordering::Relaxed);
                        if i >= n {
                            return mine;
                        }
                        mine.push((i, f(i)));
                    }
                })
            })
            .collect();
        hands.into_iter().flat_map(|h| h.join().unwrap()).collect()
    });
    done.sort_by_key(|d| d.0);
    done.into_iter().map(|d| d.1).collect()
}

pub fn score(a: &Ship, b: &Ship, seed: u32) -> f32 {
    let swap = seed % 2 == 1;
    let (l, r) = if swap { (b, a) } else { (a, b) };
    match Fight::between(l.clone(), r.clone(), seed).run() {
        End::Nobody => 0.5,
        End::Left => f32::from(!swap),
        End::Right => f32::from(swap),
    }
}

pub fn draw(d: &Design) -> String {
    let l = d.layout();
    let mut out = String::new();
    for y in 0..H as i8 {
        let row: String = (0..W as i8)
            .map(|x| {
                let c = cell(x, y).unwrap();
                match (l.room[c], l.part[c]) {
                    (255, _) => '.',
                    (254, _) => '#',
                    (_, 255) => ' ',
                    (_, p) => "RbEHclbmsdMrwca".chars().nth(d.parts[p as usize].kind as usize).map(|c| if d.parts[p as usize].kind as usize == 6 { 'B' } else { c }).unwrap(),
                }
            })
            .collect();
        if row.chars().any(|c| c != '.') {
            out += &format!("   {row}\n");
        }
    }
    out
}

fn table(pool: &[Design], n: u32) {
    let k = pool.len();
    let ships: Vec<Ship> = pool.iter().map(Ship::new).collect();
    let cells = spread(k * k, |i| {
        let (a, b) = (i / k, i % k);
        (0..n).map(|s| score(&ships[a], &ships[b], s + 1)).sum::<f32>() / n as f32
    });
    print!("{:>10}", "");
    for d in pool {
        print!("{:>8}", d.name);
    }
    println!("{:>8}{:>7}", "all", "price");
    for a in 0..k {
        print!("{:>10}", pool[a].name);
        let mut sum = 0.0;
        for b in 0..k {
            let v = cells[a * k + b];
            if a != b {
                sum += v;
            }
            print!("{:>8.0}", v * 100.0);
        }
        println!("{:>8.0}{:>7}", sum / (k - 1) as f32 * 100.0, pool[a].price());
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let arg = |i: usize| args.get(i).map(String::as_str).unwrap_or("");
    let pool = stock::all();
    match arg(0) {
        "stock" => {
            for d in &pool {
                let r = d.inspect();
                println!("{} price {} mass {:.0} push {:.1} makes {} draws {} flies {}", d.name, r.price, r.mass, r.push, r.makes, r.draws, r.flies);
                for p in &r.problems {
                    println!("   {p:?}");
                }
                println!("{}", draw(d));
            }
        }
        "table" => table(&pool, 40),
        "speed" => {
            let t = Instant::now();
            let ships: Vec<Ship> = pool.iter().map(Ship::new).collect();
            println!("{:.3} ms to set up a ship", t.elapsed().as_secs_f64() * 1e3 / pool.len() as f64);
            let t = Instant::now();
            let (mut ticks, n) = (0u64, 2000);
            for i in 0..n {
                let mut f = Fight::between(ships[i % pool.len()].clone(), ships[(i / pool.len()) % pool.len()].clone(), i as u32);
                f.run();
                ticks += f.t as u64;
            }
            let s = t.elapsed().as_secs_f64();
            println!("{:.2} ms a fight, {:.2} us a tick, {:.0} s mean", s * 1e3 / n as f64, s * 1e6 / ticks as f64, ticks as f64 / n as f64 / 20.0);
        }
        "duel" => {
            let find = |n: &str| pool.iter().find(|d| d.name.eq_ignore_ascii_case(n)).expect("no such ship");
            let (a, b) = (find(arg(1)), find(arg(2)));
            let mut f = Fight::new(a, b, arg(3).parse().unwrap_or(1));
            if arg(4) == "trace" {
                while f.end.is_none() {
                    f.step();
                    if f.t % 40 == 0 {
                        let show = |s: &Ship| {
                            let hot = s.heat.iter().copied().fold(0.0, f32::max);
                            let mean = s.units.iter().map(|u| u.temp).sum::<f32>() / s.units.len() as f32;
                            let guns: Vec<String> = s.units.iter().filter(|u| u.kind.is_weapon()).map(|u| format!("{:?}{:.0}", u.state, u.temp)).collect();
                            format!("at {:>5.1},{:>5.1} turn {:>4.1} way {:>2} hot {hot:>4.0} mean {mean:>3.0} fires {} up {} {}", s.x, s.y, s.sin, s.way, s.fire.iter().filter(|x| **x).count(), s.alive(), guns.join(" "))
                        };
                        println!("{:>3} s gap {:>4.1} | {} | {}", f.t / 20, f.apart(), show(&f.ships[0]), show(&f.ships[1]));
                    }
                }
                println!("{:?}", f.end);
                return;
            }
            f.run();
            for e in &f.events {
                let kind = |id: Option<u16>| {
                    let d = if e.side == 0 { a } else { b };
                    id.and_then(|id| d.part(id)).map(|p| PARTS[p.kind as usize].name).unwrap_or("")
                };
                println!(
                    "{:>5.1}s {:<7} {:<10} {:<13} {:<11} {:?} {:?} because {:?}",
                    e.t as f32 / 20.0,
                    [&a.name, &b.name][e.side as usize],
                    format!("{:?}", e.what),
                    kind(e.part),
                    kind(e.other),
                    e.state,
                    e.by,
                    e.because
                );
            }
            println!("{:?} after {:.0}s, {:.0} apart", f.end, f.t as f32 / 20.0, f.apart());
        }
        "study" => evolve::study(arg(1)),
        "ladder" => evolve::ladder(&args[1..]),
        "prints" => println!("{}", serde_json::to_string(&rules::prints(72)).unwrap()),
        "evolve" => evolve::main(arg(1).parse().unwrap_or(40), arg(2), arg(3).parse().unwrap_or(0)),
        _ => println!("stock | table | speed | duel A B [seed] | evolve [rounds] [out.json]"),
    }
}
