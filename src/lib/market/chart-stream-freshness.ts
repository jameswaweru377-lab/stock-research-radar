/**
 * The IEX stream and IEX snapshot carry the same trade/quote types.
 * Suppress redundant reads only while both stream fields are independently fresh.
 * Continue a periodic snapshot safety read and immediately fall back on stale data.
 */
const FRESH_MS=3_000;
const MAX_SNAPSHOT_GAP_MS=15_000;
type StreamField="trade"|"quote";

export function createChartStreamFreshness(symbol:string){
 const timestamps:Record<StreamField,number>={trade:0,quote:0};
 return {
  symbol,
  record(field:StreamField,at:string,now:number){
   const time=Date.parse(at);
   if(Number.isFinite(time)&&time<=now&&time>=now-FRESH_MS)timestamps[field]=Math.max(timestamps[field],time);
  },
  isFresh(now:number){
   return Object.values(timestamps).every(time=>time>0&&time<=now&&now-time<=FRESH_MS);
  },
 };
}
export function shouldReadChartSnapshot({symbol,connection,now,lastSnapshot,stream}:{
 symbol:string;connection:string;now:number;lastSnapshot:number;stream:ReturnType<typeof createChartStreamFreshness>;
}){
 return connection!=="live"||stream.symbol!==symbol||lastSnapshot<=0||now-lastSnapshot>=MAX_SNAPSHOT_GAP_MS||!stream.isFresh(now);
}
