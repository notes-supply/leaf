/**
 * Critters' cards as Discord shows them (Components V2), and the pictures the renderer draws for them: what a
 * player's critters view (`CrittersView`, read here with a Schema) and a command's notes say, in the game's words.
 * Nothing here decides a rule: every number is the view's or the package's table.
 *
 * A nickname is unmoderated until a later slice, so it is said only on a card its player alone sees, and never in a
 * picture. A button's custom id names its card's player (`cr:<discord id>:<what>:...`): nobody else may press it.
 */
import { whole } from "@sequoia-leaf/core";
import { formOf } from "@sequoia-leaf/critters/grow.ts";
import { NUMBERS } from "@sequoia-leaf/critters/numbers.ts";
import { placeOf, PLACES } from "@sequoia-leaf/critters/places.ts";
import { FOR_SALE, type ForSale, type Item, ITEMS as ITEM_IDS, type Jar, JARS } from "@sequoia-leaf/critters/shapes.ts";
import { SPECIES, type Told } from "@sequoia-leaf/critters/species.ts";
import { REFUSALS } from "@sequoia-leaf/critters/words.ts";
import { RARITIES } from "@sequoia-leaf/pulls";
import { Option, Schema } from "effect";

import { COMPONENTS_V2, EPHEMERAL } from "./answering.ts";
import { type Look, NO_LOOK, pickerRows } from "./picker.ts";

// ---------- what Leaf shows of a player's critters ----------

const Met = Schema.Struct({ at: Schema.Number, place: Schema.String, by: Schema.String });
const CritterSeen = Schema.Struct({
  n: Schema.Number,
  species: Schema.String,
  form: Schema.String,
  level: Schema.Number,
  toNext: Schema.NullOr(Schema.Number),
  moonlit: Schema.Boolean,
  met: Met,
  name: Schema.optional(Schema.Struct({ text: Schema.String })),
});
const Meeting = Schema.Struct({
  wild: Schema.Array(Schema.Struct({ species: Schema.String, level: Schema.Number })),
  won: Schema.Boolean,
  sap: Schema.optional(Schema.Boolean),
});
const WalkSeen = Schema.Struct({
  place: Schema.String,
  until: Schema.Number,
  minutes: Schema.Number,
  sap: Schema.Number,
  stretches: Schema.Array(
    Schema.Struct({ found: Schema.optional(Schema.Literals(ITEM_IDS)), meeting: Schema.NullOr(Meeting) }),
  ),
  coins: Schema.Number,
  home: Schema.NullOr(Schema.Struct({ at: Schema.Number, why: Schema.String })),
});
const Odds = Schema.Struct({ plain: Schema.Number, honey: Schema.Number });
const SightingSeen = Schema.Struct({
  n: Schema.Number,
  species: Schema.String,
  moonlit: Schema.Boolean,
  level: Schema.Number,
  place: Schema.String,
  throws: Schema.Number,
  odds: Schema.Struct({ clay: Odds, glass: Odds, amber: Odds }),
});
const Stood = Schema.Struct({
  species: Schema.String,
  form: Schema.String,
  level: Schema.Number,
  moonlit: Schema.Boolean,
});
const MatchSeen = Schema.Struct({
  at: Schema.Number,
  seed: Schema.Number,
  kind: Schema.Literals(["match", "spar"]),
  with: Schema.Struct({ id: Schema.String, name: Schema.String }),
  ours: Schema.Array(Stood),
  theirs: Schema.Array(Stood),
  result: Schema.Literals(["win", "loss", "draw"]),
  level: Schema.Number,
  rating: Schema.NullOr(Schema.Struct({ was: Schema.Number, now: Schema.Number, theirs: Schema.Number })),
  xp: Schema.Number,
});
const BattlesSeen = Schema.Struct({
  rating: Schema.Number,
  won: Schema.Number,
  lost: Schema.Number,
  drawn: Schema.Number,
  size: Schema.NullOr(Schema.Number),
  level: Schema.Number,
  paid: Schema.Struct({ left: Schema.Number, most: Schema.Number }),
});
const Seen = Schema.Struct({
  starters: Schema.Array(Schema.String),
  hollow: Schema.Array(CritterSeen),
  party: Schema.Array(Schema.Number),
  walk: Schema.NullOr(WalkSeen),
  sightings: Schema.Array(SightingSeen),
  bag: Schema.Struct({
    clay: Schema.Number,
    glass: Schema.Number,
    amber: Schema.Number,
    sap: Schema.Number,
    honey: Schema.Number,
  }),
  clay: Schema.Struct({ next: Schema.NullOr(Schema.Number), most: Schema.Number }),
  seen: Schema.Array(Schema.String),
  caught: Schema.Array(Schema.String),
  battles: BattlesSeen,
});
export type View = typeof Seen.Type;
export type MatchShown = typeof MatchSeen.Type;
export type Shown = typeof CritterSeen.Type;
export type WalkShown = typeof WalkSeen.Type;
export type SightingShown = typeof SightingSeen.Type;
export const readView = Schema.decodeUnknownOption(Seen);

