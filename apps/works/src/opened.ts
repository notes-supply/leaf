/**
 * The page's opening as it went, on the page's clock (milliseconds since it began): its first frame,
 * the first frame the near view's land and ground were all in, and when the far maps were asked for;
 * none until then. Read by a review page (`works.view().opening`), and by nothing of the page's own.
 */
export const opening: {
  firstFrame: number | null;
  nearIn: number | null;
  farMaps: number | null;
  countryMap: number | null;
} = { firstFrame: null, nearIn: null, farMaps: null, countryMap: null };
