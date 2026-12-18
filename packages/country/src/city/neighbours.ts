import type { Bench } from "@sequoia-leaf/factory/field.ts";
import { CITY_STAGES, type Store } from "@sequoia-leaf/world/city";

import type { Neighbour } from "./errands.ts";
import type { Stop } from "./stops.ts";

export const PLACES: Record<Store, { name: string; host: string; upstairs: string; guest: string }> = {
  inn: { name: "The Nightjar", host: "Nell", upstairs: "Guest rooms", guest: "Otto" },
  tailor: { name: "Thimble", host: "Ida", upstairs: "Cutting room", guest: "Rye" },
  kitchen: { name: "Five Seats", host: "Pip", upstairs: "The long table", guest: "Mabel" },
  books: { name: "Second Read", host: "Ellis", upstairs: "Map room", guest: "Finn" },
  clock: { name: "Small Hours", host: "Bram", upstairs: "Clockworks", guest: "Kit" },
  garden: { name: "The Glasshouse", host: "Rue", upstairs: "Seed loft", guest: "Ash" },
  bakery: { name: "First Loaf", host: "Fern", upstairs: "Flour loft", guest: "Wren" },
  loft: { name: "The Roost", host: "Dove", upstairs: "Pigeon loft", guest: "Tess" },
};
export const HATS = { rust: "Rust cap", pine: "Pine hood", straw: "Straw hat" };
export type Hat = keyof typeof HATS;
export interface Visit {
  hat: Hat | null;
  met: Set<string>;
  tune: boolean;
  supper: boolean;
}
export interface Line {
  readonly who: string;
  readonly bench?: Bench;
  readonly trail?: number;
  readonly rest?: boolean;
  readonly text: string;
  readonly place?: Store;
  readonly hall?: boolean;
  readonly garage?: boolean;
  readonly ride?: boolean;
  readonly paints?: boolean;
  readonly object?: boolean;
  readonly echo?: boolean;
  readonly counter?: number;
  readonly box?: string;
  readonly routes?: readonly Store[];
  readonly replies?: readonly [string, () => Line][];
}

const gossip: Record<Store, string> = {
  inn: "I mend the stairs. Nell says that third board still squeaks. I left it that way. You can hear breakfast coming.",
  kitchen: "I keep this table for the night shift. The last train driver in gets the heel of the loaf.",
  tailor: "I sew a little pocket inside every sleeve. Just big enough for a house key.",
  garden: "When the windows fog over, I draw the old orchard on them. The pears used to reach the roof.",
  clock: "If you can hear the clock from here, the gears need oil. Hold still a moment.",
  bakery: "The flour comes up in that basket. Sometimes Fern sends a warm roll up with it.",
  books: "I draw maps. Every time I finish one, somebody builds another street.",
  loft: "That grey hen could find this loft in a snowstorm. Took her three days to find her own nest.",
};