const Note = Schema.Union([
  Schema.Struct({ t: Schema.Literal("started"), critter: CritterSeen }),
  Schema.Struct({ t: Schema.Literal("set_off"), walk: WalkSeen }),
  Schema.Struct({ t: Schema.Literal("home"), walk: WalkSeen }),
  Schema.Struct({ t: Schema.Literal("caught"), critter: CritterSeen }),
  Schema.Struct({ t: Schema.Literal("slipped"), throwsLeft: Schema.Number }),
  Schema.Struct({ t: Schema.Literal("named"), name: Schema.NullOr(Schema.String) }),
  Schema.Struct({
    t: Schema.Literal("bought"),
    item: Schema.Literals(FOR_SALE),
    count: Schema.Number,
    coins: Schema.Number,
  }),
  Schema.Struct({ t: Schema.Literal("party") }),
  Schema.Struct({ t: Schema.Literal("matched"), match: MatchSeen }),
]);
export type Said = typeof Note.Type;
const readNote = Schema.decodeUnknownOption(Note);
/** What a command's notes say, those Discord tells of. */
export const readNotes = (notes: readonly unknown[]): Said[] => notes.flatMap((n) => Option.toArray(readNote(n)));

// ---------- the words ----------

const SAID: Readonly<Record<string, string>> = {
  ...REFUSALS,
  not_enough_coins: "You do not have enough Coins.",
  slow: "Slow down a little.",
  not_yours: "These buttons are someone else's. Start your own with `/walk`.",
  party_empty: "Keep at least one critter in your party.",
  never_played: "They have never played Critters.",
};
/** Why something was not done, as the player is told it. */
export const refusedLine = (code: string): string => SAID[code] ?? "That could not be done just now.";

const SPECIES_BY_ID = new Map<string, Told>(SPECIES.map((s) => [s.id, s]));
export const speciesOf = (id: string): Told | undefined => SPECIES_BY_ID.get(id);
const nameOfSpecies = (id: string): string => speciesOf(id)?.name ?? id;
const colourOf = (species: string): string => {
  const kind = speciesOf(species);
  return kind ? RARITIES[kind.rarity].colour : RARITIES.Leafkin.colour;
};
const accentOf = (colour: string): number => Number.parseInt(colour.slice(1), 16);
export const GREEN = "#62a658";

export const ITEMS: Readonly<Record<Item, { readonly one: string; readonly many: string; readonly title: string }>> = {
  clay: { one: "a clay jar", many: "clay jars", title: "Clay jars" },
  glass: { one: "a glass jar", many: "glass jars", title: "Glass jars" },
  amber: { one: "an amber jar", many: "amber jars", title: "Amber jars" },
  sap: { one: "sap", many: "sap", title: "Sap" },
  honey: { one: "honey", many: "honey", title: "Honey" },
};
const JAR_WORD: Readonly<Record<Jar, string>> = { clay: "Clay", glass: "Glass", amber: "Amber" };

export const lengthWords = (minutes: number): string =>
  minutes < 60 ? `${minutes} minutes` : minutes === 60 ? "1 hour" : `${minutes / 60} hours`;
