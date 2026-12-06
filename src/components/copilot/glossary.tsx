import {glossary,type GlossaryTerm} from "../../lib/copilot/glossary";
import styles from "./copilot.module.css";
export function ChartTerm({term,children}:{term:GlossaryTerm;children?:React.ReactNode}){
 const [definition,evidence]=glossary[term];
 return <span className={styles.term} tabIndex={0} title={definition+" "+evidence}>{children??term}<span className={styles.tip} role="tooltip"><strong>{term}</strong><span>{definition}</span><small>{evidence}</small></span></span>;
}
export function ChartGlossary(){
 return <section className={styles.panel} aria-label="Chart glossary"><h2>Chart words, made simple</h2><p>Tap a term to see what it means and what we know from research.</p><div className={styles.grid}>{(Object.keys(glossary) as GlossaryTerm[]).map(term=><details key={term}><summary>{term}</summary><p>{glossary[term][0]}</p><small>{glossary[term][1]}</small></details>)}</div></section>;
}

/** Match provider/chart labels to the existing plain-language glossary. */
export function chartGlossaryTerm(label:string):GlossaryTerm|undefined{
 if(/morning star/i.test(label))return "Morning Star";
 if(/engulfing/i.test(label))return "Engulfing";
 if(/\bfvg\b|fair value gap/i.test(label))return "FVG";
 if(/order block/i.test(label))return "Order block";
 if(/liquidity sweep/i.test(label))return "Liquidity sweep";
 if(/\bbos\b/i.test(label))return "BOS";
 if(/choch/i.test(label))return "CHoCH";
 if(/bollinger/i.test(label))return "Bollinger Bands";
 if(/\brsi\b/i.test(label))return "RSI";
 if(/\bmacd\b/i.test(label))return "MACD";
 if(/\bsma\b/i.test(label))return "SMA";
 if(/\bema\b/i.test(label))return "EMA";
 if(/\bvwap\b/i.test(label))return "VWAP";
 if(/\batr\b/i.test(label))return "ATR";
 if(/relative volume/i.test(label))return "Relative volume";
 if(/spread/i.test(label))return "Spread";
 if(/pre-market/i.test(label))return "Pre-market";
 if(/after-hours/i.test(label))return "After-hours";
 return undefined;
}
export function ChartLabel({label}:{label:string}){const term=chartGlossaryTerm(label);return term?<ChartTerm term={term}>{label}</ChartTerm>:<>{label}</>;}
export function chartGlossaryExplanation(label:string){const term=chartGlossaryTerm(label);return term?glossary[term].join(" "):undefined;}
