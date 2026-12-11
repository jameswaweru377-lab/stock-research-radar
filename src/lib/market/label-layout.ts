/** A text label's box on the chart: centre x, baseline y, and approximate width. */
export type LabelBox={key:string;x:number;y:number;width:number;height?:number};

/**
 * Greedy collision check: labels are tried in the given order (most important first)
 * and a label is kept only if its box does not overlap one already kept.
 * The marks and lines still draw; only overlapping words are left out.
 */
export function placeLabels(boxes:readonly LabelBox[],gap=2):Set<string>{
 const kept:{l:number;r:number;t:number;b:number}[]=[],shown=new Set<string>();
 for(const box of boxes){
  const h=box.height??11,l=box.x-box.width/2-gap,r=box.x+box.width/2+gap,t=box.y-h-gap,b=box.y+gap;
  if(kept.some(k=>l<k.r&&r>k.l&&t<k.b&&b>k.t))continue;
  kept.push({l,r,t,b});shown.add(box.key);
 }
 return shown;
}
/** Rough width of chart text at a given font size (average glyph about 0.58 em). */
export const textWidth=(text:string,size=10)=>Math.ceil(text.length*size*.58);