const placeName = (id: string): string => placeOf(id)?.name ?? id;
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** A time as Discord shows it to each reader: `R` "in 20 minutes", `D` "10 December 2026". */
const when = (at: number, how: "R" | "D"): string => `<t:${Math.floor(at / 1000)}:${how}>`;
const percent = (chance: number): string => `${Math.round(chance * 100)}%`;
const listed = (words: readonly string[]): string =>
  words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1) ?? ""}`;

/** A critter as a card says it: its nickname only where its player alone sees it. */
const called = (c: Shown, alone: boolean): string =>
  alone && c.name !== undefined ? `${c.name.text} (${c.form})` : c.form;

/** One stretch of a walk in plain words, or null for one where nothing happened. */
export function stretchLine(s: WalkShown["stretches"][number]): string | null {
  const said: string[] = [];
  if (s.meeting !== null) {
    const counts = new Map<string, number>();
    for (const w of s.meeting.wild) counts.set(w.species, (counts.get(w.species) ?? 0) + 1);
    const met = [...counts].map(([species, n]) => `${n} ${nameOfSpecies(species)}`);
    said.push(`Met ${listed(met)}.`, s.meeting.won ? "Won." : "Lost.");
    if (s.meeting.sap === true) said.push("Used 1 sap.");
  }
  if (s.found !== undefined) said.push(`Found ${ITEMS[s.found].one}.`);
  return said.length === 0 ? null : said.join(" ");
}

// ---------- the pictures ----------

/** One critter as the renderer draws it (`apps/town/src/video/critters.ts`). */
export interface Drawn {
  readonly species: string;
  readonly form: number;
  readonly moonlit: boolean;
  readonly habitat: string;
}
/** What the renderer is asked to draw: one critter on a card, a row of panels, or a dex. */
export type Picture =
  | {
      readonly kind: "one";
      readonly critter: Drawn;
      readonly colour: string;
      readonly title: string;
      readonly line: string;
      readonly mark: string;
    }
  | {
      readonly kind: "row";
      readonly panels: readonly { readonly critter: Drawn; readonly title: string; readonly line: string }[];
      readonly cols: number;
      readonly picked: number;
    }
  | {
      readonly kind: "dex";
      readonly title: string;
      readonly tiles: readonly { readonly critter: Drawn; readonly is: "caught" | "seen" | "unseen" }[];
    }
  | {
      readonly kind: "versus";
      readonly sides: readonly [Side, Side];
      /** Said between the two: how the fight was fought. */
      readonly line: string;
    }
  | {
      readonly kind: "sides";
      /** Each side of a trade: whose, the critters it gives, and the bag things in words. */
      readonly sides: readonly {
        readonly name: string;
        readonly panels: readonly { readonly critter: Drawn; readonly title: string; readonly line: string }[];
        readonly also: string;
      }[];
    };
/** One side of a fight as drawn: whose party, how it came out for them, and the party. */
interface Side {
  readonly name: string;
  readonly result: "win" | "loss" | "draw";
  readonly panels: readonly { readonly critter: Drawn; readonly title: string; readonly line: string }[];
}

/** A species at a level: its form's number (the first is 1) and name. */
export function formAt(species: string, level: number): { readonly form: number; readonly name: string } {
  const kind = speciesOf(species);
  const form = kind && formOf(kind, level);
  return { form: kind && form ? kind.forms.indexOf(form) + 1 : 1, name: form?.name ?? nameOfSpecies(species) };
}
const homeOf = (species: string): string => speciesOf(species)?.lives[0] ?? "woods";
export const drawn = (species: string, level: number, moonlit: boolean, habitat?: string): Drawn => ({
  species,
  form: formAt(species, level).form,
  moonlit,
  habitat: habitat ?? homeOf(species),
});

/** One critter on a card in its rarity's colour; never its nickname. */
const oneOf = (c: { species: string; level: number; moonlit: boolean }, mark: string, habitat?: string): Picture => {
  const kind = speciesOf(c.species);
  return {
    kind: "one",
    critter: drawn(c.species, c.level, c.moonlit, habitat),
    colour: colourOf(c.species),
    title: formAt(c.species, c.level).name,
    line: `Level ${c.level} · ${kind?.rarity ?? ""}`,
    mark,
  };
};
/** Critters in panels, `cols` to a line, one `picked`, each on the ground `habitat` gives it (its home if none). */
function rowOf<C extends { readonly species: string; readonly level: number; readonly moonlit: boolean }>(
  critters: readonly C[],
  o: {
    readonly cols: number;
    readonly picked?: number;
    readonly habitat?: (c: C) => string | undefined;
    readonly line?: (c: C) => string;
  },
): Picture | null {
  if (critters.length === 0) return null;
  return {
    kind: "row",
    panels: critters.map((c) => ({
      critter: drawn(c.species, c.level, c.moonlit, o.habitat?.(c)),
      title: formAt(c.species, c.level).name,
      line: o.line?.(c) ?? `level ${c.level}`,
    })),
    cols: o.cols,
    picked: o.picked ?? -1,
  };
}
/** A strip of up to six, in one line. */
const SIX = { cols: 6 } as const;

// ---------- the cards ----------

/** A match's fight as the renderer films it (`apps/town/src/video/fight.ts`): what was fought, and whose each side is. */
export interface FightClip {
  readonly match: Pick<MatchShown, "at" | "seed" | "level" | "result" | "ours" | "theirs">;
  readonly names: readonly [string, string];
}

/** A card: what Discord shows in one message, its picture drawn apart. `fresh`: a new message, not the one pressed on. */
export interface Card {
  readonly alone: boolean;
  readonly fresh: boolean;
  readonly colour: string;
  readonly parts: readonly unknown[];
  readonly picture: Picture | null;
  /** A clip the card is sent with in place of its picture when one is made, and the colour and words it then has. */
  readonly clip?: { readonly fight: FightClip; readonly colour: string; readonly parts: readonly unknown[] };
}
export const card = (c: Omit<Card, "fresh"> & { readonly fresh?: boolean }): Card => ({ fresh: false, ...c });

/** A card as Discord takes it: new (`fresh`, and then seen by its player alone if it is theirs alone) or an edit. */
export function payloadOf(c: Card, file: string | null, fresh: boolean) {
  return {
    flags: COMPONENTS_V2 | (fresh && c.alone ? EPHEMERAL : 0),
    allowed_mentions: { parse: [] },
    components: [
      {
        type: 17,
        accent_color: accentOf(c.colour),
        components: [
          ...(file === null ? [] : [{ type: 12, items: [{ media: { url: `attachment://${file}` } }] }]),
          ...c.parts,
        ],
      },
    ],
    attachments: file === null ? [] : [{ id: 0, filename: file }],
  };
}

