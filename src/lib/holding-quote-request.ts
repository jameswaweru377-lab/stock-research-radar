export function parseHoldingTickerRequest(value:unknown):string[]|null {
  if(!Array.isArray(value)||value.length>120||value.some(symbol=>typeof symbol!=="string"||!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)))return null;
  return [...new Set(value as string[])].sort();
}
