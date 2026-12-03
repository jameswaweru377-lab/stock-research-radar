import {expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {MomentumValidation,stageMarkCounts} from "./momentum-validation";
import type {StoredOutcome} from "../lib/market/momentum-outcomes.server";
it("counts measured and missing marks separately, without treating overextension as a sell forecast",()=>{
 const events=[{id:"a",stage:"overextended"},{id:"b",stage:"overextended"},{id:"c",stage:"overextended"}];
 const outcomes=[{id:"a",mark5:.01,mark15:-.02},{id:"b",mark5:0,mark15:null}] as StoredOutcome[];
 expect(stageMarkCounts(events,outcomes,5)[3]).toMatchObject({higher:1,lower:0,flat:1,missing:1});
 expect(stageMarkCounts(events,outcomes,15)[3]).toMatchObject({higher:0,lower:1,flat:0,missing:2});
 const html=renderToStaticMarkup(<MomentumValidation events={events} outcomes={outcomes} ready={true}/>);
 expect(html).toContain("53.9%");expect(html).toContain("Morning Star");expect(html).toContain("90% independently validated accuracy");expect(html).toContain("not directional forecasts");
});