export const PREFIX = "cr";
/** A button's or a select's custom id: whose card it is, what it does, and what it needs. */
const idOf = (owner: string, ...what: readonly (string | number)[]): string => [PREFIX, owner, ...what].join(":");
export const text = (...lines: readonly (string | null)[]) => ({
  type: 10,
  content: lines.filter((l) => l !== null).join("\n"),
});
export const row = (...components: readonly unknown[]) => ({ type: 1, components });
const button = (owner: string, label: string, what: readonly (string | number)[], style = 2, disabled = false) => ({
  type: 2,
  style,
  label,
  custom_id: idOf(owner, ...what),
  ...(disabled ? { disabled } : {}),
});

/** A player who has not started: the three starters, a button each. Seen by them alone. */
export function startersCard(owner: string, view: View): Card {
  const starters = view.starters.flatMap((id) => {
    const kind = speciesOf(id);
    return kind ? [kind] : [];
  });
  return card({
    alone: true,
    colour: GREEN,
    picture: rowOf(
      starters.map((s) => ({ species: s.id, level: 1, moonlit: false, lives: s.lives[0] ?? "woods" })),
      { cols: 3, line: (s) => s.lives },
    ),
    parts: [
      text("### Pick your first critter", "It joins your party, walks with you and grows as it wins."),
      ...starters.map((s) => ({
        type: 9,
        components: [text(`**${s.name}** · lives in the ${s.lives[0] ?? "woods"}`, s.is, `-# ${s.quip}`)],
        accessory: button(owner, `Take ${s.name}`, ["st", s.id], 1),
      })),
    ],
  });
}

export const startedCard = (c: Shown): Card =>
  card({
    alone: true,
    colour: colourOf(c.species),
    picture: oneOf(c, "FIRST"),
    parts: [text(`### You took ${c.form}!`, "It is in your party now. Send it on a walk with `/walk`.")],
  });

const partyOf = (view: View): Shown[] =>
  view.party.flatMap((n) => {
    const c = view.hollow.find((h) => h.n === n);
    return c ? [c] : [];
  });

/** The last lines of a walk, and how many came before them. */
function walkLines(walk: WalkShown, most = 8): string[] {
  const lines = walk.stretches.map(stretchLine).filter((l) => l !== null);
  const shown = lines.slice(-most).map((l) => `- ${l}`);
  return lines.length > most ? [`-# ${lines.length - most} before these.`, ...shown] : shown;
}
const tally = (walk: WalkShown): string => {
  const meetings = walk.stretches.flatMap((s) => (s.meeting === null ? [] : [s.meeting]));
  const won = meetings.filter((m) => m.won).length;
  return `Won ${won}. Lost ${meetings.length - won}.`;
};
const waiting = (view: View): string | null =>
  view.sightings.length === 0
    ? null
    : `${view.sightings.length} ${view.sightings.length === 1 ? "critter waits" : "critters wait"} to be caught: \`/catch\`.`;

/** A walk under way, or just set off: where, when it is home, what happened, and a Home button. */
export function walkingCard(
  owner: string,
  view: View,
  walk: WalkShown,
  head: string,
  alone: boolean,
  more: string | null = null,
): Card {
  const place = placeOf(walk.place);
  const lines = walkLines(walk);
  return card({
    alone,
    colour: GREEN,
    picture: rowOf(partyOf(view), { ...SIX, habitat: () => place?.habitat }),
    parts: [
      text(
        `### ${head} ${placeName(walk.place)}`,
        `Home ${when(walk.until, "R")}. ${walk.sap > 0 ? `Carrying ${walk.sap} sap.` : "Carrying no sap."}`,
        more,
      ),
      text(
        ...(lines.length === 0
          ? ["Nothing has happened yet."]
          : [...lines, `-# ${tally(walk)} ${whole(walk.coins)} Coins so far.`]),
      ),
      ...(waiting(view) === null ? [] : [text(waiting(view))]),
      row(button(owner, "Home", ["wh"])),
    ],
  });
}

