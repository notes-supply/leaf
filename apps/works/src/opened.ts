export const opening: {
  firstFrame: number | null;
  nearIn: number | null;
  farMaps: number | null;
  countryMap: number | null;
} = { firstFrame: null, nearIn: null, farMaps: null, countryMap: null };

const ms = (at: number | null) => (at === null ? "pending" : `${Math.round(at)} ms`);

export function openingTimes(): string {
  return `yard ready ${ms(opening.nearIn)}; door open ${ms(opening.firstFrame)}; map ${opening.countryMap === null ? "not drawn" : "drawn " + ms(opening.countryMap)}`;
}
