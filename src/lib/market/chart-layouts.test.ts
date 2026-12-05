import {describe,it,expect} from "vitest";
import {defaultAppearance,defaultChartSettings,parseChartSettings,parseLayouts,chartLayoutHref,isLightColor} from "./chart-layouts";
describe("chart layouts",()=>{
 it("migrates existing settings and fades the default grid",()=>{
  expect(parseChartSettings({mode:"line",volume:false})).toMatchObject({mode:"line",volume:false,appearance:defaultAppearance,arrangement:"single"});
  expect(defaultAppearance.gridOpacity).toBeLessThan(30);
 });
 it("validates colors, opacity, panel counts and intervals",()=>{
  expect(parseChartSettings({appearance:{background:"url(bad)",gridOpacity:900,up:"#ab1234"},arrangement:"invalid",comparisons:[{symbol:"BTC/USD",interval:"1d"},{symbol:"NVDA",interval:"1d"}]})).toMatchObject({appearance:{background:"auto",gridOpacity:100,up:"#ab1234"},arrangement:"single",comparisons:[{symbol:"BTC/USD",interval:""},{symbol:"NVDA",interval:"1d"}]});
 });
 it("restores a named chart with its palette and comparison selections",()=>{
  const entry={id:"test-1",name:"Crypto setup",view:{symbol:"BTC/USD",interval:"1T",preset:null,range:"recent"},settings:{...defaultChartSettings,arrangement:"four",appearance:{...defaultAppearance,up:"#00ff88"},comparisons:[{symbol:"NVDA",interval:"1d"}]},updatedAt:"2026-12-05T00:00:00.000Z"};
  expect(parseLayouts(JSON.parse(JSON.stringify([entry,entry,{...entry,id:"bad",view:{symbol:"BTC/USD",interval:"1d"}}])))).toEqual([entry]);
  expect(chartLayoutHref(entry.view as Parameters<typeof chartLayoutHref>[0],entry.id)).toBe("/chart/crypto/BTC-USD?layout=test-1");
 });
 it("chooses readable axis text on a custom background",()=>{expect(isLightColor("#ffffff")).toBe(true);expect(isLightColor("#111111")).toBe(false);});
});

it("persists all seven advanced indicator selections without losing legacy indicators",()=>{
 const selections=["rsi","avwap","adx","volumeProfile","supertrend","obv","rsiDivergence","squeeze"];
 expect(parseChartSettings({indicators:selections}).indicators).toEqual(selections);
});
