import {describe, expect, it} from 'vitest';
import {collectBoundedEvidence} from './fundamental-batch';

describe('bounded financial evidence collection',()=>{
 it('keeps completed results and never mutates the returned map after the deadline', async()=>{
   let finish!: (value:number)=>void;
   const slow=new Promise<number>(resolve=>{finish=resolve});
   const result=await collectBoundedEvidence(['A','B','C'],2,20,async s=>s==='A'?1:slow);
   expect([...result]).toEqual([['A',1]]);
   finish(2); await Promise.resolve(); await Promise.resolve();
   expect([...result]).toEqual([['A',1]]);
 });
 it('collects complete batches without losing successes when another lookup rejects',async()=>{
   const result=await collectBoundedEvidence(['A','B','C'],2,200,async s=>{if(s==='B')throw Error('unavailable');return s;});
   expect([...result]).toEqual([['A','A'],['C','C']]);
 });
});

it("continues other issuers when one provider request is slow", async()=>{
 const never=new Promise<string>(()=>{});
 const result=await collectBoundedEvidence(["A","B","C","D"],2,40,async symbol=>symbol==="A"?never:symbol);
 expect([...result.keys()].sort()).toEqual(["B","C","D"]);
});
