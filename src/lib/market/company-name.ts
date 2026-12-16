/** Listing names carry the share type ("… - Common Stock When-Issued"), and that status goes stale. */
export function companyName(name:string){
 return name.replace(/\s+When[- ]Issued\s*$/i,"").replace(/\s*-?\s*(Common (Stock|Shares)|Ordinary Shares)\s*$/i,"").trim()||name;
}
/** "Costco Wholesale Corporation" becomes "Costco Wholesale": for headings and tiles where space is tight. */
export function shortCompanyName(name:string){
 // "X - American Depositary Shares, each representing …" and "X ADR …" describe the listing, not the company.
 const company=companyName(name.replace(/\s*(?:-\s*)?\b(?:ADR\b.*|(?:American\s+)?Depositary\s+(?:Shares|Receipts)\b.*|Sponsored ADR\b.*)$/i,"").replace(/\s+-\s+Class [A-Z]\b.*$|\s+Class [A-Z] (?:Common|Ordinary|Capital)\b.*$/i,"")||name);
 const short=company.replace(/\s*(,?\s*\b(Incorporated|Inc|Corporation|Corp|Company|Co|Limited|Ltd|PLC|N\.?V|S\.?A|S\.?E|A\.?G|L\.?P|LLC|Holdings?|Class [A-C])\.?(?=\s|,|$)|\s*&\s*(Co|Company)\.?)+\s*$/i,"").replace(/(\s+and|[\s,&-])+$/i,"").replace(/^The\s+/i,"");
 return short||name;
}
