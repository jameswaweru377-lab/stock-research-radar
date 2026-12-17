import {beforeEach,expect,it,vi} from 'vitest';
import {reserveFreeProvider,backupPermit,resetBackupPermits} from './free-provider-quota';
const config={url:'https://abcdefghijklmnopqrst.supabase.co',publishableKey:'sb_publishable_example_key_000000',token:'0'.repeat(64)};
const answer=(body:unknown,status=200)=>vi.fn<typeof fetch>(async()=>Response.json(body,{status}));
beforeEach(()=>resetBackupPermits());
it('uses the shared counter when it answers, and treats its refusal as final',async()=>{
 expect(await reserveFreeProvider('finnhub',answer(true),{config})).toBe(true);
 expect(await reserveFreeProvider('finnhub',answer(false),{config})).toBe(false);
});
it('falls back to the backup limit for Finnhub when the shared counter cannot answer',async()=>{
 expect(await reserveFreeProvider('finnhub',answer(true),{config:null})).toBe(true);
 expect(await reserveFreeProvider('finnhub',answer({message:'missing function'},404),{config})).toBe(true);
 expect(await reserveFreeProvider('finnhub',vi.fn<typeof fetch>(async()=>{throw Error('offline')}),{config})).toBe(true);
 expect(await reserveFreeProvider('finnhub',answer('yes'),{config})).toBe(true);
});
it('keeps Alpha Vantage closed when the shared counter cannot answer',async()=>{
 expect(await reserveFreeProvider('alpha-vantage',answer(true),{config:null})).toBe(false);
});
it('holds the backup to 20 a minute and 100 a day',()=>{
 const t=new Date('2026-12-17T20:00:00Z');
 for(let i=0;i<20;i++)expect(backupPermit('finnhub',t)).toBe(true);
 expect(backupPermit('finnhub',t)).toBe(false);
 let granted=20;
 for(let m=1;m<10;m++)for(let i=0;i<20;i++)if(backupPermit('finnhub',new Date(t.getTime()+m*60000)))granted++;
 expect(granted).toBe(100);
 expect(backupPermit('finnhub',new Date('2026-12-18T00:00:30Z'))).toBe(true);
});
