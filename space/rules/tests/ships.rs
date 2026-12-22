use rules::design::{Design, Edit, No, cell};
use rules::fight::{Command, End, Fight, State};
use rules::parts::Kind;
use rules::stock;

fn ship() -> Design {
    let mut d = Design::empty();
    for e in [
        Edit::Room { x: 4, y: 4, w: 6, h: 3 },
        Edit::Place { kind: Kind::Reactor, x: 4, y: 5, turn: 0 },
        Edit::Place { kind: Kind::Engine, x: 2, y: 5, turn: 0 },
        Edit::Place { kind: Kind::Cannon, x: 8, y: 4, turn: 0 },
        Edit::Place { kind: Kind::Magazine, x: 4, y: 4, turn: 0 },
    ] {
        d.apply(&e).unwrap();
    }
    d
}

#[test]
fn every_rival_can_fly() {
    for d in stock::all() {
        let r = d.inspect();
        assert!(r.flies, "{} cannot fly: {:?}", d.name, r.problems);
    }
}

#[test]
fn a_ship_of_five_parts_joins_its_own_lines_and_flies() {
    let r = ship().inspect();
    assert!(r.flies, "{:?}", r.problems);
    assert_eq!(r.routes.len(), 3);
}

#[test]
fn armour_never_lands_in_front_of_a_gun() {
    let mut d = ship();
    d.apply(&Edit::Plate { cells: (3..8).map(|y| (10, y)).collect() }).unwrap();
    assert!(!d.plates.contains(&(10, 4)));
    assert!(d.plates.contains(&(10, 5)));
    assert!(d.inspect().flies);
}

#[test]
fn a_gun_goes_only_where_it_has_open_space() {
    let mut d = ship();
    assert_eq!(d.apply(&Edit::Place { kind: Kind::Cannon, x: 6, y: 5, turn: 2 }), Err(No::NeedsOpenSpace));
    assert!(d.apply(&Edit::Place { kind: Kind::Rack, x: 6, y: 4, turn: 1 }).is_ok());
}

#[test]
fn the_same_start_gives_the_same_fight() {
    assert_eq!(rules::prints(36), rules::prints(36));
}

#[test]
fn a_ship_without_power_falls_silent_and_loses() {
    let mut weak = ship();
    let reactor = weak.parts.iter().find(|p| p.kind == Kind::Reactor).unwrap().id;
    weak.apply(&Edit::RemovePart { id: reactor }).unwrap();
    let mut f = Fight::new(&weak, &ship(), 1);
    assert_eq!(f.run(), End::Right);
    assert!(f.ships[0].units.iter().any(|u| u.kind == Kind::Cannon && u.state == State::NoPower));
}

#[test]
fn a_ship_flies_where_it_is_sent() {
    let quiet = {
        stock::all().into_iter().find(|d| d.name == "Needle").unwrap()
    };
    let mut f = Fight::new(&quiet, &quiet, 4);
    f.command(&Command::Course { side: 0, to: Some((-20.0, -30.0)) });
    let far = |f: &Fight| ((f.ships[0].x + 20.0).powi(2) + (f.ships[0].y + 30.0).powi(2)).sqrt();
    let before = far(&f);
    for _ in 0..160 {
        f.step();
    }
    assert!(far(&f) < before * 0.35, "{} of {before}", far(&f));
}

#[test]
fn a_fight_always_says_what_silenced_the_loser() {
    let all = stock::all();
    for i in 0..all.len() {
        let mut f = Fight::new(&all[i], &all[(i + 1) % all.len()], 9);
        let lost = match f.run() {
            End::Left => 1,
            End::Right => 0,
            End::Nobody => continue,
        };
        assert!(!f.story(lost).causes.is_empty());
    }
}

#[test]
fn the_board_keeps_its_corners() {
    assert!(cell(0, 0).is_some());
    assert!(cell(-1, 0).is_none());
    assert!(cell(0, rules::design::H as i8).is_none());
}

#[test]
fn a_second_line_between_two_parts_takes_another_way() {
    let mut d = ship();
    let id = |k: Kind| d.parts.iter().find(|p| p.kind == k).unwrap().id;
    let (reactor, cannon) = (id(Kind::Reactor), id(Kind::Cannon));
    d.apply(&Edit::Link { a: reactor, b: cannon }).unwrap();
    let r = d.inspect();
    let ways: Vec<_> = r.routes.iter().filter(|q| (q.a == reactor && q.b == cannon) || (q.a == cannon && q.b == reactor)).collect();
    assert_eq!(ways.len(), 2);
    let inner = |p: &Vec<u8>| p[1..p.len() - 1].to_vec();
    assert!(inner(&ways[0].path).iter().any(|c| !ways[1].path.contains(c)));
    assert_eq!(d.apply(&Edit::Link { a: reactor, b: cannon }), Err(No::AlreadyJoined));
}

#[test]
fn armour_must_touch_the_ship() {
    let mut d = ship();
    assert_eq!(d.apply(&Edit::Plate { cells: vec![(14, 10)] }), Err(No::Apart));
    d.apply(&Edit::Plate { cells: vec![(5, 9), (5, 8), (5, 7)] }).unwrap();
    assert_eq!(d.plates.len(), 3);
    d.apply(&Edit::RemovePlate { x: 5, y: 8 }).unwrap();
    assert!(!d.inspect().flies);
}

#[test]
fn a_pilot_flies_round_a_ship_that_cannot_turn() {
    let all = stock::all();
    let mut stuck = all.iter().find(|d| d.name == "Brick").unwrap().clone();
    let helm = stuck.parts.iter().find(|p| p.kind == Kind::Helm).unwrap().id;
    stuck.apply(&Edit::RemovePart { id: helm }).unwrap();
    let quick = all.iter().find(|d| d.name == "Needle").unwrap();
    let mut won = 0;
    for seed in 0..12 {
        won += i32::from(Fight::new(quick, &stuck, seed).run() == End::Left);
    }
    assert!(won >= 9, "won {won} of 12");
}

#[test]
fn nothing_can_be_built_in_front_of_a_gun() {
    let mut d = ship();
    assert_eq!(d.apply(&Edit::Room { x: 10, y: 4, w: 2, h: 1 }), Err(No::InTheWay));
    assert_eq!(d.apply(&Edit::Place { kind: Kind::Battery, x: 10, y: 4, turn: 0 }), Err(No::NoRoomHere));
    assert!(d.apply(&Edit::Room { x: 10, y: 5, w: 2, h: 2 }).is_ok());
    assert!(d.inspect().flies);
}
