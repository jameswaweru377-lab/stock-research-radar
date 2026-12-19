import {expect,it} from "vitest";
import {handleBackup} from "./backup.mjs";
const token="a".repeat(64);
const data=new Map([["forward-test/v1/state.json",'{"day":1}'],["research/score-archive/durable-v2.2/2026-12-18.json","[1]"],["momentum/earnings-v1.json","{}"]]);
const RESEARCH_ARCHIVE={
 get:async k=>data.has(k)?{body:data.get(k)}:null,
 list:async({prefix})=>({objects:[...data.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key,etag:"e"})),truncated:false}),
};
const env={RADAR_BACKUP_TOKEN:token,RESEARCH_ARCHIVE};
const ask=(query="",auth="Bearer "+token,e=env)=>handleBackup(new Request("https://x.test/backupz"+query,{headers:{authorization:auth}}),e);
it("copies out every listed record unchanged",async()=>{
 const restored=new Map();
 const {parts}=await (await ask()).json();
 for(let part=0;part<parts;part++)for(const o of (await (await ask("?part="+part)).json()).objects)
  restored.set(o.key,await (await ask("?key="+encodeURIComponent(o.key))).text());
 expect([...restored]).toEqual([...data].filter(([k])=>!k.startsWith("momentum/")));
});
it("serves nothing without the token, when unset, or outside the listed folders",async()=>{
 expect((await ask("","Bearer "+"b".repeat(64))).status).toBe(404);
 expect((await ask("","")).status).toBe(404);
 expect((await ask("","Bearer ",{RESEARCH_ARCHIVE})).status).toBe(404);
 expect((await ask("?key=momentum/earnings-v1.json")).status).toBe(404);
 expect((await ask("?part=9")).status).toBe(404);
 expect(await handleBackup(new Request("https://x.test/stocks"),env)).toBeNull();
});
