import {describe,expect,it} from "vitest";
import {portfolioSnowflake,issuerSnowflake,type IssuerEvidence,type SnowflakeFacts} from "./portfolio-snowflake";
import {formatHoldingShares} from "./portfolio-visuals";

const position=(label:string,valueCents:number|null,account="Demo")=>({label,account,shares:"1",valueCents});
const issuer=(id:string,value:number):IssuerEvidence=>({issuer:id,value,growth:value,profitability:value,health:value});
const facts:SnowflakeFacts={annual:true,balance:true,pe:20,peerPes:[10,15,20,25,30],revenueGrowth:10,netMargin:5,fcfMargin:10,liabilitiesToAssets:.4,currentRatio:2,sic:"3572"};

describe("portfolio Snowflake",()=>{
 it("weights only scored positions and shows what is not covered",()=>{
  const m=portfolioSnowflake([position("AAA",600),position("BBB",300),position("Unverified label",100),position("XYZ",null)],{AAA:issuer("1",20),BBB:issuer("2",80)});
  expect(m.axes.value).toMatchObject({score:40,coverage:.9});
  expect(m.missingValues).toBe(1);
 });
 it("withholds a spoke below 60% of known position value; zero is a real score",()=>{
  expect(portfolioSnowflake([position("AAA",590),position("BBB",410)],{AAA:issuer("1",0)}).axes.value).toMatchObject({score:null,coverage:.59});
  expect(portfolioSnowflake([position("AAA",600),position("BBB",400)],{AAA:issuer("1",0)}).axes.value.score).toBe(0);
 });
 it("combines duplicate positions and classes of the same issuer for concentration",()=>{
  const m=portfolioSnowflake([position("AAA",200),position("AAA",300,"Demo2"),position("AAB",500)],{AAA:issuer("1",50),AAB:issuer("1",50)});
  expect(m.axes.diversification).toMatchObject({score:0,coverage:1});
  expect(portfolioSnowflake([position("AAA",500),position("BBB",500)],{AAA:issuer("1",50),BBB:issuer("2",50)}).axes.diversification.score).toBe(50);
 });
 it("requires valid same-industry peer multiples, and does not score financial balance sheets",()=>{
  expect(issuerSnowflake(facts)).toEqual({value:50,growth:70,profitability:65,health:75});
  expect(issuerSnowflake({...facts,peerPes:[0,20,40,50,60],sic:"6022"})).toMatchObject({value:null,health:null});
  expect(issuerSnowflake({...facts,annual:false,balance:false})).toEqual({value:null,growth:null,profitability:null,health:null});
 });
 it("rounds display only and gives small nonzero positions a visible indication",()=>{
  expect(["1.23456","0.004","0","1000000.325",null].map(formatHoldingShares)).toEqual(["1.23","<0.01","0","1,000,000.33","Unknown"]);
 });
});

it("lists every covered holding for each measure, largest share first, not only the top three",()=>{
 const labels=["AAA","BBB","CCC","DDD","EEE"];
 const evidence=Object.fromEntries(labels.map((label,i)=>[label,{issuer:String(i+1).padStart(10,"0"),value:10*(i+1),growth:50,profitability:50,health:50}]));
 const rows=labels.map((label,i)=>({account:"Demo",label,shares:"1",valueCents:100*(i+1)}));
 const {axes}=portfolioSnowflake(rows,evidence);
 expect(axes.value.holdings.map(h=>h.label)).toEqual(["EEE","DDD","CCC","BBB","AAA"]);
 expect(axes.value.holdings[0]).toEqual({label:"EEE",weight:500/1500,score:50});
 expect(axes.diversification.holdings).toHaveLength(5);
 // Shares are of all recorded value, so they sum to the covered share.
 expect(axes.value.holdings.reduce((s,h)=>s+h.weight,0)).toBeCloseTo(axes.value.coverage);
});
