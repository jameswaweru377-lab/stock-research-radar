import {expect,it} from "vitest";
import {needsProfitRebuild} from "./momentum";
const now=new Date("2026-12-10T17:00:00Z"),agent={SEC_USER_AGENT:"Stock Research Radar owner@radar-mail.org"};
it("rebuilds a list that has no profit data once the SEC contact is set",()=>{
 expect(needsProfitRebuild(agent,{session:"2026-12-09"},now)).toBe(true);
 expect(needsProfitRebuild(agent,{session:"2026-12-09",quality:"0",builtAt:"2026-12-10T10:00:00Z"},now)).toBe(true);
});
it("does not rebuild without the SEC contact, with profit data, or more than every 6 hours",()=>{
 expect(needsProfitRebuild({},{session:"2026-12-09"},now)).toBe(false);
 expect(needsProfitRebuild(agent,{session:"2026-12-09",quality:"1"},now)).toBe(false);
 expect(needsProfitRebuild(agent,{session:"2026-12-09",quality:"0",builtAt:"2026-12-10T14:00:00Z"},now)).toBe(false);
});