export function hostName(store: Store, floor: number): string {
  const { host, guest } = PLACES[store];
  return floor === 2 ? (store === "inn" ? "Bea" : store === "clock" ? "Sol" : "Una") : floor === 1 ? guest : host;
}
export function meet(visit: Visit, store: Store, floor: number, stage: number): Line {
  const who = hostName(store, floor);
  const again = visit.met.has(who);
  visit.met.add(who);
  const say = (text: string, replies?: Line["replies"]): Line => ({
    who,
    text,
    ...(!floor && (store === "clock" || store === "tailor") ? { bench: store } : {}),
    ...(replies ? { replies } : {}),
  });
  if (floor === 2) {
    if (store === "inn")
      return say(
        visit.tune
          ? "There's the fourth note! I can hear it all the way up here."
          : "The east clock used to sing four notes. Now it only sings three.",
        [
          [
            "Where's the clock?",
            () => say("Past the redwood. Stay on the road until you see the blue roof with the gold hands."),
          ],
          ["Sing it for me", () => say("Low, high, low ... and then it comes home.")],
        ],
      );
    if (store === "clock") return say("I pull the ropes. Kit does the counting. We get a whole city for an audience.");
    return say("From up here the hedges look like seams in a quilt.");
  }
  if (floor === 1) return say(gossip[store]);
  switch (store) {
    case "inn":
      return say(again ? "Back at last. Did you find your way?" : "Come in. Mind the wet paint on the banister.", [
        [
          "What's upstairs?",
          () =>
            say(
              "Rooms on the first flight. Another flight up and you'll find Bea in the rafters. She's listening for a bell.",
            ),
        ],
        ["Rest by the fire", () => ({ ...say("Put those boots up. I'll mind the door."), rest: true })],
        ["Where can I eat?", () => say("Turn right outside. Five Seats has room for six if Pip likes you.")],
        [
          "What's being built?",
          () =>
            say(
              [
                "We're bringing the road out to the wood. Each order the yards fill brings another load of stone.",
                "The wood road is in. They're raising the frames up on the common now.",
                "We've got houses up on the common. More roofs going up near the kilns.",
                "Every street we planned has roofs now. I've still got paint left.",
              ][stage] ?? "Take a look up the hill.",
            ),
        ],
      ]);
    case "tailor":
      return say(visit.hat ? "How's the fit?" : "Go on, try one. You can wear it round town.", [
        ...Object.entries(HATS).map(([id, name]): [string, () => Line] => [
          name,
          () => {
            visit.hat = id === "rust" ? "rust" : id === "pine" ? "pine" : "straw";
            return say("There. Give it a turn in the light.");
          },
        ]),
        [
          "Bare head",
          () => {
            visit.hat = null;
            return say("I'll keep these here for you.");
          },
        ],
      ]);
    case "kitchen":
      return say(
        visit.supper ? "There's a bit left if you're hungry." : "Five chairs, six bowls. You get the good bowl.",
        [
          [
            "What's cooking?",
            () => say("Onions, a little thyme and the first loaf from Kiln Bank. I let the crust go dark."),
          ],
          [
            "Stay for supper",
            () => {
              visit.supper = true;
              return { ...say("Scoot up. The window sticks, but you've got the best view."), rest: true };
            },
          ],
        ],
      );
    case "books":
      return say("People leave things between the pages. I keep them in the top drawer.", [
        [
          "Have a look",
          () =>
            say("A pressed pear blossom. There's a note on the back. ‘Meet me at the Glasshouse, up on Orchard Hill.’"),
        ],
        ["I need a map", () => say("Try Finn upstairs. Mind the ink.")],
      ]);
    case "clock":
      return say(
        visit.tune
          ? "Four notes again. I bet Bea heard that."
          : visit.met.has("Bea")
            ? "Bea sent you? I have the fourth hammer right here."
            : "There's one last hammer to hang.",
        [
          [
            "Give me the rope",
            () => {
              visit.tune = true;
              return say("Low, high, low ... home. Tell Bea she can open her window.");
            },
          ],
          ["Where's Bea?", () => say("The Nightjar, west of the redwood. All the way up.")],
        ],
      );
    case "garden":
      return say(
        visit.met.has("Ellis")
          ? "A pear blossom? That was the year we planted the first tree."
          : "I keep a tree for every street. The youngest one is still in a teacup.",
      );
    case "bakery":
      return say(
        visit.supper
          ? "So that's where the end of my loaf went."
          : "You know that smell just before the sun comes up? That's us.",
      );
    case "loft":
      return say("Those specks above the High Common are ours. By dusk they'll be back on the sill.");
  }
}

/** A passer-by will point out one street they know. Taking their directions still means walking there. */
const callers: Record<Neighbour, [string, Store, string]> = {
  porter: ["Porter", "inn", "I can carry three trunks up to Nell’s in one go. Four if you count the one on my head."],
  student: ["Student", "books", "Ellis lets me read till closing time. I’ve been on the last page since Tuesday."],
  cook: ["Cook", "kitchen", "If Pip asks, you haven’t seen me. It’s my turn to peel the onions."],
  baker: ["Baker", "bakery", "Follow your nose to Kiln Bank. Fern’s got a loaf in the oven the length of my arm."],
  gardener: ["Gardener", "garden", "I’m taking these cuttings up to the Glasshouse. Rue’s saving me a sunny window."],
  weaver: ["Weaver", "tailor", "Ida’s got a new pine hood in the window. I did the lining."],
  painter: ["Sign painter", "loft", "I painted a pigeon on the roof of the Roost. Come sundown it had company."],
  potter: ["Potter", "clock", "Every time Bram tests the bell, all my cups sing back."],
};
export const passer = (who: Neighbour) => callers[who][0];
export function passing(who: Neighbour, visit: Visit): Line {
  const [name, place, text] = callers[who];
  return {
    who: name,
    text:
      who === "weaver" && visit.hat === "pine"
        ? "You’re wearing it! Turn the brim up a bit. There’s my stitch."
        : who === "potter" && visit.tune
          ? "Four notes, all in tune. Even my chipped cup."
          : text,
    place,
  };
}

