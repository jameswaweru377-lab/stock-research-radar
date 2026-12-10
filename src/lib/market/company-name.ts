/** Listing names carry the share type ("… - Common Stock When-Issued"), and that status goes stale. */
export function companyName(name:string){
 return name.replace(/\s+When[- ]Issued\s*$/i,"").replace(/\s*-?\s*(Common (Stock|Shares)|Ordinary Shares)\s*$/i,"").trim()||name;
}
