/** Share of full colour (0.12 to 1) for a day move; a 5% move or more is full strength, no data is neutral (0). */
export const heatShare=(change:number|null|undefined)=>change==null||!Number.isFinite(change)?0:Math.min(1,Math.max(0.12,Math.abs(change)/5));
