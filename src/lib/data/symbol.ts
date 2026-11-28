export function normalizeSymbol(value: string): string | null {
  const symbol = value.trim().toUpperCase();
  return /^[A-Z][A-Z0-9]{0,6}(?:[.-][A-Z0-9]{1,2})?$/.test(symbol) ? symbol : null;
}
