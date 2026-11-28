export type ContributionInput={contributionKes:number;kesPerUsd:number|null;conversionFeePercent:number;fixedFeeUsd:number;priceUsd:number|null};
export type ContributionResult={convertedUsd:number;conversionCostUsd:number;netUsd:number;wholeShares:number|null;unusedUsd:number|null};
const valid=(n:number)=>Number.isFinite(n);
const cents=(n:number)=>Math.round(n*100)/100;
export function calculateContribution({contributionKes,kesPerUsd,conversionFeePercent,fixedFeeUsd,priceUsd}:ContributionInput):ContributionResult|null {
 if(!valid(contributionKes)||contributionKes<=0||contributionKes>1e8||kesPerUsd===null||!valid(kesPerUsd)||kesPerUsd<0.01||kesPerUsd>1e6||!valid(conversionFeePercent)||conversionFeePercent<0||conversionFeePercent>100||!valid(fixedFeeUsd)||fixedFeeUsd<0||fixedFeeUsd>1e6||priceUsd!==null&&(!valid(priceUsd)||priceUsd<0.01||priceUsd>1e7))return null;
 const convertedUsd=cents(contributionKes/kesPerUsd);
 const conversionCostUsd=cents(convertedUsd*conversionFeePercent/100);
 const netUsd=Math.max(0,cents(convertedUsd-conversionCostUsd-fixedFeeUsd));
 const wholeShares=priceUsd===null?null:Math.floor(Math.round(netUsd*100)/Math.ceil(priceUsd*100));
 return {convertedUsd,conversionCostUsd,netUsd,wholeShares,unusedUsd:priceUsd===null||wholeShares===null?null:cents(netUsd-wholeShares*Math.ceil(priceUsd*100)/100)};
}
