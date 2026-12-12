/** The cat and the lesson taking turns, on the tour page of each side of pair.ts --guide. */
import { encode } from "@sequoia-leaf/factory";
import { junctions } from "@sequoia-leaf/factory/test/yards.ts";

import { paperBubbles } from "../../../packages/kit/review/speech.ts";
import type { View } from "./pair.ts";

const sizes = [
  { w: 1920, h: 1080, ratio: 1 },
  { w: 510, h: 780, ratio: 1 },
  { w: 390, h: 844, ratio: 3 },
];
const route = `(() => {
  if (works.where('loading').length) return;
  const [dx, y] = works.state().land.depot;
  const x = dx + 4;
  if (!works.build('loading', x, y, 0)) throw new Error('no loading dock');
  const why = works.act({do:'send', town:0, x, y});
  if (why) throw new Error(why);
})()`;
const shut = ["key", "Escape"];
const pause = ["wait", 600];
// Leave the first yard before replacing it. The new one needs placing on its site's land too.
const stage = (game: string, ...ops: unknown[]): unknown[] => [
  "eval",
  `fetch('/test/play/${game}', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(${JSON.stringify({ stage: ops })}) }).then(r => r.json())`,
];
const press = (selector: string, finger: boolean): unknown[] => {
  const at = `(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2}; })()`;
  return finger ? [["finger", "down", at], ["wait", 60], ["finger", "up", at], pause] : [["click", selector], pause];
};

export function guideViews(): View[] {
  const views: View[] = [];
  for (const size of sizes) {
    const finger = size.ratio > 1;
    const cat = press("#cat", finger);
    const add = (name: string, what: string, acts: unknown[], mine = false): void => {
      views.push({ ...size, name: `${size.w}-${name}`, what, acts, ...(mine ? { mine: true } : {}) });
    };
    add("1-list", "First hello", [
      // Start each device in the yard. Let the game place the cat on a first visit's toolbar.
      ...(views.length
        ? [
            ["eval", "location.href = '/play/fresh-device'"],
            ["wait", 1500],
            ["eval", "(localStorage.clear(), sessionStorage.clear(), location.href = '/play/works-tour/tour.html')"],
            ["wait", 4000],
          ]
        : []),
      ["eval", route],
      ["wait", 1000],
      ["eval", `(works.finger(${finger}), works.taught(['study','short','board','tier','select','starved']))`],
      pause,
      ...cat,
    ]);
    add("2-carts", "Get more carts?", press("#catsay .cat-body button", finger));
    add("3-tool", "Study on the toolbar", [
      shut,
      ["eval", "works.taught(['board','tier','short','starved'])"],
      pause,
      ["eval", "document.querySelector('#coach:not([hidden])').innerText"],
    ]);
    add("4-together", "Asking while the lesson is up", cat);
    if (!finger) add("keys", "Tab to the next question", [["key", "Tab"], pause], true);
    add(
      "map",
      "Asking on the map",
      [
        shut,
        pause,
        ["eval", "document.querySelector('#coach:not([hidden])').innerText"],
        ...cat,
        ...press("#catsay .cat-body button", finger),
        ...press("#catsay .cat-foot button", finger),
        ["eval", "document.querySelector('.cat-lit').textContent"],
        shut,
        pause,
        ["key", "n"],
        ["wait", 2500],
        ...cat,
      ],
      true,
    );
  }
  for (const [i, size] of sizes.entries()) {
    views.push({
      ...size,
      name: `${size.w}-5-card`,
      what: "Putting a splitter's way first",
      acts: [
        ...(i
          ? [["eval", "works.close()"], pause]
          : [
              ["eval", "location.href = '/play/fresh-device'"],
              ["wait", 1500],
              ["eval", "(localStorage.clear(), sessionStorage.clear())"],
              stage("world", { home: null }),
              stage("works", { text: encode(junctions()) }),
              stage("world", { home: { town: 0 } }),
              ["eval", "location.href = '/play/works-tour/tour.html'"],
              ["wait", 4000],
            ]),
        [
          "eval",
          `(() => { works.close(); works.taught([]); works.finger(${size.ratio > 1}); const b = works.where('splitter')[0]; works.look(b.x,b.y); return works.card(b.x,b.y); })()`,
        ],
        ["wait", 1200],
        ["eval", "document.querySelector('#coach.on-card:not([hidden])').innerText"],
      ],
    });
  }
  return [...views, ...paperBubbles];
}
