import {describe,expect,it} from "vitest";
import {pickAttention} from "./attention";
const co=(symbol:string,caution:string|null,status="under-review")=>({symbol,name:symbol,status,cautions:caution?[caution]:[],reasons:[]}) as never;
const paused=(headline:string,unconfirmed=false)=>`Potential material development reported${unconfirmed?" (issuer association unconfirmed)":""}: ${headline}. Ranking paused pending verification and reassessment.`;
describe("Needs a look",()=>{
 it("shows the most important confirmed news first and counts the rest",()=>{
  const pick=pickAttention([co("AMD",paused("AMD Shares Rally Following Reports of Potential Easing of U.S. Chip Export Restrictions to China")),co("EQT",paused("EQT Corporation Agrees to Acquire Range Resources Corporation",true)),co("MU",paused("Micron Technology Reports Record First-Quarter Fiscal 2027 Results")),co("XYZ",paused("Big Co agrees to acquire rival"))]);
  expect(pick.company).toMatchObject({symbol:"XYZ"});expect(pick.others).toBe(3);
 });
 it("falls back to a company without enough evidence",()=>{
  expect(pickAttention([co("A",null,"researched"),co("B",null,"insufficient")])).toMatchObject({company:{symbol:"B"},others:0});
 });
 it("reads the news monitor's wording too",()=>{
  const monitor=(h:string)=>`Potential material development: ${h}. Ranking paused for verification; price impact is unknown.`;
  expect(pickAttention([co("AMD",monitor("AMD Shares Rally Following Reports of Potential Easing of U.S. Chip Export Restrictions to China")),co("EQT",monitor("EQT Corporation Agrees to Acquire Range Resources Corporation for $13.6 Billion"))]).company).toMatchObject({symbol:"EQT"});
 });
});
