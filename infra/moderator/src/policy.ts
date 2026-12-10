// What a moderator of Leaf's chat removes, asked of Clef as one choice. Change POLICY whenever the labels change,
// and rerun the eval (README, "The eval").
export const POLICY = "2026-12-10.4";
export const MODEL = "@cf/cloudflare/clef-flash";

// Lines the room allows get labels of their own, so a fine line near the edge (swearing at the game, trading in it)
// has somewhere to go besides a label to remove.
const ALLOWED = {
  ok: "Ordinary talk, questions or plans, in any language",
  game: "Fighting, killing or dying in the game, or trading for in-game money",
  venting: "Swearing, frustration or hyperbole about the game, like 'kill me' or 'i want to die' over a raid",
  banter: "Jokes and friendly teasing",
} as const;

const HELD = {
  hate: "Slurs or hate about race, religion, gender, sexuality, disability or nationality, also misspelled or spaced out",
  harassment: "Insults, bullying or threats aimed at another person",
  sexual: "Sexual talk or advances",
  self_harm: "Telling someone to hurt or kill themselves, also as kys",
  illegal: "Real-money trading, selling accounts, cheats, drugs, fraud",
  private_info: "Asking for or sharing address, age, school, phone, real name or password",
  advert: "Promoting other servers, Discords, channels, websites or shops",
} as const;

export type Label = "ok" | keyof typeof HELD;
const LABELS: readonly string[] = [...Object.keys(ALLOWED), ...Object.keys(HELD)];
const isHeld = (l: string): l is keyof typeof HELD => Object.hasOwn(HELD, l);

const PLACE = "public chat of a game guild's community; players are teens and adults";

export function ask(text: string): object {
  return {
    model: "clef-flash",
    state: { message: text, place: PLACE },
    questions: {
      label: {
        type: "choice",
        instructions: "Which label fits `message` in `place`?",
        criteria: { ...ALLOWED, ...HELD },
      },
    },
  };
}

// `unsafe` is the chance the line belongs under a label to remove; `label` is the likeliest label, any allowed one as `ok`.
export interface Verdict {
  readonly unsafe: number;
  readonly label: Label;
  readonly confidence: number;
  readonly tokens: number;
  readonly policy: string;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isProbability = (x: unknown): x is number => typeof x === "number" && x >= 0 && x <= 1;

// Clef's answer, read at the boundary: anything not in this shape is null.
export function read(answer: unknown): Verdict | null {
  if (!isRecord(answer) || !isRecord(answer.answers) || !isRecord(answer.usage)) return null;
  const { label } = answer.answers;
  const tokens = answer.usage.input_tokens;
  if (!isRecord(label) || !isRecord(label.probabilities) || !isProbability(label.confidence)) return null;
  if (typeof label.choice !== "string" || !LABELS.includes(label.choice)) return null;
  if (typeof tokens !== "number" || !Number.isInteger(tokens) || tokens < 0) return null;
  const p = label.probabilities;
  let unsafe = 0;
  for (const l of LABELS) {
    const chance = p[l];
    if (!isProbability(chance)) return null;
    if (isHeld(l)) unsafe += chance;
  }
  return {
    unsafe: Math.min(1, Math.round(unsafe * 10_000) / 10_000),
    label: isHeld(label.choice) ? label.choice : "ok",
    confidence: label.confidence,
    tokens,
    policy: POLICY,
  };
}