const HOME_WHY: Readonly<Record<string, string>> = {
  done: "The walk is over.",
  beaten: "It lost a fight with no sap left, so it came home.",
  called: "You called it home.",
};

/** A walk come home: what happened, what it brought, and a button to walk the same way again. */
export function homeCard(owner: string, view: View, walk: WalkShown, alone: boolean): Card {
  const lines = walkLines(walk);
  return card({
    alone,
    colour: GREEN,
    picture: rowOf(partyOf(view), SIX),
    parts: [
      text(`### Your party is home from ${placeName(walk.place)}`, HOME_WHY[walk.home?.why ?? "done"] ?? null),
      ...(lines.length === 0 ? [] : [text(...lines)]),
      text(`${tally(walk)} Brought home ${whole(walk.coins)} Coins.`, waiting(view)),
      row(button(owner, "Walk again", ["wa", walk.place, walk.minutes], 1)),
    ],
  });
}

/** A party at home with no walk to tell of: where it may go. */
export function idleCard(owner: string, view: View, alone: boolean): Card {
  const party = partyOf(view);
  return card({
    alone,
    colour: GREEN,
    picture: rowOf(party, SIX),
    parts: [
      text(
        "### Your party is home",
        party.length === 0
          ? "Pick who walks with `/party`."
          : "Pick a place to walk for an hour, or use `/walk` with a place and a length.",
        waiting(view),
      ),
      row({
        type: 3,
        custom_id: idOf(owner, "wp"),
        placeholder: "Walk for an hour in…",
        options: PLACES.map((p) => ({
          label: capital(p.name),
          value: p.id,
          description: `Level ${p.level} · ${p.habitat}`,
        })),
        disabled: party.length === 0,
      }),
    ],
  });
}

// ---------- catching ----------

/** The jar (none picked yet, or none left) and honey a catch card has picked for its sighting. */
export interface Kept {
  readonly jar: Jar | null;
  readonly honey: boolean;
}
/** What a catch card has picked: a sighting, and the jar and honey for it. */
export interface Aim extends Kept {
  readonly n: number;
}

/**
 * The aim a card shows: sighting `n` where it still waits, else the first. The jar and honey `kept` stay only while the
 * card stays on that sighting, and only as long as the bag holds them; a card that moves to another sighting starts
 * again on a clay jar (none if the bag has no clay) and no honey, so no dear jar is thrown by one press too many.
 */
export function aimOf(view: View, n?: number, kept?: Kept): Aim | null {
  const same = view.sightings.find((x) => x.n === n);
  const sighting = same ?? view.sightings[0];
  if (sighting === undefined) return null;
  if (same !== undefined && kept !== undefined)
    return {
      n: sighting.n,
      jar: kept.jar !== null && view.bag[kept.jar] > 0 ? kept.jar : null,
      honey: kept.honey && view.bag.honey > 0,
    };
  return { n: sighting.n, jar: view.bag.clay > 0 ? "clay" : null, honey: false };
}

/** What a throw came to, said above the catch card. */
export type Thrown =
  | { readonly t: "caught"; readonly critter: Shown; readonly isNew: boolean }
  | { readonly t: "slipped"; readonly species: string; readonly throwsLeft: number };

