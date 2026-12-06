import {glossary,type GlossaryTerm} from "../../lib/copilot/glossary";
import styles from "./copilot.module.css";
export function ChartTerm({term,children}:{term:GlossaryTerm;children?:React.ReactNode}){
 const [definition,evidence]=glossary[term];
 return <span className={styles.term} tabIndex={0} title={definition+" "+evidence}>{children??term}<span className={styles.tip} role="tooltip"><strong>{term}</strong><span>{definition}</span><small>{evidence}</small></span></span>;
}
export function ChartGlossary(){
 return <section className={styles.panel} aria-label="Chart glossary"><h2>Chart words, made simple</h2><p>Tap a term to see what it means and what we know from research.</p><div className={styles.grid}>{(Object.keys(glossary) as GlossaryTerm[]).map(term=><details key={term}><summary>{term}</summary><p>{glossary[term][0]}</p><small>{glossary[term][1]}</small></details>)}</div></section>;
}
