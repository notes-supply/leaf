/**
 * The page has one set of rules, but one yard at a time to build in. Each part of the page
 * joins here as it opens. The same setup runs immediately and on every change of yard.
 * Hold anything that must end with the old yard on the scope passed to the setup.
 */
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";

type Setup = (life: Scope) => void;

class ActiveYard {
  readonly #parts = new Set<Setup>();
  #life = scope();
  #site: number | null = null;
  #request = 0;
  #leaving = false;

  get leaving(): boolean {
    return this.#leaving;
  }

  depart(): void {
    this.cancelRequest();
    this.#leaving = true;
  }

  resume(): void {
    this.#leaving = false;
  }

  get site(): number | null {
    return this.#site;
  }

  use(setup: Setup): void {
    this.#parts.add(setup);
    setup(this.#life);
  }

  /** A later destination wins even if its art is ready first. */
  request(): () => boolean {
    const turn = ++this.#request;
    return () => this.#request === turn;
  }

  cancelRequest(): void {
    this.#request++;
  }

  enter(site: number | null): void {
    this.cancelRequest();
    this.resume();
    this.#life.close();
    this.#site = site;
    this.#life = scope();
    for (const setup of this.#parts) setup(this.#life);
  }
}

export const activeYard = new ActiveYard();
