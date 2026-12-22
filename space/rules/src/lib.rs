pub mod design;
pub mod fight;
pub mod parts;
pub mod stock;
pub mod bridge;

pub fn prints(n: u32) -> Vec<u32> {
    let all = stock::all();
    (0..n)
        .map(|i| {
            let (a, b) = (i as usize % all.len(), (i as usize / all.len()) % all.len());
            let mut f = fight::Fight::new(&all[a], &all[b], i + 1);
            f.run();
            f.print()
        })
        .collect()
}