export interface CityOrder {
  filled: number;
  goods?: string;
  left?: number;
}
const tales: Record<Stop["trade"], readonly [string, string, string]> = {
  Wharf: [
    "You’ve got dry boots. Stand on the coil of rope while I haul this in, would you?",
    "What’s in the net?",
    "Two perch and the same blue glove I threw back on Tuesday.",
  ],
  "Mason's yard": [
    "Rest your hand on that block. You can feel the chisel before you hear it.",
    "Where’s the stone going?",
    "Guild hall. See the tiny leaf under the arch next time you go in? My mum carved the first one.",
  ],
  Windmill: [
    "Mind the flour. I was wearing a blue shirt when I came in this morning.",
    "Who gets the first sack?",
    "Fern at First Loaf. I send a sack to Guild City, she sends back a loaf with both ends missing.",
  ],
  Sawmill: [
    "We cut a plank for every step at the Nightjar. One of them came back.",
    "The squeaky one?",
    "Nell wanted it back by supper. Said nobody had come down for breakfast.",
  ],
  Granary: [
    "Put your ear to the boards. Sounds like rain, doesn’t it?",
    "Is it leaking?",
    "That’s the grain settling. When it goes quiet we’ve got room for another cart.",
  ],
  Bakehouse: [
    "The little rolls go in last. They’re for the drivers waiting outside.",
    "How do you tell them apart?",
    "A pinch of salt for the wharf. Two cuts for the sawmill. The burnt one’s mine.",
  ],
};
export function localOrder(who: string, board: CityOrder | undefined, counter: number): Line {
  const text =
    board?.goods && board.left
      ? `Send ${board.left} more ${board.left === 1 ? "good" : "goods"} by loading dock. Any mix of ${board.goods} will do.`
      : "There’s no order on the board just now.";
  return { who, object: true, text, counter };
}
export function atWork(stop: Stop, town: number, board: CityOrder | undefined): Line {
  const who = stop.hand;
  const [text, question, answer] = tales[stop.trade];
  return {
    who,
    text,
    replies: [
      [question, () => ({ who, text: answer })],
      ["What do you need?", () => localOrder(stop.name, board, town)],
      [
        "Which way to Guild City?",
        () => ({ who, text: "Follow the carts back to the redwood. Guild hall is just behind it.", hall: true }),
      ],
    ],
  };
}

export const barrows = [
  { who: "Pearl", place: "garden", text: "Those are winter pears. Rue keeps the tree under glass up the hill." },
  {
    who: "Sid",
    place: "bakery",
    text: "Sold the last rye loaf to a cart driver. Fern will be taking another batch out at First Loaf.",
  },
  {
    who: "May",
    place: "books",
    text: "Every book here has a map tucked inside. Finn draws them upstairs at Second Read.",
  },
] as const;
const notices: Record<Store, string> = {
  inn: "Rooms by the night. Ask Nell at the desk. Please take muddy boots off before climbing the stairs.",
  kitchen: "Pip serves supper until the pot is empty. The long table’s upstairs.",
  tailor: "Hats fitted while you wait. Try on a hood, a straw hat or a cap at Ida’s counter.",
  books: "Find secondhand books downstairs and maps upstairs. Please leave the dried flowers where you find them.",
  garden: "Take cuttings from the seed loft upstairs. If the windows have misted over, ask Rue about the pears.",
  clock: "Bells tuned and clocks mended. Ask Bram about the missing note. Mind the ropes upstairs.",
  bakery: "Bread hot from the oven. Fern keeps a heel for the night shift at Five Seats.",
  loft: "Ask Dove to see the homing pigeons. Close the loft door behind you.",
};
export function tradeSign(place: Store): Line {
  return { who: PLACES[place].name, text: notices[place], object: true, place };
}
export function directions(board?: CityOrder): Line {
  return {
    who: "West Gate",
    object: true,
    text: "The inn is just ahead. Take the east road to the redwood and Guild hall.",
    hall: true,
    routes: ["tailor", "inn", "kitchen"],
    garage: true,
    replies: [
      [
        "Farther out",
        () => ({
          who: "Beyond West Gate",
          object: true,
          text: "Take the hill road for the bookshop and the Glasshouse. Look for the clock east of the green.",
          routes: ["books", "garden", "bakery", "clock", "loft"],
        }),
      ],
      ["City orders", () => cityBoard(board)],
    ],
  };
}
export function wellEcho(visit: Visit): Line {
  const who = "The old well";
  return {
    who,
    object: true,
    echo: true,
    text: "A bell sounds far below the water.",
    replies: [
      [
        "Sing into the well",
        () => ({
          who,
          object: true,
          echo: true,
          text: visit.tune
            ? "Low, high, low, home. The water gives all four notes back."
            : "Three notes come back. There’s a long silence where the fourth should be.",
          place: "clock",
        }),
      ],
    ],
  };
}
/** Slates at West Gate and on the green read from the same public board as a loading dock. */
export function cityBoard(board: CityOrder | undefined, atHall = false): Line {
  const who = atHall ? "Guild hall" : "West Gate";
  if (!board)
    return {
      who,
      object: true,
      text: "The hall stands just north of the great redwood. Take the east road to the green.",
    };
  const next = CITY_STAGES.findIndex((n) => n > board.filled);
  const remaining = (CITY_STAGES[next] ?? board.filled) - board.filled;
  const building = ["", "the first brick houses", "electric lights", "the new glass towers"][next];
  const change = building
    ? `${remaining} more ${remaining === 1 ? "order" : "orders"} for ${building}.`
    : "The last glass tower is up. The yards still supply the city.";
  const order =
    board.goods && board.left
      ? `Send ${board.left} more goods by loading dock. Any mix of ${board.goods} will do.`
      : "";
  return { who, object: true, counter: 0, text: [change, order].filter(Boolean).join(" "), hall: !atHall };
}
