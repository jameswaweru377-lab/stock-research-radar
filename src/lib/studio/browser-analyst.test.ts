import {describe,expect,it,vi} from "vitest";
import {browserModelAvailability,runBrowserAnalyst,runBrowserModelDiagnostic,type BrowserLanguageModel} from "./browser-analyst";
import type {AnalystBrief} from "./analyst";
const brief:AnalystBrief={symbol:"ANF",mode:"deterministic",summary:"Evidence incomplete",facts:[{id:"fact-revenue",topic:"revenue",text:"Revenue rose",source:"SEC",value:2}],strengths:[],cautions:[{id:"caution-material-news",topic:"material-news",text:"Review material event",source:"News"}],questions:[{id:"question-material-news",topic:"material-news",text:"Verify event",source:"Checklist"}]};
function model(answer:string){const destroy=vi.fn(),prompt=vi.fn(async()=>answer),create=vi.fn(async()=>({prompt,destroy}));return {api:{availability:async()=>"available",create} as BrowserLanguageModel,prompt,destroy,create};}
describe("browser on-device research assistant",()=>{
 it("distinguishes missing API, runtime unavailability, downloadable, downloading and ready models",async()=>{
  expect(await browserModelAvailability(undefined)).toBe("unsupported");
  const {api,create}=model("{}");
  for(const status of ["unavailable","downloadable","downloading","available"]){expect(await browserModelAvailability({...api,availability:async()=>status})).toBe(status)}
  expect(await browserModelAvailability({...api,availability:async()=>"unknown"})).toBe("check-failed");
  expect(await browserModelAvailability({...api,availability:async()=>{throw Error("Never expose this")}})).toBe("check-failed");
  expect(create).not.toHaveBeenCalled();
 });
 it("only verifies a synthetic local inference after an explicit request and validated output",async()=>{
  const m=model(JSON.stringify({focusIds:["caution-material-news","question-material-news"]}));
  expect((await runBrowserModelDiagnostic(m.api,false)).status).toBe("unavailable");
  expect(m.create).not.toHaveBeenCalled();
  expect((await runBrowserModelDiagnostic(m.api,true)).status).toBe("validated");
  expect(m.prompt).toHaveBeenCalledOnce();expect(m.destroy).toHaveBeenCalledOnce();
 });
 it("does not treat model creation or unvalidated output as a successful diagnostic",async()=>{
  const m=model(JSON.stringify({focusIds:["caution-material-news","made-up-id"]}));
  expect((await runBrowserModelDiagnostic(m.api,true)).status).toBe("unavailable");
  expect(m.destroy).toHaveBeenCalledOnce();
 });
 it("requires explicit selection and does not start inference without it",async()=>{const m=model("{}");expect((await runBrowserAnalyst(brief,m.api,false)).status).toBe("unavailable");expect(m.create).not.toHaveBeenCalled()});
 it("only transmits allowlisted IDs and values to local inference and returns existing sourced statements",async()=>{const m=model(JSON.stringify({focusIds:["caution-material-news","question-material-news","fact-revenue"]}));const r=await runBrowserAnalyst(brief,m.api,true);expect(r.status).toBe("draft");if(r.status==="draft")expect(r.focus).toEqual([brief.cautions[0],brief.questions[0],brief.facts[0]]);expect(m.prompt).toHaveBeenCalledOnce();const args=m.prompt.mock.calls as unknown[][];expect(String(args[0][0])).not.toContain("Revenue rose");expect(String(args[0][0])).not.toContain("ANF");expect(m.destroy).toHaveBeenCalledOnce()});
 it("rejects hallucinated IDs and missing material review or questions",async()=>{for(const answer of [{focusIds:["fact-revenue","invented"]},{focusIds:["fact-revenue","question-material-news"]},{focusIds:["caution-material-news"]},{focusIds:["caution-material-news","question-material-news"],claim:"buy"}]){const m=model(JSON.stringify(answer));expect((await runBrowserAnalyst(brief,m.api,true)).status).toBe("unavailable");expect(m.destroy).toHaveBeenCalledOnce()}});
 it("fails closed if model creation rejects",async()=>{const api:BrowserLanguageModel={availability:async()=>"unavailable",create:async()=>{throw Error("unsupported")}};expect((await runBrowserAnalyst(brief,api,true)).status).toBe("unavailable")});
});
