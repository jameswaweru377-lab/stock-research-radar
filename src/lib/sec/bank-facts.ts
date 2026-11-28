/** Direct standardized observations only. No computed substitutes for regulatory capital. */
export const bankFacts = {
  cet1: { label: "Common equity Tier 1 ratio", tags: ["CommonEquityTierOneCapitalRatio"], kind: "instant", unit: "pure", nonnegative: true },
  tier1Risk: { label: "Tier 1 risk-based capital ratio", tags: ["TierOneRiskBasedCapitalRatio"], kind: "instant", unit: "pure", nonnegative: true },
  totalRiskCapital: { label: "Total risk-based capital ratio", tags: ["TotalRiskBasedCapitalRatio"], kind: "instant", unit: "pure", nonnegative: true },
  tier1Leverage: { label: "Tier 1 leverage ratio", tags: ["TierOneLeverageRatio"], kind: "instant", unit: "pure", nonnegative: true },
  deposits: { label: "Deposits", tags: ["Deposits"], kind: "instant", unit: "USD", nonnegative: true },
  loansNetDeferred: { label: "Loans and leases net of deferred income", tags: ["LoansAndLeasesReceivableNetOfDeferredIncome"], kind: "instant", unit: "USD", nonnegative: true },
  creditAllowance: { label: "Allowance for credit losses on financing receivables", tags: ["AllowanceForCreditLossesFinancingReceivables"], kind: "instant", unit: "USD", nonnegative: true },
  creditProvision: { label: "Provision for credit losses", tags: ["ProvisionForCreditLosses"], kind: "duration", unit: "USD", nonnegative: false },
  netInterestIncome: { label: "Net interest income or expense", tags: ["InterestIncomeExpenseNet"], kind: "duration", unit: "USD", nonnegative: false },
} as const;

export type BankFactId = keyof typeof bankFacts;
export function isBankFactId(metric: string): metric is BankFactId {
  return Object.hasOwn(bankFacts, metric);
}
