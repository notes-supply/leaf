import { heard, noise, note, penta, type SoundKind, tone, type Voice } from "@sequoia-leaf/kit/sound.ts";

export const CRITTER_SOUND = { critters: "critters.critters", jars: "critters.jars" } as const;

const critters = (f: () => void): void => {
  if (heard(CRITTER_SOUND.critters)) f();
};
const jars = (f: () => void): void => {
  if (heard(CRITTER_SOUND.jars)) f();
};

/**
 * A match's sounds, sounded by `voice`: the page's Web Audio, or a Discord clip's sound track
 * (`apps/town/src/video/fight.ts`), as the Grove's are (`grovesound.ts`).
 */
export function fightSounds(voice: Voice, hears: (kind: string) => boolean = heard) {
  const aloud = (f: () => void): void => {
    if (hears(CRITTER_SOUND.critters)) f();
  };
  return {
    /** A blow landing in a match: a tap, and a thump for a hard one. */
    blow(hard: boolean): void {
      aloud(() => {
        voice.noise(0.04, hard ? 700 : 1500, { vol: hard ? 0.11 : 0.05, q: 2 });
        if (hard) voice.tone(140, 0.09, { vol: 0.12, type: "sine", slide: 0.6 });
      });
    },
    /** A critter making its own move. */
    move(): void {
      aloud(() => {
        voice.tone(note(7), 0.09, { vol: 0.07, type: "triangle", slide: 1.5 });
        voice.tone(note(14), 0.12, { vol: 0.06, type: "triangle", at: 0.07 });
      });
    },
    /** One going down. */
    down(): void {
      aloud(() => {
        voice.tone(420, 0.22, { vol: 0.09, type: "square", slide: 0.4 });
        voice.noise(0.08, 500, { vol: 0.06, at: 0.1 });
      });
    },
    /** A match over: up for a win, down for a loss, level for a draw. */
    matched(result: "win" | "loss" | "draw"): void {
      aloud(() => {
        const tune = result === "win" ? [0, 4, 7, 12] : result === "loss" ? [7, 3, 0] : [0, 0];
        tune.forEach((semi, i) =>
          voice.tone(note(semi + 7), i === tune.length - 1 ? 0.5 : 0.14, { vol: 0.11, type: "triangle", at: i * 0.11 }),
        );
      });
    },
  };
}
export type FightSounds = ReturnType<typeof fightSounds>;

