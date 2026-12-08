declare const playerIdBrand: unique symbol;

declare const minecraftIdBrand: unique symbol;

// Which Minecraft and Discord accounts sign in as a player is Leaf's `logins` table: names are attributes, never keys.
export type PlayerId = string & { readonly [playerIdBrand]: true };

export type MinecraftId = string & { readonly [minecraftIdBrand]: true };

const DASHED = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UNDASHED = /^[0-9a-f]{32}$/;

function isCanonical(value: string): value is PlayerId {
  return DASHED.test(value);
}

function isMinecraft(value: string): value is MinecraftId {
  return DASHED.test(value);
}

function canonical(input: string): string | undefined {
  const value = input.toLowerCase();
  if (DASHED.test(value)) {
    return value;
  }
  if (UNDASHED.test(value)) {
    return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
  }
  return undefined;
}

export function parsePlayerId(input: string): PlayerId | undefined {
  const value = canonical(input);
  return value !== undefined && isCanonical(value) ? value : undefined;
}

export function parseMinecraftId(input: string): MinecraftId | undefined {
  const value = canonical(input);
  return value !== undefined && isMinecraft(value) ? value : undefined;
}

export function ownPlayer(account: MinecraftId): PlayerId {
  return playerId(account);
}

export function playerId(input: string): PlayerId {
  const parsed = parsePlayerId(input);
  if (parsed === undefined) {
    throw new TypeError(`Not a UUID: ${input}`);
  }
  return parsed;
}

export function minecraftId(input: string): MinecraftId {
  const parsed = parseMinecraftId(input);
  if (parsed === undefined) {
    throw new TypeError(`Not a Minecraft UUID: ${input}`);
  }
  return parsed;
}
