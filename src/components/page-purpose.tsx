import type {ReactNode} from "react";
import Link from "next/link";

/** One plain line at the top of a list page: what question it answers, its time frame, who gets in,
 * and what our pre-registered tests found. Keeps Movers, Momentum and Ranked from looking alike. */
export type Purpose={title:string;question:string;timeframe:string;entry:string;evidence:string;evidenceTone:"positive"|"neutral"|"negative";others:{href:string;label:string;hint:string}[]};

export const purposes={
 movers:{title:"Movers",question:"What is moving right now?",timeframe:"Today, including pre-market and after-hours",
  entry:"Any US stock that moved (warrants, rights and stocks under $1 hidden unless you show them)",
  evidence:"A live list, not a buy list. Tested on 2016–2026: small stocks that jumped 20%+ in a day did worse than similar stocks afterwards (about −1.8% the next day, −8.7% over 20 days in 2022–25). Check Why and Risks first.",evidenceTone:"negative",
  others:[{href:"/ranked?view=rising",label:"Rising steadily",hint:"months-long risers"},{href:"/ranked",label:"Ranked",hint:"tested monthly list"}]},
 momentum:{title:"Rising steadily",question:"Which strong stocks have risen steadily for months?",timeframe:"3–12 months",
  entry:"Price $5+, $10M+ traded a day, up 40%+ over 12 months, steady trend, profitable",
  evidence:"Tested: no advantage after trading costs (2022–2026). A watch list, not a buy list.",evidenceTone:"negative",
  others:[{href:"/market-movers",label:"Movers",hint:"today's moves"},{href:"/ranked",label:"Quality rank",hint:"tested monthly list"}]},
 down:{title:"Strong but down",question:"Which strong companies are trading well below their recent high?",timeframe:"Built after each trading day",
  entry:"Worth $10B+, profitable over the last 4 quarters, sales not shrinking, scored on Ranked, 15–60% below the 1-year high and below the 200-day average",
  evidence:"Not tested yet. A list to research, not a buy list: a falling price can keep falling, and this list cannot tell you when it stops.",evidenceTone:"neutral",
  others:[{href:"/ranked?view=rising",label:"Rising steadily",hint:"months-long risers"},{href:"/ranked",label:"Ranked",hint:"tested monthly list"}]},
 ranked:{title:"Ranked",question:"Which profitable companies look best on profit, growth, value and trend?",timeframe:"Updated monthly; held for months",
  entry:"Profitable US companies with enough trading, ranked on 5 parts",
  evidence:"Tested: ahead of the average stock in 2022–2025 and, less surely, in the 11 months since. After costs it beat SPY, but not by enough to be certain. Not advice. See the track record.",evidenceTone:"neutral",
  others:[{href:"/market-movers",label:"Movers",hint:"today's moves"},{href:"/ranked?view=rising",label:"Rising steadily",hint:"months-long risers"},{href:"/track-record",label:"Track record",hint:"what our tests found"}]},
} satisfies Record<string,Purpose>;

export function PagePurpose({purpose,action}:{purpose:Purpose;action?:ReactNode}){
 return <section className="page-purpose" aria-label={"About "+purpose.title}>
  <div className="d-between" style={{alignItems:"center"}}><div className="d-col" style={{gap:10}}><h1 className="d-h1">{purpose.title}</h1><p className="d-lede">{purpose.question} {purpose.timeframe}.</p></div>{action}</div>
  <p className="page-purpose-evidence studio-callout" data-tone={purpose.evidenceTone}>{purpose.evidence}</p>
  <p className="page-purpose-others d-note"><b>Who gets in:</b> {purpose.entry}. Other lists: {purpose.others.map((o,i)=><span key={o.href}>{i?", ":""}<Link prefetch={false} href={o.href}>{o.label}</Link> ({o.hint})</span>)}.</p>
 </section>;
}
