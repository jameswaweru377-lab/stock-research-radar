import Link from "next/link";
export function RankedTabs({view}:{view:"companies"|"etfs"|"rising"|"strong"|"down"}){
 return <div className="d-tabs" role="tablist" aria-label="Ranked views">{([["strong","/ranked","Strong and rising"],["companies","/ranked?view=companies","Companies"],["etfs","/ranked?view=etfs","ETFs"],["rising","/ranked?view=rising","Rising steadily"],["down","/ranked?view=down","Strong but down"]] as const).map(([key,href,label])=><Link key={key} prefetch={false} role="tab" aria-selected={view===key} href={href}>{label}</Link>)}</div>;
}
