import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {it,expect} from "vitest";
import {BestScores} from "./overview-reference";

it("puts the frozen date, measured factor and score qualification beside home ranking",()=>{
 const html=renderToStaticMarkup(<BestScores rows={[{symbol:"NVDA",price:100,position:1,name:"Example company",score:88,snapshotDate:"2026-11-30",factor:"Highest factor: Trend (97/100)"}]}/>);
 expect(html).toContain("Mon, 30 Nov 2026");
 expect(html).toContain("Highest factor: Trend (97/100)");
 expect(html).toContain("not a forecast");
});
