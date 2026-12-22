import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const { instance } = await WebAssembly.instantiate(readFileSync(join(root, "web/src/rules.wasm")));
const w = instance.exports;
const q = new TextEncoder().encode(JSON.stringify({ ask: "prints", n: 72 }));
const at = w.room(q.length);
new Uint8Array(w.memory.buffer, at, q.length).set(q);
const n = w.ask();
const page = new TextDecoder().decode(new Uint8Array(w.memory.buffer, w.text(), n));
const native = execFileSync(join(root, "target/quick/lab"), ["prints"], { encoding: "utf8" }).trim();
if (page !== native) {
  console.error("The page and the native build disagree about a fight");
  process.exit(1);
}
console.log("72 fights end the same in the page and natively");
