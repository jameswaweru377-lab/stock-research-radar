/** Leveraged, inverse and single-stock 2x funds reset every day and lose value over time; barely traded funds have prices anyone can move.
 * The ETFs tab hides both unless asked to show all. Name rules only: the listing directory has no fund-type field. */
export const plainEtfRules={minDollarVolume:1_000_000};
const geared=[
 /\b-?\d(?:\.\d+)?x\b/i,
 /\b(?:ultra|ultrapro|ultrashort|inverse|leveraged|bull|bear)\b/i,
 /\bdaily\b/i,
 /\bshort\b(?![\s-]*(?:term|duration|maturity|dated|treasur|bond|municipal|muni|income))/i,
];
export const gearedFund=(name:string)=>geared.some(rule=>rule.test(name));
export function plainTradedFund(row:{name:string;session?:{close:number;volume:number}|null}){
 const s=row.session;
 return !gearedFund(row.name)&&!!s&&Number.isFinite(s.close)&&Number.isFinite(s.volume)&&s.close*s.volume>=plainEtfRules.minDollarVolume;
}
