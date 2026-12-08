import { type Leaf, MAX_LEAF } from "./leaf.ts";
import type { PlayerId } from "./player.ts";
import { whole } from "./say.ts";

export const EARN_SOURCES = ["raid", "war", "quest", "achievement", "level", "event", "staff"] as const;
export type EarnSource = (typeof EARN_SOURCES)[number];

export const SPEND_SINKS = ["shop", "reroll", "request"] as const;
export type SpendSink = (typeof SPEND_SINKS)[number];

// Each request is named in the ledger as it is here.
export const REQUESTS = { tome: "Tome request", aspect: "Aspect request", le: "LE payout" } as const;
export type RequestKind = keyof typeof REQUESTS;
export const REQUEST_KINDS = ["tome", "aspect", "le"] as const satisfies readonly RequestKind[];

export interface LeRate {
  readonly leafPerLe: number;
  readonly minimum: number;
}

export const leRateText = ({ leafPerLe, minimum }: LeRate): string =>
  `${whole(leafPerLe)} Leaf for 1 LE, at least ${whole(minimum)} LE.`;

export const leTooDear = (amount: number, { leafPerLe }: LeRate, balance: number): string =>
  `${whole(amount)} LE costs ${whole(amount * leafPerLe)} Leaf. You have ${whole(balance)}.`;

export const leTooFew = ({ minimum }: LeRate): string => `Ask for at least ${whole(minimum)} LE, in whole LE.`;

export type EntryOrigin = EarnSource | SpendSink;

export const ENTRY_KINDS = ["earn", "spend", "reversal"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export function isEntryKind(value: string): value is EntryKind {
  return ENTRY_KINDS.some((kind) => kind === value);
}

export function isEntryOrigin(value: string): value is EntryOrigin {
  return EARN_SOURCES.some((source) => source === value) || SPEND_SINKS.some((sink) => sink === value);
}

// One immutable row of the ledger.
export interface LedgerEntry {
  readonly id: number;
  readonly playerId: PlayerId;
  readonly kind: EntryKind;
  readonly balanceDelta: number;
  // Signed change to XP, which drives SEQ level and never drops when Leaf is spent.
  readonly xpDelta: number;
  readonly origin: EntryOrigin;
  readonly idempotencyKey: string;
  readonly reversesId: number | null;
  readonly actor: string | null;
  readonly memo: string | null;
  readonly createdAt: number;
}

export interface Account {
  readonly playerId: PlayerId;
  readonly balance: number;
  readonly xp: number;
}

interface PostingBase {
  readonly playerId: PlayerId;
  readonly idempotencyKey: string;
  readonly actor?: string;
  readonly memo?: string;
}

export type Posting =
  | (PostingBase & {
      readonly kind: "earn";
      readonly amount: Leaf;
      readonly source: EarnSource;
      readonly xp?: number;
    })
  | (PostingBase & { readonly kind: "spend"; readonly amount: Leaf; readonly sink: SpendSink })
  | (PostingBase & { readonly kind: "reversal"; readonly reverses: LedgerEntry });

export type EntryDraft = Omit<LedgerEntry, "id" | "createdAt">;

export class InvalidPostingError extends Error {
  override readonly name = "InvalidPostingError";
}

export function draftEntry(posting: Posting): EntryDraft {
  const base = {
    playerId: posting.playerId,
    idempotencyKey: posting.idempotencyKey,
    actor: posting.actor ?? null,
    memo: posting.memo ?? null,
  };
  switch (posting.kind) {
    case "earn": {
      const xp = posting.xp ?? posting.amount;
      if (!Number.isInteger(xp) || xp < 0 || xp > MAX_LEAF) {
        throw new InvalidPostingError(`XP must be a whole number from 0 to ${MAX_LEAF}, got ${xp}`);
      }
      return {
        ...base,
        kind: "earn",
        balanceDelta: posting.amount,
        xpDelta: xp,
        origin: posting.source,
        reversesId: null,
      };
    }
    case "spend":
      return {
        ...base,
        kind: "spend",
        balanceDelta: 0 - posting.amount,
        xpDelta: 0,
        origin: posting.sink,
        reversesId: null,
      };
    case "reversal": {
      const original = posting.reverses;
      if (original.kind === "reversal") {
        throw new InvalidPostingError("A reversal cannot be reversed; post a new earn or spend instead");
      }
      if (original.playerId !== posting.playerId) {
        throw new InvalidPostingError("A reversal must belong to the same player as the entry it reverses");
      }
      return {
        ...base,
        kind: "reversal",
        balanceDelta: 0 - original.balanceDelta,
        xpDelta: 0 - original.xpDelta,
        origin: original.origin,
        reversesId: original.id,
      };
    }
  }
}

export function sameDraft(a: EntryDraft, b: EntryDraft): boolean {
  return (
    a.playerId === b.playerId &&
    a.kind === b.kind &&
    a.balanceDelta === b.balanceDelta &&
    a.xpDelta === b.xpDelta &&
    a.origin === b.origin &&
    a.idempotencyKey === b.idempotencyKey &&
    a.reversesId === b.reversesId
  );
}
