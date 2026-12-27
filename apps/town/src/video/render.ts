/**
 * A roll's video, drawn by the Grove's own ceremony (`grovepicture.ts`) and sounded by its own beats
 * (`grovesound.ts`), off the page: its clips kept as MP4 files the first time they are needed, then joined
 * (`mp4.ts`) with the one picture only this roll shows, the card.
 */
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, utimesSync } from "node:fs";
import { join as joinPath } from "node:path";

import { isPersonId, rigOf } from "@sequoia-leaf/figures/sprites.ts";
import { bake, type Body, lookFor, paintSkin } from "@sequoia-leaf/kit/skin.ts";
import { openBanners, type PullsNote, RARITIES } from "@sequoia-leaf/pulls";
import { type BannerPerson, facesOn, type Named, personOf } from "@sequoia-leaf/pulls/wire.ts";
import { BANNERS } from "@sequoia-leaf/raid/content/banners.ts";
import { catalogAt, figureOf } from "@sequoia-leaf/raid/content/catalog.ts";
import { eraAt } from "@sequoia-leaf/raid/content/releases.ts";

import { makeCampArt } from "../campart.ts";
import { FINISH, makeGroveDrawing, type Show, type Shown, TELL, tonesOf, worth } from "../grovepicture.ts";
import { beats } from "../grovesound.ts";
import { clearing, EVERGREEN, revealOf, type Showing, showings, tierOf, timeline } from "../pulls.ts";
import { makeSpritesSliced } from "../sprites.ts";
import { pixelsOf, pngTwice, sheetOf } from "./canvas.ts";
import { drawCritters, type Picture } from "./critters.ts";
import { type FightAsk, filmFight } from "./fight.ts";
import { type Clip as Kept, join, type Part, readClip } from "./mp4.ts";
import { CARD_HOLD, type Clip, clipsOf, drawnAs, fileOf, FPS, H, shownOrder, W } from "./plan.ts";
import { drawRates, isRates, type RatesPicture } from "./rates.ts";
import { makeSynth, pcm16, RATE } from "./synth.ts";

/** A roll, as Leaf asks for its video: when and where it was pulled, who stands for the pool's banner, and what came out. */
export interface Roll {
  readonly at: number;
  readonly pool: string;
  readonly people: readonly BannerPerson[];
  readonly skins: Readonly<Record<string, string>>;
  readonly notes: readonly PullsNote[];
}

/** The sound before each clip's own: one AAC packet, so every join falls where both sides are quiet. */
const LEAD = 1024;

/**
 * The encoding of every clip and card, the same for all so they join: H.264 High at 720p, twice the stage's pixels
 * and none smoothed, with BT.709 colour said, and AAC sound. Measured on 10 Dec 2026: CRF 29 keeps the pixel art and
 * its words sharp, and a 10-pull with a top prize under 1.5 MB.
 */
const PICTURES = [
  "-threads",
  "1",
  "-filter_threads",
  "1",
  "-vf",
  `scale=${W * 2}:${H * 2}:flags=neighbor:out_color_matrix=bt709:out_range=tv`,
  "-c:v",
  "libx264",
  "-preset",
  "veryfast",
  "-tune",
  "animation",
  "-crf",
  "29",
  "-profile:v",
  "high",
  "-level:v",
  "4.0",
  "-pix_fmt",
  "yuv420p",
  "-colorspace",
  "bt709",
  "-color_primaries",
  "bt709",
  "-color_trc",
  "bt709",
  "-color_range",
  "tv",
  "-x264-params",
  "keyint=600:min-keyint=600:scenecut=0",
];
const SOUND = ["-c:a", "aac", "-b:a", "48k"];

const showOf = (list: readonly Shown[], tell: number): Show => {
  const line = timeline(
    list.map((p) => tierOf(p.note.rarity)),
    tell,
  );
  const rarest = list.reduce((best, p, k) => (worth(p) >= worth(list[best] ?? p) ? k : best), 0);
  return { ...line, list, best: list[rarest]?.finish ?? "leaf", rarest };
};

