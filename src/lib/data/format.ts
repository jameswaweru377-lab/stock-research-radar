const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function usd(value: number | null) {
  return value === null || !Number.isFinite(value) ? "Unavailable" : currency.format(value);
}

export function percent(value: number | null) {
  return value === null || !Number.isFinite(value) ? "Unavailable" : `${value.toFixed(2)}%`;
}
