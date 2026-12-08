export const RULE_IDS = ["stumps", "narrow", "long", "fog", "dusk", "elbow"] as const;
export type RuleId = (typeof RULE_IDS)[number];
export const isRuleId = (v: unknown): v is RuleId => RULE_IDS.some((id) => id === v);

export const WILDS = {
  first: 4,
  wing: 5,
  offers: 2,
  stumps: 3,
  narrow: [0, 6],
  fog: 2,
  dusk: 12,
  elbow: 30,
} as const;