/** The show's sounds from `from` to `to` seconds, after `LEAD` samples of quiet, with quiet after. */
const soundOf = (show: Show, from: number, to: number): Float32Array => {
  const synth = makeSynth(to + 4);
  for (const [at, sound] of beats(show, synth)) {
    synth.at(at);
    sound();
  }
  const a = Math.round(from * RATE);
  const b = Math.round(to * RATE);
  const out = new Float32Array(LEAD + (b - a) + 2 * LEAD);
  out.set(synth.samples.subarray(a, b), LEAD);
  return out;
};

export interface Renderer {
  readonly video: (roll: Roll) => Promise<Uint8Array>;
  readonly still: (roll: Roll) => Promise<Uint8Array>;
  /**
   * A picture of critters (`critters.ts`) or of the rate card (`rates.ts`), drawn the first time it is asked for and
   * kept as a PNG by what it shows.
   */
  readonly picture: (picture: Picture | RatesPicture) => Promise<Uint8Array>;
  /** A match's clip (`fight.ts`), made each time: no two fights are alike. */
  readonly fight: (ask: FightAsk) => Promise<Uint8Array>;
}

/** Pictures for the encoder, one each time it asks: RGBA, `W` by `H`, and null after the last. */
type Pictures = () => Promise<Uint8Array | null> | Uint8Array | null;

