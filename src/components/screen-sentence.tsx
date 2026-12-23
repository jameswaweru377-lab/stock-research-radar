"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { slots, type Sentence, type SlotKey } from "../lib/studio/screen-sentence";

const before: Record<SlotKey, string> = { size: "Show me", profit: "companies that are", growth: "and growing sales", debt: "with", trend: "and a price" };
/** The whole search as one sentence. Changing a word runs the search again; without scripts the button does it. */
export function ScreenSentence({ sentence, order, total, fullHref, customHref }: { sentence: Sentence; order: string; total: number | null; fullHref: string; customHref: string }) {
  const router = useRouter(), [pending, start] = useTransition();
  const change = (key: SlotKey, value: string) => start(() => router.push("/screener?" + new URLSearchParams({ ...sentence, [key]: value, order }), { scroll: false }));
  return <form action="/screener" className="screen-sentence" aria-busy={pending}>
    <h1>{slots.map(slot => <span key={slot.key}>{before[slot.key]}{" "}<select name={slot.key} aria-label={slot.name} data-kind={slot.kind} value={sentence[slot.key]} onChange={event => change(slot.key, event.target.value)}>{slot.key==="trend" ? <>
      <optgroup label="Rising">{["up-day","up-five","up-fortnight","up","up-half","up-year","up-two"].map(value=>{const choice=slot.choices.find(c=>c.value===value)!;return <option key={value} value={value}>{choice.label}</option>;})}</optgroup>
      <optgroup label="Falling">{slot.choices.filter(choice=>choice.value.startsWith("down")).map(choice=><option key={choice.value} value={choice.value}>{choice.label}</option>)}</optgroup>
      <option value="any">going anywhere</option>
    </> : slot.choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}</select>{" "}</span>)}</h1>
    <input type="hidden" name="order" value={order}/>
    <noscript><button type="submit" className="d-btn">Search</button></noscript>
    <div className="d-between" style={{ alignItems: "center" }}><div className="d-row" style={{ gap: 8 }}><Link className="d-btn" prefetch={false} href={fullHref}>{pending ? "Searching…" : total === null ? "Open the full table" : `See all ${total.toLocaleString("en-US")} in a table`}</Link><Link className="d-btn" data-soft prefetch={false} href={customHref}>+ Add another rule</Link></div><Link className="d-link" href="/discover">Search by company name</Link></div>
  </form>;
}