/** The sightings waiting, the one picked large, its chance with the jar and honey picked, and the throw. */
export function catchCard(
  owner: string,
  view: View,
  aim: Aim | null,
  alone: boolean,
  thrown: Thrown | null = null,
): Card {
  const head = thrown === null ? [] : thrownLines(owner, thrown);
  const x = aim === null ? undefined : view.sightings.find((s) => s.n === aim.n);
  const caughtPicture =
    thrown?.t === "caught"
      ? oneOf(thrown.critter, thrown.critter.moonlit ? "MOONLIT" : thrown.isNew ? "NEW" : "CAUGHT")
      : null;
  if (aim === null || x === undefined)
    return card({
      alone: alone || thrown === null,
      colour: thrown?.t === "caught" ? colourOf(thrown.critter.species) : GREEN,
      picture: caughtPicture,
      parts: [
        text(
          ...head,
          thrown === null ? "Nothing waits to be caught." : "Nothing else waits.",
          "Send your party out with `/walk`.",
        ),
      ],
    });
  const chance = aim.jar === null ? null : x.odds[aim.jar][aim.honey ? "honey" : "plain"];
  const left = NUMBERS.throws - x.throws;
  const name = formAt(x.species, x.level).name;
  const sightings = view.sightings;
  // One line for up to six, two past that.
  const cols = sightings.length <= 6 ? sightings.length : Math.ceil(sightings.length / 2);
  const options = view.sightings.map((s) => ({
    label: `${s.moonlit ? "MOONLIT " : ""}${formAt(s.species, s.level).name} · level ${s.level}`,
    value: String(s.n),
    description: `${capital(placeName(s.place))} · ${NUMBERS.throws - s.throws} throws left`,
    default: s.n === x.n,
  }));
  const keep = (jar: Jar | null, honey: boolean) => [x.n, jar ?? "none", honey ? 1 : 0];
  return card({
    alone,
    colour: thrown?.t === "caught" ? colourOf(thrown.critter.species) : colourOf(x.species),
    picture:
      caughtPicture ??
      rowOf(sightings, {
        cols,
        picked: sightings.indexOf(x),
        habitat: (s) => placeOf(s.place)?.habitat,
      }),
    parts: [
      ...(head.length === 0 ? [] : [text(...head)]),
      text(
        `### ${x.moonlit ? "MOONLIT " : ""}${name} · level ${x.level}`,
        `${speciesOf(x.species)?.rarity ?? ""}. Met in ${placeName(x.place)}. ${left} ${left === 1 ? "throw" : "throws"} left.`,
        aim.jar === null || chance === null
          ? "Pick a jar to see the chance."
          : `Chance: **${percent(chance)}** with ${ITEMS[aim.jar].one}${aim.honey ? " and honey" : ""}.`,
      ),
      row({ type: 3, custom_id: idOf(owner, "cs"), options }),
      row(
        ...JARS.map((jar) =>
          button(
            owner,
            `${JAR_WORD[jar]} · ${view.bag[jar]}`,
            ["cj", ...keep(jar, aim.honey)],
            jar === aim.jar ? 1 : 2,
            view.bag[jar] < 1,
          ),
        ),
        button(
          owner,
          `Honey · ${view.bag.honey}`,
          ["ch", ...keep(aim.jar, !aim.honey)],
          aim.honey ? 3 : 2,
          !aim.honey && view.bag.honey < 1,
        ),
      ),
      row(
        button(
          owner,
          chance === null ? "Throw" : `Throw · ${percent(chance)}`,
          ["ct", ...keep(aim.jar, aim.honey)],
          3,
          aim.jar === null || view.bag[aim.jar] < 1,
        ),
        button(owner, "Bag", ["bg"]),
      ),
    ],
  });
}

function thrownLines(owner: string, thrown: Thrown): string[] {
  if (thrown.t === "slipped") {
    const name = nameOfSpecies(thrown.species);
    return thrown.throwsLeft > 0
      ? [
          `### ${name} slipped out of <@${owner}>'s jar!`,
          `${thrown.throwsLeft} ${thrown.throwsLeft === 1 ? "throw" : "throws"} left at it.`,
        ]
      : [`### ${name} got away from <@${owner}>.`, "It is gone back to the wild."];
  }
  const c = thrown.critter;
  return [
    c.moonlit ? `## <@${owner}> caught a MOONLIT ${c.form}!` : `### <@${owner}> caught ${c.form}!`,
    `Level ${c.level}. ${thrown.isNew ? "New in the dex." : "Caught before."}`,
  ];
}

/** The bag: what is in it, the prices in Coins, and buttons to buy. Seen by its player alone. */
export function bagCard(owner: string, view: View, coins: number, head: string | null = null): Card {
  const clay =
    view.clay.next === null
      ? `${ITEMS.clay.title}: ${view.bag.clay}. That is the most that come back.`
      : `${ITEMS.clay.title}: ${view.bag.clay}. One more comes back ${when(view.clay.next, "R")}, up to ${view.clay.most}.`;
  const sold = (item: ForSale) => `${ITEMS[item].title}: ${view.bag[item]} · ${whole(NUMBERS.prices[item])} Coins each`;
  const buy = (count: number) =>
    row(
      ...FOR_SALE.map((item) =>
        button(
          owner,
          `${count} ${count === 1 ? ITEMS[item].one.replace(/^an? /, "") : ITEMS[item].many} · ${whole(NUMBERS.prices[item] * count)}`,
          ["by", item, count],
          count === 1 ? 2 : 1,
          NUMBERS.prices[item] * count > coins,
        ),
      ),
    );
  return card({
    alone: true,
    fresh: true,
    colour: "#f5b95e",
    picture: null,
    parts: [
      text(...(head === null ? [] : [head]), "### Your bag", clay, ...FOR_SALE.map(sold), `Coins: **${whole(coins)}**`),
      buy(1),
      buy(5),
    ],
  });
}

