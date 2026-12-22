use crate::design::{Aim, Design, Edit, Orders, Range};
use crate::parts::Kind::{self, *};

struct Plan {
    name: &'static str,
    rooms: &'static [(i8, i8, i8, i8)],
    plates: &'static [(i8, i8, i8, i8)],
    parts: &'static [(Kind, i8, i8, u8)],
    crew: &'static [u8],
    range: Range,
    aim: Aim,
}

const PLANS: &[Plan] = &[
    Plan {
        name: "Nobody",
        rooms: &[(6, 1, 3, 4), (5, 5, 5, 2), (6, 7, 2, 2)],
        plates: &[],
        parts: &[
            (LongGun, 6, 1, 1),
            (LongGun, 7, 1, 1),
            (LongGun, 8, 1, 1),
            (Reactor, 5, 5, 0),
            (Battery, 7, 5, 0),
            (Battery, 8, 5, 0),
            (Battery, 7, 6, 0),
            (Radiator, 9, 5, 0),
            (Helm, 8, 6, 0),
            (Engine, 6, 7, 1),
        ],
        crew: &[],
        range: Range::Far,
        aim: Aim::Power,
    },
    Plan {
        name: "Brick",
        rooms: &[(2, 4, 2, 4), (4, 3, 4, 3), (4, 6, 4, 3), (8, 4, 2, 4)],
        plates: &[(10, 5, 2, 2), (4, 2, 5, 1), (4, 9, 5, 1), (8, 3, 2, 1), (8, 8, 2, 1)],
        parts: &[
            (Reactor, 5, 3, 0),
            (Cannon, 8, 4, 0),
            (Cannon, 8, 7, 0),
            (Magazine, 4, 7, 0),
            (Magazine, 4, 8, 0),
            (Radiator, 4, 3, 0),
            (Water, 7, 3, 0),
            (Water, 7, 4, 0),
            (Helm, 7, 6, 0),
            (Cabin, 6, 8, 0),
            (Engine, 2, 4, 0),
            (Engine, 2, 6, 0),
        ],
        crew: &[2, 1],
        range: Range::Close,
        aim: Aim::Guns,
    },
    Plan {
        name: "Thorn",
        rooms: &[(2, 4, 2, 4), (4, 4, 4, 4), (8, 4, 2, 4)],
        plates: &[],
        parts: &[
            (Reactor, 4, 6, 0),
            (Cannon, 8, 4, 0),
            (Cannon, 8, 5, 0),
            (Cannon, 8, 6, 0),
            (Scatter, 9, 7, 0),
            (Scatter, 6, 4, 1),
            (Magazine, 5, 5, 0),
            (Radiator, 4, 4, 0),
            (Helm, 7, 5, 0),
            (Cabin, 6, 7, 0),
            (Cabin, 7, 7, 0),
            (Engine, 2, 4, 0),
            (Engine, 2, 6, 0),
        ],
        crew: &[0, 2, 5],
        range: Range::Middle,
        aim: Aim::Guns,
    },
    Plan {
        name: "Hail",
        rooms: &[(2, 5, 2, 2), (4, 3, 6, 2), (4, 5, 6, 3)],
        plates: &[],
        parts: &[
            (Reactor, 4, 6, 0),
            (Rack, 4, 3, 1),
            (Rack, 5, 3, 1),
            (Rack, 6, 3, 1),
            (Magazine, 7, 4, 0),
            (Magazine, 8, 4, 0),
            (Radiator, 6, 6, 0),
            (Helm, 9, 6, 0),
            (Cabin, 7, 7, 0),
            (Cabin, 8, 7, 0),
            (Scatter, 9, 5, 0),
            (Scatter, 9, 3, 0),
            (Engine, 2, 5, 0),
        ],
        crew: &[2, 12, 5],
        range: Range::Far,
        aim: Aim::Guns,
    },
    Plan {
        name: "Lamp",
        rooms: &[(2, 4, 2, 4), (4, 4, 4, 2), (4, 6, 4, 2), (8, 4, 3, 4)],
        plates: &[],
        parts: &[
            (Reactor, 4, 4, 0),
            (Reactor, 6, 4, 0),
            (Burner, 9, 4, 0),
            (Burner, 9, 5, 0),
            (Burner, 9, 6, 0),
            (Radiator, 8, 4, 0),
            (Radiator, 8, 6, 0),
            (Water, 4, 6, 0),
            (Helm, 7, 6, 0),
            (Cabin, 6, 7, 0),
            (Engine, 2, 4, 0),
            (Engine, 2, 6, 0),
        ],
        crew: &[2, 1],
        range: Range::Close,
        aim: Aim::Guns,
    },
    Plan {
        name: "Needle",
        rooms: &[(2, 4, 2, 4), (4, 4, 4, 4), (8, 5, 4, 2)],
        plates: &[],
        parts: &[
            (Reactor, 4, 6, 0),
            (LongGun, 8, 5, 0),
            (LongGun, 8, 6, 0),
            (Radiator, 4, 4, 0),
            (Radiator, 5, 4, 0),
            (Battery, 6, 6, 0),
            (Battery, 6, 7, 0),
            (Helm, 7, 4, 0),
            (Cabin, 6, 5, 0),
            (Cabin, 7, 7, 0),
            (Engine, 2, 4, 0),
            (Engine, 2, 6, 0),
        ],
        crew: &[0, 6, 5],
        range: Range::Far,
        aim: Aim::Guns,
    },
];

const BRED: &[(&str, &str)] = &[
    ("Anvil", include_str!("../rivals/anvil.json")),
    ("Hydra", include_str!("../rivals/hydra.json")),
    ("Lance", include_str!("../rivals/lance.json")),
    ("Furnace", include_str!("../rivals/furnace.json")),
    ("Swarm", include_str!("../rivals/swarm.json")),
];

pub fn all() -> Vec<Design> {
    let mut ships: Vec<Design> = PLANS.iter().map(build).collect();
    for (name, text) in BRED {
        let mut d: Design = serde_json::from_str(text).expect("a bred rival does not read");
        d.name = (*name).into();
        ships.push(d);
    }
    ships
}

pub fn plans() -> Vec<Design> {
    PLANS.iter().map(build).collect()
}

fn build(p: &Plan) -> Design {
    let mut d = Design::empty();
    let mut go = |e: Edit| {
        if let Err(no) = d.apply(&e) {
            panic!("{}: {e:?} refused: {no:?}", p.name);
        }
    };
    go(Edit::Name { name: p.name.into() });
    for &(x, y, w, h) in p.rooms {
        go(Edit::Room { x, y, w, h });
    }
    for &(x, y, w, h) in p.plates {
        let cells = (0..h).flat_map(|r| (0..w).map(move |c| (x + c, y + r))).collect();
        go(Edit::Plate { cells });
    }
    for &(kind, x, y, turn) in p.parts {
        go(Edit::Place { kind, x, y, turn });
    }
    for &who in p.crew {
        go(Edit::Hire { who });
    }
    go(Edit::Orders {
        orders: Orders { range: p.range, aim: p.aim },
    });
    d
}
