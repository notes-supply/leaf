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
        rooms: &[(2, 4, 6, 2), (2, 6, 6, 2), (3, 8, 4, 2)],
        plates: &[],
        parts: &[
            (Reactor, 2, 6),
            (LongGun, 4, 4),
            (LongGun, 4, 5),
            (Radiator, 2, 4),
            (Radiator, 3, 4),
            (Battery, 4, 6),
            (Battery, 4, 7),
            (Helm, 7, 6),
            (Cabin, 5, 7),
            (Cabin, 6, 7),
            (Engine, 3, 8),
            (Engine, 5, 8),
        ],
        crew: &[0, 6, 5],
        range: Range::Far,
        aim: Aim::Guns,
    },
    Plan {
        name: "Brick",
        rooms: &[(2, 4, 3, 4), (5, 4, 3, 2), (5, 6, 3, 2), (3, 8, 4, 2)],
        plates: &[(8, 3, 1, 1), (8, 6, 1, 2), (9, 6, 1, 2), (7, 8, 2, 2), (2, 3, 6, 1)],
        parts: &[
            (Reactor, 2, 4),
            (Cannon, 6, 4),
            (Cannon, 6, 5),
            (Magazine, 5, 6),
            (Magazine, 5, 7),
            (Radiator, 2, 6),
            (Water, 4, 4),
            (Water, 4, 5),
            (Helm, 6, 6),
            (Cabin, 6, 7),
            (Engine, 3, 8),
            (Engine, 5, 8),
        ],
        crew: &[2, 1],
        range: Range::Close,
        aim: Aim::Guns,
    },
    Plan {
        name: "Lamp",
        rooms: &[(2, 4, 6, 3), (2, 7, 6, 2), (3, 9, 4, 2)],
        plates: &[],
        parts: &[
            (Reactor, 2, 7),
            (Reactor, 4, 7),
            (Burner, 6, 4),
            (Burner, 6, 5),
            (Burner, 6, 6),
            (Radiator, 2, 4),
            (Radiator, 3, 4),
            (Water, 4, 5),
            (Helm, 6, 7),
            (Cabin, 6, 8),
            (Engine, 3, 9),
            (Engine, 5, 9),
        ],
        crew: &[2, 1],
        range: Range::Close,
        aim: Aim::Guns,
    },
    Plan {
        name: "Hail",
        rooms: &[(2, 3, 6, 3), (2, 6, 6, 2), (3, 8, 4, 2)],
        plates: &[],
        parts: &[
            (Reactor, 2, 6),
            (Rack, 2, 3),
            (Rack, 3, 3),
            (Rack, 4, 3),
            (Rack, 5, 3),
            (Magazine, 6, 5),
            (Magazine, 2, 5),
            (Radiator, 6, 3),
            (Helm, 5, 6),
            (Cabin, 6, 7),
            (Cabin, 5, 7),
            (Scatter, 7, 6),
            (Scatter, 7, 5),
            (Engine, 4, 8),
        ],
        crew: &[2, 12, 5],
        range: Range::Far,
        aim: Aim::Guns,
    },
    Plan {
        name: "Thorn",
        rooms: &[(3, 4, 5, 3), (3, 7, 5, 2), (3, 9, 4, 2)],
        plates: &[],
        parts: &[
            (Reactor, 3, 7),
            (Cannon, 6, 4),
            (Cannon, 6, 5),
            (Cannon, 6, 6),
            (Scatter, 7, 7),
            (Scatter, 7, 8),
            (Magazine, 3, 4),
            (Radiator, 3, 5),
            (Helm, 5, 7),
            (Cabin, 5, 8),
            (Cabin, 6, 8),
            (Engine, 3, 9),
            (Engine, 5, 9),
        ],
        crew: &[0, 2, 5],
        range: Range::Middle,
        aim: Aim::Guns,
    },
    Plan {
        name: "Nobody",
        rooms: &[(3, 4, 5, 3), (3, 7, 5, 2)],
        plates: &[],
        parts: &[
            (LongGun, 4, 4),
            (LongGun, 4, 5),
            (LongGun, 4, 6),
            (Reactor, 3, 7),
            (Battery, 7, 7),
            (Battery, 7, 8),
            (Battery, 3, 6),
            (Radiator, 3, 4),
            (Engine, 5, 7),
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