/** Encodes `pictures` and `sound` (either may be missing) into an MP4 at `file`, as every clip is encoded. */
async function encode(file: string, pictures: Pictures | null, sound: Float32Array | null) {
  const pcm = `${file}.pcm`;
  const args = ["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-threads", "1"];
  if (pictures) args.push("-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "pipe:0");
  if (sound) {
    await Bun.write(pcm, pcm16(sound));
    args.push("-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", pcm);
  }
  if (pictures) args.push(...PICTURES);
  if (sound) args.push(...SOUND);
  args.push("-write_btrt", "0", "-f", "mp4", `${file}.part`);
  // Each picture drawn as ffmpeg asks for it, so no more than one waits in memory.
  const stream = new ReadableStream<Uint8Array>({
    async pull(into) {
      const next = pictures === null ? null : await pictures();
      if (next === null) into.close();
      else into.enqueue(next);
    },
  });
  const ff = Bun.spawn(args, { stdin: pictures ? stream : "ignore", stderr: "pipe" });
  try {
    const code = await ff.exited;
    if (code !== 0) throw new Error(`ffmpeg failed: ${(await new Response(ff.stderr).text()).slice(0, 400)}`);
    await Bun.write(file, Bun.file(`${file}.part`));
  } finally {
    rmSync(pcm, { force: true });
    rmSync(`${file}.part`, { force: true });
  }
}

/**
 * The renderer: clips kept in `kept` for drawings of version `art` (other versions' clips are let go), at most
 * `most` bytes of them (the least lately used let go first), and its scratch files in `scratch`.
 */
export async function makeRenderer(dirs: {
  readonly kept: string;
  readonly scratch: string;
  readonly art: string;
  readonly most: number;
}): Promise<Renderer> {
  const kept = joinPath(dirs.kept, dirs.art);
  mkdirSync(kept, { recursive: true });
  mkdirSync(dirs.scratch, { recursive: true });
  if (existsSync(dirs.kept))
    for (const other of readdirSync(dirs.kept))
      if (other !== dirs.art) rmSync(joinPath(dirs.kept, other), { recursive: true, force: true });

  const sprites = await makeSpritesSliced(async () => {});
  const art = makeCampArt(sprites);
  // What the drawing shows of the Grove is the roll's being drawn.
  const now = { roll: null as Roll | null, faces: new Map<string, Body>() };
  const view = () => ({ open: openBanners(now.roll?.at ?? 0), era: eraAt(now.roll?.at ?? 0) });
  const people = (): readonly BannerPerson[] => now.roll?.people ?? [];
  const banner = (): Showing | null => showings(view(), people(), BANNERS).find((b) => b.id === now.roll?.pool) ?? null;
  const faceOf = (who: Named): Body | null => now.faces.get(drawnAs(who, now.roll?.skins ?? {})) ?? null;
  async function meet(roll: Roll): Promise<void> {
    const prizes = roll.notes.map((n) => n.prize);
    const fresh = facesOn(roll.pool, prizes, roll.people).filter((who) => !now.faces.has(drawnAs(who, roll.skins)));
    const sheets = await Promise.all(
      fresh.map((who) => {
        const png = roll.skins[who.id];
        return png === undefined ? paintSkin(lookFor(who.name)) : sheetOf(Buffer.from(png, "base64"));
      }),
    );
    for (const [i, who] of fresh.entries()) {
      const sheet = sheets[i];
      if (sheet) now.faces.set(drawnAs(who, roll.skins), bake(sheet));
    }
  }
  const drawing = makeGroveDrawing(sprites, art, {
    person: (id) => {
      const who = now.roll?.people.find((p) => p.id === id)?.headliner ?? undefined;
      const body = who === undefined ? null : faceOf(who);
      return who === undefined || body === null ? null : { id: who.id, body };
    },
    cast: () =>
      (people().find((b) => b.id === now.roll?.pool)?.cast ?? []).flatMap((who) => {
        const body = faceOf(who);
        return body === null ? [] : [{ as: drawnAs(who, now.roll?.skins ?? {}), body }];
      }),
    pool: () => now.roll?.pool ?? "grove",
    banner,
    poolName: () => banner()?.title ?? EVERGREEN,
    treants: () => clearing(view(), banner()),
  });
  drawing.stage(false, 0, 0);

  const shownOf = (note: PullsNote): Shown => {
    const roll = now.roll;
    const cat = catalogAt(eraAt(roll?.at ?? 0));
    const who = personOf(note.prize, people());
    const figure = figureOf(note.prize);
    const unnamed = isPersonId(figure) ? rigOf(figure) : null;
    return {
      note,
      says: revealOf(cat, note, people()),
      finish: FINISH[tierOf(note.rarity)],
      tones: tonesOf(RARITIES[note.rarity].colour),
      pic: drawing.picture(note.prize),
      body: who === null ? unnamed : faceOf(who),
    };
  };

  let made = 0;
  /** The Grove's drawing's `frames` pictures, each painted by `paint`. */
  const painted = (frames: number, paint: (f: number) => void): Pictures => {
    let f = 0;
    return () => {
      if (f >= frames) return null;
      paint(f++);
      return pixelsOf(drawing.whole);
    };
  };
  const prune = (): void => {
    const files = readdirSync(kept).map((name) => {
      const at = joinPath(kept, name);
      const st = statSync(at);
      return { at, size: st.size, used: st.mtimeMs };
    });
    let total = files.reduce((sum, f) => sum + f.size, 0);
    for (const f of files.toSorted((a, b) => a.used - b.used)) {
      if (total <= dirs.most) break;
      rmSync(f.at, { force: true });
      total -= f.size;
    }
  };

  /** A kept clip: read from its file, or drawn, encoded and kept the first time it is needed. */
  async function keptClip(
    key: string,
    frames: number,
    paint: ((f: number) => void) | null,
    sound: () => Float32Array,
  ): Promise<Kept> {
    const file = joinPath(kept, fileOf(key));
    if (existsSync(file)) {
      const used = new Date();
      utimesSync(file, used, used);
    } else {
      await encode(file, paint === null ? null : painted(frames, paint), sound());
      if (++made % 50 === 0) prune();
    }
    return readClip(new Uint8Array(await Bun.file(file).arrayBuffer()));
  }

  const begin = async (roll: Roll) => {
    await meet(roll);
    drawing.forget();
    now.roll = roll;
    const pooled = {
      pool: roll.pool,
      people: roll.people,
      skins: roll.skins,
      era: eraAt(roll.at),
    };
    const list = shownOrder(roll.notes).map(shownOf);
    return { pooled, list, show: showOf(list, TELL) };
  };

  /** The part of a roll's video one clip makes. */
  async function partOf(clip: Clip, roll: Awaited<ReturnType<typeof begin>>): Promise<Part | null> {
    const { show, list } = roll;
    if (clip.kind === "tell") {
      const c = await keptClip(
        clip.key,
        Math.round(TELL * FPS),
        (f) => drawing.draw(show, f / FPS, 0, 0),
        () => soundOf(show, 0, TELL),
      );
      return c.video && { video: c.video, sound: c.sound };
    }
    if (clip.kind === "reveal") {
      const one = showOf([shownOf(clip.note)], 0);
      const c = await keptClip(
        clip.key,
        Math.round(one.end * FPS),
        (f) => drawing.draw(one, f / FPS, 0, 0),
        () => soundOf(one, 0, one.end),
      );
      return c.video && { video: c.video, sound: c.sound };
    }
    // The card's sound is the page's after the last reveal, the same for every roll of as many prizes.
    const sound = await keptClip(`card|${dirs.art}|${list.length > 1 ? "many" : "one"}`, 0, null, () =>
      soundOf(show, show.end, show.end + CARD_HOLD),
    );
    const file = joinPath(dirs.scratch, `card-${crypto.randomUUID()}.mp4`);
    try {
      await encode(
        file,
        painted(1, () => drawing.card(show)),
        null,
      );
      const card = readClip(new Uint8Array(await Bun.file(file).arrayBuffer()));
      return card.video && { video: card.video, sound: sound.sound, hold: CARD_HOLD };
    } finally {
      rmSync(file, { force: true });
    }
  }

  return {
    async video(asked) {
      const roll = await begin(asked);
      const clips = clipsOf({ ...roll.pooled, notes: asked.notes }, dirs.art);
      // One clip after another, so a roll never takes more than the one core it is given.
      const parts = await clips.reduce<Promise<Part[]>>(
        (before, clip) =>
          before.then(async (done) => [...done, ...[await partOf(clip, roll)].filter((p) => p !== null)]),
        Promise.resolve([]),
      );
      return join(parts);
    },
    async still(roll) {
      const { show } = await begin(roll);
      drawing.card(show);
      return pngTwice(drawing.whole);
    },
    async picture(picture) {
      const file = joinPath(kept, fileOf(`picture|${dirs.art}|${JSON.stringify(picture)}`, "png"));
      if (existsSync(file)) {
        const used = new Date();
        utimesSync(file, used, used);
        return new Uint8Array(await Bun.file(file).arrayBuffer());
      }
      const bytes = pngTwice(isRates(picture) ? drawRates(picture) : drawCritters(picture));
      await Bun.write(file, bytes);
      if (++made % 50 === 0) prune();
      return bytes;
    },
    async fight(ask) {
      // Its pictures and its sound are encoded apart, the sound once the last picture is drawn, and joined as a
      // roll's card is (`partOf`).
      const film = await filmFight(sprites, ask, FPS);
      const file = joinPath(dirs.scratch, `fight-${crypto.randomUUID()}`);
      try {
        await encode(`${file}.mp4`, () => film.next(), null);
        await encode(`${file}-sound.mp4`, null, film.sound());
        const { video } = readClip(new Uint8Array(await Bun.file(`${file}.mp4`).arrayBuffer()));
        const { sound } = readClip(new Uint8Array(await Bun.file(`${file}-sound.mp4`).arrayBuffer()));
        if (video === null) throw new Error("The fight's clip has no pictures");
        return join([{ video, sound }]);
      } finally {
        rmSync(`${file}.mp4`, { force: true });
        rmSync(`${file}-sound.mp4`, { force: true });
      }
    },
  };
}