export const boughtLine = (item: ForSale, count: number, paid: number): string =>
  `Bought ${count === 1 ? ITEMS[item].one : `${count} ${ITEMS[item].many}`} for ${whole(paid)} Coins.`;

// ---------- the party, one critter, the dex ----------

/** The party, and a select to change it: the party first, then the rest of the hollow by level, 25 at most. */
export function partyCard(
  owner: string,
  view: View,
  alone: boolean,
  head: string | null = null,
  look: Look = NO_LOOK,
): Card {
  const party = partyOf(view);
  const out = view.walk !== null && view.walk.home === null;
  return card({
    alone,
    colour: GREEN,
    picture: rowOf(party, SIX),
    parts: [
      text(
        ...(head === null ? [] : [head]),
        "### Your party",
        ...party.map(
          (c, k) =>
            `${k + 1}. **${called(c, alone)}** · level ${c.level}${c.toNext === null ? "" : ` · ${whole(c.toNext)} xp to level ${c.level + 1}`}`,
        ),
        `-# ${view.hollow.length} in your hollow.${
          out
            ? " The party is out on a walk."
            : party.length >= NUMBERS.party
              ? ` The party is full: take one out on its kind's page to put another in.`
              : " Pick who walks below: a kind, then its critters."
        }`,
        ratingLine(view.battles),
      ),
      // Every critter of the hollow is reachable: the kind first, then its critters newest first, a page at a time.
      ...(out
        ? []
        : pickerRows({
            hollow: view.hollow,
            look,
            picked: view.party,
            most: NUMBERS.party,
            what: "for your party",
            ids: {
              kind: idOf(owner, "pk"),
              critters: idOf(owner, "pt", look.kind ?? "", look.page),
              page: (to) => idOf(owner, "pp", look.kind ?? "", to),
            },
            label: (c) => `${called(c, alone)} · level ${c.level}${c.moonlit ? " · moonlit" : ""} · #${c.n}`,
          })),
    ],
  });
}

/** One critter: its picture, form, level, what it needs for the next, where and when it was met and by whom. */
export function critterCard(owner: string, c: Shown, by: string | null, alone: boolean): Card {
  const kind = speciesOf(c.species);
  const next = kind?.forms.find((f) => f.from > c.level);
  const met =
    c.met.place === "start"
      ? `Taken as a first critter ${when(c.met.at, "D")}.`
      : `Caught in ${placeName(c.met.place)} ${when(c.met.at, "D")}${by === null ? "" : ` by ${by}`}.`;
  return card({
    alone,
    colour: colourOf(c.species),
    picture: oneOf(c, c.moonlit ? "MOONLIT" : ""),
    parts: [
      text(
        alone && c.name !== undefined ? `### ${c.name.text}` : `### ${c.moonlit ? "MOONLIT " : ""}${c.form}`,
        `${alone && c.name !== undefined ? `${c.moonlit ? "A moonlit" : "A"} ${c.form}. ` : ""}Level ${c.level} · ${kind?.rarity ?? ""}.${c.toNext === null ? " As grown as it gets." : ` ${whole(c.toNext)} xp to level ${c.level + 1}.`}`,
        next === undefined ? null : `Becomes ${next.name} at level ${next.from}.`,
        met,
        kind === undefined ? null : `-# ${kind.is}`,
      ),
      row(button(owner, "Name", ["nm", c.n])),
    ],
  });
}

/** The modal a Name button opens: one box, the name it has now in it. */
export const nameModal = (owner: string, c: Shown) => ({
  type: 9,
  data: {
    custom_id: idOf(owner, "nn", c.n),
    title: `Name your ${c.form}`.slice(0, 45),
    components: [
      row({
        type: 4,
        custom_id: "name",
        label: "Its name (only you see it)",
        style: 1,
        required: false,
        max_length: NUMBERS.name,
        ...(c.name === undefined ? {} : { value: c.name.text }),
      }),
    ],
  },
});

export const namedCard = (c: Shown, name: string | null): Card =>
  card({
    alone: true,
    fresh: true,
    colour: colourOf(c.species),
    picture: null,
    parts: [
      text(
        name === null
          ? `Your ${c.form} has no name now.`
          : `Your ${c.form} is called **${name}** now. Only you see its name for now.`,
      ),
    ],
  });

