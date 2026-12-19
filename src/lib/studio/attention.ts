import {classifyNews} from "./news";
import type {StudioSnapshot} from "./types";
type Company=StudioSnapshot["companies"][number];
/** How much a paused company's news matters: deals, bankruptcy and breaches first, then results and regulators,
 * then leadership; an association the headline does not confirm counts for less. */
const weight:Record<string,number>={corporate:5,earnings:4,regulatory:4,leadership:3,market:1,other:1};
export function attentionRank(company:Company){
 const caution=company.cautions[0]??"";
 const m=/^Potential material development(?: reported)?( \(issuer association unconfirmed\))?: (.*?)\. Ranking paused/.exec(caution);
 if(!m)return 0;
 return (m[1]?0:10)+(weight[classifyNews(m[2]).category]??1);
}
/** The company "Needs a look" shows, and how many others are paused: the most important news first, else one without enough evidence. */
export function pickAttention(companies:readonly Company[]){
 const paused=companies.filter(c=>c.status==="under-review").map((c,i)=>({c,i,rank:attentionRank(c)})).sort((a,b)=>b.rank-a.rank||a.i-b.i).map(x=>x.c);
 return {company:paused[0]??companies.find(c=>c.status==="insufficient")??null,others:Math.max(0,paused.length-1)};
}
