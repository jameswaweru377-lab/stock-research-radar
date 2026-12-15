import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {chromium} from "playwright";
const out=process.env.RADAR_MOVERS_SCREENSHOTS??"movers-screenshots";
const base=process.env.RADAR_MOVERS_QA_URL??"http://127.0.0.1:3129";
const now=new Date("2026-12-15T18:00:00Z");
const bars=Array.from({length:150},(_,i)=>{const open=145+i*.025+Math.sin(i/7)*.4;const close=open+Math.sin(i*3)*.13;return {timestamp:new Date(+now-(150-i)*60000).toISOString(),open,close,high:Math.max(open,close)+.09,low:Math.min(open,close)-.09,volume:10000+(i*137)%16000}});
const row=(symbol,name,price,percentChange)=>({symbol,name,exchange:"NASDAQ",price,percentChange,change:price-price/(1+percentChange/100),volume:3200000,turnover:90000000,splitAdjusted:false,windowMoves:{1:.18,2:.37,10:1.26,15:2.09,45:3.81,120:4.52}});
const result={status:"ok",source:"Synthetic QA fixture",feed:"SIP",session:"regular",sessionDate:"2026-12-15",lastUpdated:now.toISOString(),checkedAt:now.toISOString(),windowAsOf:now.toISOString(),windowFeed:"iex",gainers:[row("NVDA","NVIDIA Corporation",149.82,4.52),row("MU","Micron Technology",118.39,4.38),row("AMD","Advanced Micro Devices",170,3),row("AVGO","Broadcom",220,2.9),row("ORCL","Oracle",190,2.2)],losers:[row("AAPL","Apple Inc.",200,-3),row("MSFT","Microsoft Corporation",450,-2),row("TSLA","Tesla",370,-1.8),row("AMZN","Amazon",230,-1.5),row("META","Meta Platforms",620,-1)],coverage:{}};
await mkdir(out,{recursive:true});
const browser=await chromium.launch({args:["--no-sandbox"]});
try{
 for(const viewport of [{width:1672,height:941},{width:1920,height:1080},{width:2560,height:1440},{width:390,height:844}]){
  const page=await browser.newPage({viewport,hasTouch:viewport.width<600});
  await page.clock.setFixedTime(now);
  await page.route("**/api/**",route=>{
   const u=new URL(route.request().url());
   if(u.pathname==="/api/market-movers")return route.fulfill({json:result});
   if(u.pathname==="/api/market/chart")return route.fulfill({json:{status:"ok",bars,source:"Synthetic QA fixture",delay:"Synthetic QA fixture"}});
   if(u.pathname==="/api/market/display-quotes")return route.fulfill({json:{status:"ok",quotes:{NVDA:{symbol:"NVDA",price:143.35,change:2,changePercent:1.41,date:"2026-12-14",volume:90000000,source:"Completed SIP session"}}}});
   if(u.pathname==="/api/account")return route.fulfill({json:{accountId:"fixture",symbols:[]}});
   return route.fulfill({status:503,json:{status:"unavailable"}});
  });
  const errors=[];page.on("pageerror",e=>errors.push(String(e)));
  await page.goto(base+"/market-movers");
  await page.locator(".mover-instrument").waitFor();
  await page.locator(".radar-chart-svg").waitFor();
  await page.getByRole("button",{name:"Preview MU chart"}).waitFor();
  assert.equal(await page.locator(".mover-about").evaluate(e=>e.open),false);
  await page.evaluate(()=>{const label=document.createElement("div");label.textContent="SYNTHETIC QA FIXTURE";label.style.cssText="position:fixed;bottom:5px;left:8px;z-index:1000;background:#111;color:white;padding:3px;font:11px sans-serif";document.body.append(label);});
  await page.screenshot({path:out+"/"+viewport.width+"x"+viewport.height+".png",fullPage:true});
  if(viewport.width===1672){const jpeg=await page.screenshot({type:"jpeg",quality:45});const encoded=jpeg.toString("base64");for(let offset=0;offset<encoded.length;offset+=6000)console.log("MOVERS_QA_IMAGE:"+encoded.slice(offset,offset+6000));}
  const overflow=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,offenders:[...document.querySelectorAll("body *")].filter(e=>e.getBoundingClientRect().right>innerWidth+2&&getComputedStyle(e).position!=="absolute"&&!e.closest(".studio-scroll,.mover-chart-tabs,.terminal-compact-tabs")).slice(0,12).map(e=>[e.tagName,e.className?.baseVal??String(e.className),Math.round(e.getBoundingClientRect().right)])}));assert.ok(overflow.width<=overflow.viewport+1,"Page overflow "+JSON.stringify(overflow));
  if(viewport.width>=1000){await page.getByRole("button",{name:"Preview MU chart"}).click();await page.locator('.mover-instrument .mover-ticker').filter({hasText:"MU"}).waitFor();}
  assert.deepEqual(errors,[]);
  await page.close();
 }
}finally{await browser.close();}
