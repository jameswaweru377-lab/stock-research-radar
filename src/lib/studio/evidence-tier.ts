/** Evidence tiers from the Evidence-Weighted Opportunity Model plan: how well a number is supported. */
export type EvidenceTier = "Validated" | "Literature-supported" | "Exploratory";

/**
 * The research-priority rubric weights were chosen by hand and have not passed an out-of-sample
 * test, so it is Exploratory. Promote it only when a recorded validation run says otherwise.
 */
export const RESEARCH_PRIORITY_TIER: { tier: EvidenceTier; note: string } = {
  tier: "Exploratory",
  note: "Hand-set weights, not yet validated out of sample. A prioritisation aid, not a forecast.",
};
