/** Funds built to move two or three times a stock or index in a day, or the opposite way. Read from the fund's name. */
const fund=/\b(etf|etn|fund|trust|daily|proshares|direxion)\b/i,times=/(^|[\s(-])[1-5](\.\d+)?x\b/i;
const geared=/\b(ultra(pro|short)?|ultrapro short|leveraged|inverse|bull|bear|short)\b/i,bonds=/\b(ultra[- ]?short|short)[- ]?(term|duration|maturity|income|bond|treasury|municipal|government|corporate)\b/i;
export const isMultipliedFund=(name:string)=>times.test(name)||fund.test(name)&&geared.test(name)&&!bonds.test(name);
