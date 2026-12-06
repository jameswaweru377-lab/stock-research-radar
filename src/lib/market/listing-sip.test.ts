import {expect,it,vi} from "vitest";
import {lastCompletedSipSession} from "../studio/market-session";
import {loadListingSipBatch,readListingSipBars} from "./listing-sip";
import {pageMarketListings} from "./listing-browser";

// Actual Alpaca SIP response, captured 2026-12-06. Requested symbols retained below.
const payload={"bars":{"AA":[{"c":36.47,"h":36.79,"l":36,"n":42763,"o":36.3,"t":"2026-11-30T05:00:00Z","v":3925339,"vw":36.48264},{"c":37.58,"h":37.74,"l":36.8,"n":54147,"o":36.98,"t":"2026-12-01T05:00:00Z","v":5773659,"vw":37.442525},{"c":37,"h":38.12,"l":36.79,"n":54577,"o":38.09,"t":"2026-12-02T05:00:00Z","v":4856054,"vw":37.212942},{"c":36.92,"h":37.67,"l":36.759,"n":41997,"o":37.38,"t":"2026-12-03T05:00:00Z","v":3378215,"vw":37.106708},{"c":37.18,"h":37.88,"l":36.21,"n":50195,"o":36.28,"t":"2026-12-04T05:00:00Z","v":4031981,"vw":37.309455}],"SPY":[{"c":732.92,"h":735.74,"l":728.83,"n":670584,"o":731.83,"t":"2026-11-30T05:00:00Z","v":60005372,"vw":732.899557},{"c":739.05,"h":740.24,"l":733.44,"n":581872,"o":735.52,"t":"2026-12-01T05:00:00Z","v":42192597,"vw":738.105216},{"c":738.86,"h":741.32,"l":736.7525,"n":492444,"o":737.95,"t":"2026-12-02T05:00:00Z","v":34550880,"vw":739.376752},{"c":739.18,"h":740.735,"l":732.98,"n":521351,"o":733.1,"t":"2026-12-03T05:00:00Z","v":36830736,"vw":737.731296},{"c":728.08,"h":736.2,"l":725.665,"n":735549,"o":734.11,"t":"2026-12-04T05:00:00Z","v":54154407,"vw":729.676452}],"A":[{"c":181.25,"h":182.98,"l":180,"n":27169,"o":182.11,"t":"2026-11-30T05:00:00Z","v":2707648,"vw":181.266971},{"c":179.81,"h":182.64,"l":179.72,"n":25626,"o":182.32,"t":"2026-12-01T05:00:00Z","v":1434856,"vw":180.649931},{"c":183.92,"h":185.75,"l":179.78,"n":33828,"o":179.78,"t":"2026-12-02T05:00:00Z","v":1722355,"vw":184.415208},{"c":181.73,"h":184.19,"l":181.67,"n":25659,"o":183.67,"t":"2026-12-03T05:00:00Z","v":1597917,"vw":182.128074},{"c":184.37,"h":184.77,"l":180.635,"n":26824,"o":180.91,"t":"2026-12-04T05:00:00Z","v":1368571,"vw":183.816985}]},"next_page_token":null};
const dates=["2026-11-30","2026-12-01","2026-12-02","2026-12-03","2026-12-04"];

it("reads the SIP endpoint and computes changes from adjacent completed sessions",async()=>{
 vi.stubEnv("ALPACA_API_KEY","test-key");
 vi.stubEnv("ALPACA_API_SECRET","test-secret");
 try {
  const fetcher=vi.fn<typeof fetch>(async()=>Response.json(payload));
  const sessions=await loadListingSipBatch(["A","AA","SPY"],dates,fetcher);
  const url=new URL(String(fetcher.mock.calls[0][0]));
  expect(url.searchParams.get("feed")).toBe("sip");
  expect(sessions.A.change).toBeCloseTo(1.4527,3);
  expect(sessions.AA.change).toBeCloseTo(0.7042,3);
  expect(sessions.SPY.close).toBe(728.08);
  expect(sessions.AA.volume).toBe(4031981);
  expect(sessions.AA.sparkline).toHaveLength(5);
  const records=Array.from({length:34},(_,i)=>({symbol:"X"+i,name:"X"+i,exchange:"NYSE"}));
  const rows=pageMarketListings([...records,{symbol:"A",name:"Agilent",exchange:"NYSE",session:sessions.A},{symbol:"AA",name:"Alcoa",exchange:"NYSE",session:sessions.AA}],"",1).rows;
  expect(rows.slice(0,2).map(row=>row.symbol)).toEqual(["AA","A"]);
 } finally {vi.unstubAllEnvs();}
});

it("keeps observed volume when a listing has a gap but does not reuse an older close",()=>{
 const {A}=readListingSipBars({...payload,bars:{A:payload.bars.A.filter(bar=>!bar.t.startsWith("2026-12-03"))}},["A"],dates);
 expect(A).toMatchObject({change:null,volume:1368571,relativeVolume:null});
});

it("recognizes delayed availability after the regular close and over the weekend",()=>{
 expect(lastCompletedSipSession(new Date("2026-12-04T21:14:59Z"))).toBe("2026-12-03");
 expect(lastCompletedSipSession(new Date("2026-12-04T21:15:00Z"))).toBe("2026-12-04");
 expect(lastCompletedSipSession(new Date("2026-12-06T12:00:00Z"))).toBe("2026-12-04");
 expect(lastCompletedSipSession(new Date("2026-11-27T18:15:00Z"))).toBe("2026-11-27");
});
