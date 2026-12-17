/** A short plain description built only from facts we hold; a missing fact is left out, never guessed. */
export function companyBlurb(i: { name: string; sector?: string; industry?: string; exchange?: string; size: string; facts: { label: string; value: string }[]; move: number | null }): string {
  const kind = (i.industry ?? i.sector ?? "").toLowerCase();
  const big = i.size === "—" ? "" : (i.size === "Mid" ? "mid-size" : i.size.toLowerCase()) + " ";
  const first = `${i.name} is a ${big}company${kind ? " in " + kind : ""}${i.sector && i.industry ? ` (${i.sector.toLowerCase()})` : ""}${i.exchange ? ", listed on " + i.exchange : ""}.`;
  const get = (start: string) => i.facts.find(f => f.label.startsWith(start))?.value;
  const revenue = get("Revenue"), income = get("Net income");
  const parts: string[] = [];
  if (revenue) parts.push(`sold about ${revenue} last financial year`);
  if (income) parts.push(income.startsWith("-") || income.startsWith("−") ? `lost ${income.replace(/^[-−]/, "")}` : `earned ${income} in profit`);
  const money = parts.length ? ` It ${parts.join(" and ")}.` : " Its yearly sales and profit are not available yet.";
  const day = i.move === null ? "" : ` Today it is ${i.move === 0 ? "unchanged" : (i.move > 0 ? "up " : "down ") + Math.abs(i.move).toFixed(2) + "%"}.`;
  return first + money + day;
}
