export const DISCORD_PARAMS = [
  "frame_id",
  "instance_id",
  "platform",
  "guild_id",
  "channel_id",
  "location_id",
  "launch_id",
  "referrer_id",
  "custom_id",
  "mobile_app_version",
] as const;

export interface Launch {
  readonly instance: string;
  readonly params: readonly (readonly [string, string])[];
}

const isDiscords = (key: string): boolean => DISCORD_PARAMS.some((p) => p === key);

export function launchOf(search: string): Launch | null {
  const query = new URLSearchParams(search);
  const instance = query.get("instance_id") ?? "";
  if (instance === "" || (query.get("frame_id") ?? "") === "") return null;
  return { instance, params: [...query].filter(([key]) => isDiscords(key)) };
}

export const LAUNCH: Launch | null = typeof location === "undefined" ? null : launchOf(location.search);

export const inCall = (): boolean => LAUNCH !== null;

export const platformOf = (launch: Launch | null): string | null =>
  launch?.params.find(([key]) => key === "platform")?.[1] ?? null;

export function withLaunch(url: string, from: string, launch: Launch | null = LAUNCH): string {
  if (launch === null) return url;
  const at = new URL(url, from);
  if (at.origin !== new URL(from).origin) return url;
  for (const key of DISCORD_PARAMS) at.searchParams.delete(key);
  for (const [key, value] of launch.params) at.searchParams.append(key, value);
  return at.href;
}
