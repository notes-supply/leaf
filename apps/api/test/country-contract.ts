/**
 * A town's sites' lands in the game's contract (`game-contract.test.ts`), from the real route on a Leaf
 * with the country open on the test country: coming while the capital's sites are worked out, then
 * each site's land once the natural lands are made. The page reads these (`stills/free.test.ts`).
 */
import { testSites } from "./country-sites.ts";
import { fakeBackend, testLeaf } from "./support.ts";

/** One call as the contract keeps it. */
interface Exchange {
  readonly request: { readonly method: string; readonly path: string };
  readonly status: number;
  readonly body: unknown;
}

/** Whether every site of a list answer names its land. */
const allNamed = (body: unknown): boolean => {
  const sites =
    typeof body === "object" && body !== null ? Object.getOwnPropertyDescriptor(body, "sites")?.value : null;
  return (
    Array.isArray(sites) &&
    sites.length > 0 &&
    sites.every((s: unknown) => typeof s === "object" && s !== null && "land" in s && typeof s.land === "string")
  );
};

/** The capital's list asked until it names every land (a minute at most), each answer as the page gets it. */
export async function countryExchanges(now: number, record: (name: string, exchange: Exchange) => void): Promise<void> {
  const leaf = testLeaf({ now }, fakeBackend({}).fetcher, { countryOpen: true }, { sites: testSites });
  const app = leaf.app();
  const path = "/v1/game/country/towns/0/lands";
  const ask = async (): Promise<Exchange> => {
    const res = await app.request(path);
    return { request: { method: "GET", path }, status: res.status, body: await res.json() };
  };
  try {
    record("GET /v1/game/country/towns/{town}/lands, coming", await ask());
    for (let k = 0; k < 3000; k++) {
      // oxlint-disable-next-line no-await-in-loop -- asked again only once answered, as the page does
      const answer = await ask();
      if (answer.status === 200 && allNamed(answer.body)) {
        record("GET /v1/game/country/towns/{town}/lands", answer);
        return;
      }
      // oxlint-disable-next-line no-await-in-loop -- the sites' thread works meanwhile
      await Bun.sleep(20);
    }
    throw new Error("The capital's lands were never all named");
  } finally {
    await app.dispose();
    await leaf.dispose();
  }
}