/** Every species: caught drawn, seen as its outline, unseen blank, with the counts. */
export function dexCard(owner: string, view: View, alone: boolean): Card {
  const caught = SPECIES.filter((s) => view.caught.includes(s.id)).length;
  const seen = SPECIES.filter((s) => view.seen.includes(s.id)).length;
  return card({
    alone,
    colour: GREEN,
    picture: {
      kind: "dex",
      title: `Caught ${caught} · Seen ${seen} · Of ${SPECIES.length}`,
      tiles: SPECIES.map((s) => ({
        critter: drawn(s.id, 1, false),
        is: view.caught.includes(s.id) ? "caught" : view.seen.includes(s.id) ? "seen" : "unseen",
      })),
    },
    parts: [text(`### <@${owner}>'s dex`, `Caught ${caught} of ${SPECIES.length}. Seen ${seen}.`)],
  });
}

// ---------- matches ----------

/** Where a player stands in matches, said on `/party`. */
function ratingLine(b: View["battles"]): string {
  const record = `**Rating ${whole(b.rating)}** · won ${b.won} · lost ${b.lost} · drawn ${b.drawn}`;
  if (b.size === null) return `${record}. A match takes a party of 3 or more.`;
  return `${record}. ${b.paid.left} of ${b.paid.most} matches today still pay xp: \`/match\`.`;
}

const RESULT: Readonly<Record<MatchShown["result"], { readonly said: string; readonly colour: string }>> = {
  win: { said: "won against", colour: "#f5b95e" },
  loss: { said: "lost to", colour: "#b84d84" },
  draw: { said: "drew with", colour: "#a6a6a6" },
};
const FLIPPED: Readonly<Record<MatchShown["result"], MatchShown["result"]>> = {
  win: "loss",
  loss: "win",
  draw: "draw",
};
const sideOf = (name: string, result: MatchShown["result"], party: MatchShown["ours"]): Side => ({
  name,
  result,
  panels: party.map((c) => ({
    critter: drawn(c.species, c.level, c.moonlit),
    title: c.form,
    line: `level ${c.level}`,
  })),
});

/**
 * A match or a spar: both parties as they are (their own levels and forms; a critter's nickname is never kept with
 * a party), who won, and that it was fought level. A match says its rating change and xp; a spar that it moved
 * neither. `me` is the player's own name for the picture and the clip.
 *
 * Sent with the fight's clip, the card does not give the end away before the clip shows it: its colour is the game's,
 * and who won, the rating and the xp are said under a spoiler.
 */
export function matchCard(owner: string, me: string, m: MatchShown, b: View["battles"], alone: boolean): Card {
  const fair = `Fought level: every critter on both sides at level ${m.level}, whatever its own.`;
  const theirs = `${m.with.name}'s party`;
  const won = `<@${owner}> ${RESULT[m.result].said} ${theirs}!`;
  const rating =
    m.rating === null
      ? null
      : `Rating ${whole(m.rating.was)} → **${whole(m.rating.now)}** (${m.rating.now >= m.rating.was ? "+" : ""}${m.rating.now - m.rating.was}).`;
  const xp = m.rating !== null && m.xp > 0 ? `+${whole(m.xp)} xp to each of your party.` : null;
  const after =
    m.rating === null
      ? "A friendly fight: no rating and no xp."
      : m.xp > 0
        ? `${b.paid.left} of ${b.paid.most} matches today still pay xp.`
        : `No xp: today's ${b.paid.most} matches that pay xp are played.`;
  const again = row(
    m.kind === "match" ? button(owner, "Match again", ["mt"], 1) : button(owner, "Spar again", ["sp", m.with.id], 1),
  );
  const told = [rating, xp === null ? after : `${xp} ${after}`].filter((line) => line !== null);
  const hidden = [won, rating, xp].filter((line) => line !== null).join(" ");
  return card({
    alone,
    colour: RESULT[m.result].colour,
    picture: {
      kind: "versus",
      sides: [sideOf(me, m.result, m.ours), sideOf(m.with.name, FLIPPED[m.result], m.theirs)],
      line: `VS · all at level ${m.level}`,
    },
    parts: [text(`### ${won}`, fair, ...told), again],
    clip: {
      fight: {
        match: { at: m.at, seed: m.seed, level: m.level, result: m.result, ours: m.ours, theirs: m.theirs },
        names: [me, m.with.name],
      },
      colour: GREEN,
      parts: [text(`### <@${owner}>'s party against ${theirs}`, fair, `||${hidden}||`, after), again],
    },
  });
}