export const crsfx = {
  ...fightSounds({ tone, noise }),
  /** A critter touched: a small voice, higher for a small one. */
  chirp(size: number): void {
    critters(() => {
      const base = 980 - Math.min(24, size) * 22;
      tone(base, 0.07, { vol: 0.08, type: "square", slide: 1.35 });
      tone(base * 1.25, 0.09, { vol: 0.06, type: "square", slide: 1.2, at: 0.08 });
    });
  },
  hop(): void {
    critters(() => tone(300, 0.08, { vol: 0.07, type: "sine", slide: 1.7 }));
  },
  /** A jar leaving the hand. */
  whoosh(): void {
    jars(() => noise(0.34, 700, { vol: 0.1, slide: 3.2, q: 0.9 }));
  },
  /** A jar taking a critter in. */
  gulp(): void {
    jars(() => {
      tone(880, 0.18, { vol: 0.1, type: "sine", slide: 0.35 });
      noise(0.12, 2600, { vol: 0.05, q: 2 });
    });
  },
  land(): void {
    jars(() => {
      tone(160, 0.1, { vol: 0.2, type: "sine", slide: 0.6 });
      noise(0.05, 900, { vol: 0.08 });
    });
  },
  /** A jar rocking with something in it: each rock a step higher. */
  rock(i: number): void {
    jars(() => {
      tone(note(-7 + i * 2), 0.07, { vol: 0.12, type: "square" });
      noise(0.04, 1800, { vol: 0.05, q: 4, at: 0.05 });
    });
  },
  seal(): void {
    jars(() => {
      noise(0.03, 3200, { vol: 0.12, q: 6 });
      tone(note(12), 0.12, { vol: 0.12, type: "square", at: 0.02 });
    });
  },
  caught(): void {
    jars(() => {
      for (const [i, semi] of [0, 4, 7].entries())
        tone(note(semi + 12), 0.16, { vol: 0.11, type: "square", at: 0.1 + i * 0.09 });
    });
  },
  /** A species caught for the first time: the same three notes, then up and held, with a second voice under. */
  fresh(): void {
    jars(() => {
      [0, 4, 7, 12, 16].forEach((semi, i) => {
        tone(note(semi + 12), i === 4 ? 0.7 : 0.15, { vol: 0.12, type: "square", at: 0.1 + i * 0.1 });
        tone(note(semi), i === 4 ? 0.7 : 0.15, { vol: 0.07, at: 0.1 + i * 0.1 });
      });
      for (let i = 0; i < 6; i++) tone(penta(8 + ((i * 3) % 5)), 0.2, { vol: 0.05, type: "sine", at: 0.7 + i * 0.07 });
    });
  },
  /** A moonlit one caught: bells, slow, and a long shine over them. */
  moonlit(): void {
    jars(() => {
      [0, 7, 12, 19, 24].forEach((semi, i) => {
        const f = note(semi + 5);
        tone(f, 1.6, { vol: 0.12, type: "sine", at: 0.15 + i * 0.22 });
        tone(f * 2.4, 0.9, { vol: 0.035, type: "sine", at: 0.15 + i * 0.22 });
      });
      for (let i = 0; i < 12; i++) tone(penta(9 + ((i * 2) % 7)), 0.3, { vol: 0.03, type: "sine", at: 1.3 + i * 0.11 });
    });
  },
  /** A jar burst from inside. */
  burst(): void {
    jars(() => {
      noise(0.16, 1500, { vol: 0.16, q: 0.8, slide: 0.5 });
      tone(420, 0.2, { vol: 0.1, type: "square", slide: 0.5 });
    });
  },
  /** One that got away, going. */
  away(): void {
    critters(() => {
      for (let i = 0; i < 4; i++) tone(700 + i * 90, 0.05, { vol: 0.05, type: "square", at: i * 0.07 });
    });
  },
  /** A critter changing form: a rise in steps, then the new one's note. */
  change(): void {
    critters(() => {
      for (let i = 0; i < 9; i++) tone(penta(i), 0.12, { vol: 0.08, type: "triangle", at: i * 0.13 });
    });
  },
  changed(): void {
    critters(() => {
      [0, 7, 12, 16].forEach((semi, i) =>
        tone(note(semi + 7), i === 3 ? 0.8 : 0.18, { vol: 0.12, type: "square", at: i * 0.11 }),
      );
      noise(0.4, 5200, { vol: 0.05, q: 2, slide: 0.6 });
    });
  },
  /** The first critter chosen. */
  chosen(): void {
    critters(() => {
      [0, 4, 7, 12].forEach((semi, i) =>
        tone(note(semi + 7), i === 3 ? 0.6 : 0.14, { vol: 0.11, type: "triangle", at: i * 0.1 }),
      );
    });
  },
  setOff(): void {
    critters(() => {
      for (let i = 0; i < 3; i++) noise(0.05, 800 + i * 120, { vol: 0.05, q: 2, at: i * 0.12 });
      tone(note(7), 0.2, { vol: 0.08, type: "triangle", at: 0.3 });
    });
  },
};

export const CRITTER_SOUNDS: readonly SoundKind[] = [
  { id: CRITTER_SOUND.critters, name: "Critters", sample: () => crsfx.chirp(12) },
  { id: CRITTER_SOUND.jars, name: "Jars and catches", sample: () => crsfx.caught() },
];
