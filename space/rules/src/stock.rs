use crate::design::{Aim, Design, Edit, Orders, Range};
use crate::parts::Kind::{self, *};

struct Plan {
    name: &'static str,
    rooms: &'static [(i8, i8, i8, i8)],
    plates: &'static [(i8, i8, i8, i8)],
    parts: &'static [(Kind, i8, i8)],
    crew: &'static [u8],
    range: Range,
    aim: Aim,
}

const PLANS: &[Plan] = &[
    Plan {
        name: "Needle",
        rooms: &[(3, 5, 6, 2), (3, 7, 6, 2), (4, 9, 4, 2)],
        plates: &[],
        parts: &[
            (Reactor, 3, 7),
            (LongGun, 5, 5),
            (LongGun, 5, 6),
            (Radiator, 3, 5),
            (Radiator, 4, 5),
            (Battery, 5, 7),
            (Battery, 5, 8),
            (Helm, 8, 7),
            (Cabin, 6, 8),
            (Cabin, 7, 8),
            (Engine, 4, 9),
            (Engine, 6, 9),
        ],
        crew: &[0, 6, 5],
        range: Range::Far,
        aim: Aim::Guns,
    },
    Plan {
        name: "Brick",
        rooms: &[(3, 5, 3, 4), (6, 5, 3, 2), (6, 7, 3, 2), (4, 9, 4, 2)],
        plates: &[(9, 4, 1, 1), (9, 7, 1, 2), (10, 7, 1, 2), (8, 9, 2, 2), (3, 4, 6, 1)],
        parts: &[
            (Reactor, 3, 5),
            (Cannon, 7, 5),
            (Cannon, 7, 6),
            (Magazine, 6, 7),
            (Magazine, 6, 8),
            (Radiator, 3, 7),
            (Water, 5, 5),
            (Water, 5, 6),
            (Helm, 7, 7),
            (Cabin, 7, 8),
            (Engine, 4, 9),
            (Engine, 6, 9),
        ],
        crew: &[2, 1],
        range: Range::Close,
        aim: Aim::Guns,
    },
    Plan {
        name: "Lamp",
        rooms: &[(3, 5, 6, 3), (3, 8, 6, 2), (4, 10, 4, 2)],
        plates: &[],
        parts: &[
            (Reactor, 3, 8),
            (Reactor, 5, 8),
            (Burner, 7, 5),
            (Burner, 7, 6),
            (Burner, 7, 7),
            (Radiator, 3, 5),
            (Radiator, 4, 5),
            (Water, 5, 6),
            (Helm, 7, 8),
            (Cabin, 7, 9),
            (Engine, 4, 10),
            (Engine, 6, 10),
        ],
        crew: &[2, 1],
        range: Range::Close,
        aim: Aim::Guns,
    },
    Plan {
        name: "Hail",
        rooms: &[(3, 4, 6, 3), (3, 7, 6, 2), (4, 9, 4, 2)],
        plates: &[],
        parts: &[
            (Reactor, 3, 7),
            (Rack, 3, 4),
            (Rack, 4, 4),
            (Rack, 5, 4),
            (Rack, 6, 4),
            (Magazine, 7, 6),
            (Magazine, 3, 6),
            (Radiator, 7, 4),
            (Helm, 6, 7),
            (Cabin, 7, 8),
            (Cabin, 6, 8),
            (Scatter, 8, 7),
            (Scatter, 8, 6),
            (Engine, 5, 9),
        ],
        crew: &[2, 12, 5],
        range: Range::Far,
        aim: Aim::Guns,
    },
    Plan {
        name: "Thorn",
        rooms: &[(4, 5, 5, 3), (4, 8, 5, 2), (4, 10, 4, 2)],
        plates: &[],
        parts: &[
            (Reactor, 4, 8),
            (Cannon, 7, 5),
            (Cannon, 7, 6),
            (Cannon, 7, 7),
            (Scatter, 8, 8),
            (Scatter, 8, 9),
            (Magazine, 4, 5),
            (Radiator, 4, 6),
            (Helm, 6, 8),
            (Cabin, 6, 9),
            (Cabin, 7, 9),
            (Engine, 4, 10),
            (Engine, 6, 10),
        ],
        crew: &[0, 2, 5],
        range: Range::Middle,
        aim: Aim::Guns,
    },
    Plan {
        name: "Nobody",
        rooms: &[(4, 5, 5, 3), (4, 8, 5, 2)],
        plates: &[],
        parts: &[
            (LongGun, 5, 5),
            (LongGun, 5, 6),
            (LongGun, 5, 7),
            (Reactor, 4, 8),
            (Battery, 8, 8),
            (Battery, 8, 9),
            (Battery, 4, 7),
            (Radiator, 4, 5),
            (Engine, 6, 8),
        ],
        crew: &[],
        range: Range::Far,
        aim: Aim::Power,
    },
];

pub fn all() -> Vec<Design> {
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
    for &(kind, x, y) in p.parts {
        go(Edit::Place { kind, x, y });
    }
    for &who in p.crew {
        go(Edit::Hire { who });
    }
    go(Edit::Orders {
        orders: Orders { range: p.range, aim: p.aim },
    });
    d
}
