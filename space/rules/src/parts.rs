use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, PartialEq, Eq, Debug, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Reactor,
    Battery,
    Engine,
    Helm,
    Cannon,
    LongGun,
    Burner,
    Rack,
    Scatter,
    Dust,
    Magazine,
    Radiator,
    Water,
    Cabin,
    Air,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Skill {
    Guns,
    Machines,
    Flying,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mount {
    Anywhere,
    FacingOut,
    OnTheSkin,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Flow {
    Power,
    Heat,
    Charges,
}

#[derive(Clone, Debug, Serialize)]
pub struct Spec {
    pub kind: Kind,
    pub name: &'static str,
    pub does: &'static str,
    pub w: i8,
    pub h: i8,
    pub price: i32,
    pub mass: f32,
    pub hp: f32,
    pub makes: f32,
    pub draws: f32,
    pub stores: f32,
    pub warms: f32,
    pub holds: f32,
    pub limit: f32,
    pub charges: i32,
    pub burns: i32,
    pub reload: f32,
    pub arc: f32,
    pub mount: Mount,
    pub post: Option<Skill>,
}

const PLAIN: Spec = Spec {
    kind: Kind::Cabin,
    name: "",
    does: "",
    w: 1,
    h: 1,
    price: 0,
    mass: 1.0,
    hp: 24.0,
    makes: 0.0,
    draws: 0.0,
    stores: 0.0,
    warms: 0.0,
    holds: 3.0,
    limit: 100.0,
    charges: 0,
    burns: 0,
    reload: 1.0,
    arc: -1.0,
    mount: Mount::Anywhere,
    post: None,
};

pub static PARTS: [Spec; 15] = [
    Spec {
        kind: Kind::Reactor,
        name: "Reactor",
        does: "Makes power. Gets hot.",
        w: 2,
        h: 2,
        price: 140,
        mass: 9.0,
        hp: 96.0,
        makes: 10.0,
        warms: 7.0,
        post: Some(Skill::Machines),
        ..PLAIN
    },
    Spec {
        kind: Kind::Battery,
        name: "Battery",
        does: "Starts full. Gives power when the reactor cannot.",
        price: 35,
        mass: 2.0,
        stores: 90.0,
        ..PLAIN
    },
    Spec {
        kind: Kind::Engine,
        name: "Engine",
        does: "Pushes the ship away from its nozzle.",
        w: 2,
        h: 2,
        price: 90,
        mass: 6.0,
        hp: 72.0,
        draws: 3.0,
        warms: 1.5,
        mount: Mount::FacingOut,
        ..PLAIN
    },
    Spec {
        kind: Kind::Helm,
        name: "Cockpit",
        does: "Steers and turns the ship. A pilot here dodges sooner.",
        price: 40,
        draws: 0.5,
        post: Some(Skill::Flying),
        ..PLAIN
    },
    Spec {
        kind: Kind::Cannon,
        name: "Cannon",
        does: "Slow shells that burst on the first thing they meet.",
        w: 2,
        price: 80,
        mass: 5.0,
        hp: 48.0,
        draws: 1.0,
        burns: 1,
        reload: 3.0,
        warms: 2.0,
        arc: 0.77,
        mount: Mount::FacingOut,
        post: Some(Skill::Guns),
        ..PLAIN
    },
    Spec {
        kind: Kind::LongGun,
        name: "Railgun",
        does: "A fast bolt straight through every room in its way. Barely turns.",
        w: 4,
        price: 150,
        mass: 8.0,
        hp: 56.0,
        draws: 6.0,
        reload: 5.5,
        warms: 5.0,
        arc: 0.97,
        mount: Mount::FacingOut,
        post: Some(Skill::Guns),
        ..PLAIN
    },
    Spec {
        kind: Kind::Burner,
        name: "Laser",
        does: "Heats what it points at. Never misses. Weak from far away.",
        w: 2,
        price: 120,
        mass: 4.0,
        hp: 40.0,
        draws: 6.0,
        warms: 4.0,
        arc: 0.6,
        mount: Mount::FacingOut,
        post: Some(Skill::Guns),
        ..PLAIN
    },
    Spec {
        kind: Kind::Rack,
        name: "Missile rack",
        does: "Missiles fly round and come down on the roof.",
        w: 2,
        price: 110,
        mass: 4.0,
        hp: 35.0,
        draws: 1.0,
        burns: 2,
        reload: 8.0,
        warms: 1.0,
        mount: Mount::FacingOut,
        post: Some(Skill::Guns),
        ..PLAIN
    },
    Spec {
        kind: Kind::Scatter,
        name: "Point defence",
        does: "Shoots down missiles and shells. Hurts ships up close.",
        price: 45,
        mass: 2.0,
        draws: 1.0,
        reload: 0.4,
        warms: 1.0,
        arc: 0.0,
        mount: Mount::FacingOut,
        post: Some(Skill::Guns),
        ..PLAIN
    },
    Spec {
        kind: Kind::Dust,
        name: "Dust launcher",
        does: "Throws a cloud that weakens lasers and spoils aim, for both.",
        price: 45,
        mass: 2.0,
        draws: 0.5,
        burns: 1,
        reload: 5.0,
        mount: Mount::FacingOut,
        ..PLAIN
    },
    Spec {
        kind: Kind::Magazine,
        name: "Magazine",
        does: "Holds 30 charges. Blows up if broken or hot.",
        price: 30,
        mass: 4.0,
        hp: 32.0,
        charges: 30,
        limit: 110.0,
        ..PLAIN
    },
    Spec {
        kind: Kind::Radiator,
        name: "Radiator",
        does: "Loses heat to space. Must touch the outside.",
        h: 2,
        price: 45,
        mass: 2.0,
        hp: 19.0,
        holds: 2.0,
        limit: 400.0,
        mount: Mount::OnTheSkin,
        ..PLAIN
    },
    Spec {
        kind: Kind::Water,
        name: "Coolant tank",
        does: "Soaks up heat, but never loses it. Heavy.",
        price: 25,
        mass: 6.0,
        hp: 56.0,
        holds: 14.0,
        limit: 400.0,
        ..PLAIN
    },
    Spec {
        kind: Kind::Cabin,
        name: "Bunks",
        does: "Beds for two crew. Hurt crew come here to heal.",
        price: 20,
        hp: 19.0,
        ..PLAIN
    },
    Spec {
        kind: Kind::Air,
        name: "Life support",
        does: "Refills rooms that lost their air.",
        price: 35,
        draws: 1.0,
        ..PLAIN
    },
];

impl Kind {
    pub fn spec(self) -> &'static Spec {
        &PARTS[self as usize]
    }

    pub fn is_weapon(self) -> bool {
        matches!(
            self,
            Kind::Cannon | Kind::LongGun | Kind::Burner | Kind::Rack
        )
    }

    pub fn is_electric(self) -> bool {
        let s = self.spec();
        s.makes > 0.0 || s.draws > 0.0 || s.stores > 0.0
    }

    pub fn is_source(self) -> bool {
        matches!(self, Kind::Reactor | Kind::Battery)
    }

    pub fn is_cooler(self) -> bool {
        matches!(self, Kind::Radiator | Kind::Water)
    }

    pub fn wants_cooling(self) -> bool {
        self.spec().warms >= 4.0
    }

    pub fn flow_to(self, other: Kind) -> Option<Flow> {
        let (a, b) = (self.spec(), other.spec());
        let feeds = |x: &Spec, y: &Spec| x.charges > 0 && (y.burns > 0 || y.charges > 0);
        if feeds(a, b) || feeds(b, a) {
            return Some(Flow::Charges);
        }
        if self.is_cooler() || other.is_cooler() {
            return Some(Flow::Heat);
        }
        (self.is_electric() && other.is_electric()).then_some(Flow::Power)
    }
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Person {
    pub name: &'static str,
    pub guns: u8,
    pub machines: u8,
    pub flying: u8,
    pub look: u8,
}

const fn person(name: &'static str, guns: u8, machines: u8, flying: u8, look: u8) -> Person {
    Person {
        name,
        guns,
        machines,
        flying,
        look,
    }
}

pub static PEOPLE: [Person; 14] = [
    person("Orla", 1, 0, 3, 0),
    person("Bram", 0, 2, 0, 1),
    person("Tuva", 2, 0, 0, 2),
    person("Idris", 1, 1, 0, 3),
    person("Pell", 0, 0, 1, 4),
    person("Maren", 0, 3, 0, 5),
    person("Cosmo", 3, 0, 0, 6),
    person("Wen", 0, 1, 2, 7),
    person("Hatty", 1, 0, 0, 8),
    person("Ruben", 0, 1, 0, 9),
    person("Sunniva", 2, 2, 0, 10),
    person("Dov", 1, 1, 1, 11),
    person("Lisbet", 2, 0, 1, 12),
    person("Okan", 0, 2, 1, 13),
];

impl Person {
    pub fn price(&self) -> i32 {
        20 + 12 * (self.guns + self.machines + self.flying) as i32
    }

    pub fn skill(&self, s: Skill) -> u8 {
        match s {
            Skill::Guns => self.guns,
            Skill::Machines => self.machines,
            Skill::Flying => self.flying,
        }
    }
}
