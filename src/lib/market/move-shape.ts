import type {SteadyMover} from "./steady-movers";
export type MoveShape={kind:"steady"|"spike"|"faded"|"choppy";label:string;tone:"positive"|"negative"|undefined;note:string};
/** Describes how today's move looked. It says nothing about what happens next. */
export function moveShape(row:Pick<SteadyMover,"label"|"biggestBarShare"|"giveback">):MoveShape{
 if(row.label==="Steady")return {kind:"steady",label:"Steady",tone:"positive",note:"A smooth climb (or slide) through the day, still near its extreme. Describes today only."};
 if(row.label==="Faded")return {kind:"faded",label:"Faded",tone:"negative",note:"Gave back more than half of its move. Describes today only."};
 if(row.biggestBarShare>0.5)return {kind:"spike",label:"Spike",tone:"negative",note:"Over half of today's move came in one 5-minute burst. Our own test found small stocks that jump 20%+ in a day tend to fall back."};
 return {kind:"choppy",label:"Choppy",tone:undefined,note:"Bumpy move with no clear smooth trend. Describes today only."};
}
