import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const FOLDER = join(import.meta.dir, "..", "notes");
const BEFORE = join(import.meta.dir, "..", "src", "notes.json");

export interface Listed {
  readonly file: string;
  readonly note: unknown;
}

export function notesListed(): Listed[] {
  if (existsSync(BEFORE))
    stop(
      "apps/town/src/notes.json is back. Move your note into apps/town/notes/<id>.json: `bun apps/town/review/notes-move.ts` does it.",
    );
  return readdirSync(FOLDER)
    .filter((f) => f.endsWith(".json"))
    .toSorted()
    .map((f) => listed(f.slice(0, -".json".length), JSON.parse(readFileSync(join(FOLDER, f), "utf8"))));
}

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function listed(file: string, note: unknown): Listed {
  if (!ID.test(file)) stop(`apps/town/notes/${file}.json: a note's id is lower-case words joined by dashes.`);
  const id = typeof note === "object" && note !== null && "id" in note ? note.id : undefined;
  if (id !== file) stop(`apps/town/notes/${file}.json has the note ${String(id)}; name the file for its id.`);
  return { file, note };
}

function stop(why: string): never {
  console.error(why);
  throw new Error(why);
}
