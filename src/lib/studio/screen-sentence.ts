import { encodeFilters, parseFilters, type ScreenFilter, type ColumnKey } from "./market-screener";

type Choice = { value: string; label: string; rules: string };
type Slot = { key: string; kind: "tech" | "money" | "shop" | "health" | "energy"; name: string; choices: readonly Choice[] };
/** The words you can change in the screener sentence, and the plain limits behind each one. The first choice is the starting one. */
export const slots = [
  { key: "size", kind: "tech", name: "Company size", choices: [
    { value: "large", label: "large", rules: "cap:min:10000" }, { value: "medium", label: "medium", rules: "cap:min:2000,cap:max:10000" },
    { value: "small", label: "small", rules: "cap:min:300,cap:max:2000" }, { value: "any", label: "all", rules: "" }] },
  { key: "profit", kind: "money", name: "Profit", choices: [
    { value: "yes", label: "profitable", rules: "netMargin:min:0.01" }, { value: "very", label: "very profitable", rules: "netMargin:min:20" }, { value: "any", label: "profitable or not", rules: "" }] },
  { key: "growth", kind: "shop", name: "Sales growth", choices: [
    { value: "10", label: "at least 10% a year", rules: "salesGrowth:min:10" }, { value: "25", label: "at least 25% a year", rules: "salesGrowth:min:25" },
    { value: "up", label: "at any speed", rules: "salesGrowth:min:0.01" }, { value: "any", label: "or shrinking", rules: "" }] },
  { key: "debt", kind: "health", name: "Debt", choices: [
    { value: "any", label: "any amount of debt", rules: "" }, { value: "little", label: "little debt", rules: "leverage:max:0.5" }, { value: "some", label: "a normal amount of debt", rules: "leverage:max:2" }] },
  { key: "trend", kind: "energy", name: "Price trend", choices: [
    { value: "up", label: "rising over 1 month", rules: "month:min:0.01" },
    { value: "up-day", label: "rising over 1 day", rules: "change:min:0.01" },
    { value: "up-five", label: "rising over 5 days", rules: "fiveDay:min:0.01" },
    { value: "up-fortnight", label: "rising over 2 weeks", rules: "fortnight:min:0.01" },
    { value: "up-half", label: "rising over 6 months", rules: "halfYear:min:0.01" },
    { value: "up-year", label: "rising over 1 year", rules: "yearReturn:min:0.01" },
    { value: "up-two", label: "rising over 2 years", rules: "twoYear:min:0.01" },
    { value: "down-day", label: "falling over 1 day", rules: "change:max:-0.01" },
    { value: "down-five", label: "falling over 5 days", rules: "fiveDay:max:-0.01" },
    { value: "down-fortnight", label: "falling over 2 weeks", rules: "fortnight:max:-0.01" },
    { value: "down", label: "falling over 1 month", rules: "month:max:-0.01" },
    { value: "down-half", label: "falling over 6 months", rules: "halfYear:max:-0.01" },
    { value: "down-year", label: "falling over 1 year", rules: "yearReturn:max:-0.01" },
    { value: "down-two", label: "falling over 2 years", rules: "twoYear:max:-0.01" },
    { value: "any", label: "going anywhere", rules: "" }] },
] as const satisfies readonly Slot[];
export type SlotKey = typeof slots[number]["key"];
export type Sentence = Record<SlotKey, string>;
export const orders = { largest: { label: "Largest", sort: "cap", dir: "desc", view: "valuation" }, growing: { label: "Fastest growing", sort: "salesGrowth", dir: "desc", view: "fundamentals" }, cheapest: { label: "Lowest price for profit", sort: "pe", dir: "asc", view: "valuation" } } as const;
export type Order = keyof typeof orders;

export function readSentence(raw: Record<string, string | string[] | undefined>): Sentence {
  return Object.fromEntries(slots.map(slot => [slot.key, slot.choices.find(choice => choice.value === raw[slot.key])?.value ?? slot.choices[0].value])) as Sentence;
}
/** The preview shows the very return used by its price filter. No direction keeps the original month column. */
export function sentenceTrendColumn(sentence: Sentence): ColumnKey {
  const choice=slots.find(slot=>slot.key==="trend")!.choices.find(c=>c.value===sentence.trend);
  return (parseFilters({f:choice?.rules??""})[0]?.key??"month");
}
export const readOrder = (value: unknown): Order => typeof value === "string" && Object.hasOwn(orders, value) ? value as Order : "largest";
export function sentenceFilters(sentence: Sentence): ScreenFilter[] {
  return parseFilters({ f: slots.map(slot => slot.choices.find(choice => choice.value === sentence[slot.key])?.rules).filter(Boolean).join(",") });
}
/** The same search on the full table, with every rule open for editing. */
export function fullTableHref(sentence: Sentence, order: Order) {
  const { sort, dir, view } = orders[order], f = encodeFilters(sentenceFilters(sentence));
  return "/market-analysis?" + new URLSearchParams({ mode: "history", list: "all", view, sort, dir, ...(f ? { f } : {}) });
}
