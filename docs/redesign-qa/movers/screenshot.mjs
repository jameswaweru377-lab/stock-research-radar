import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {chromium} from "playwright";
const out=process.env.RADAR_MOVERS_SCREENSHOTS??"movers-screenshots";
const base=process.env.RADAR_MOVERS_QA_URL??"http://127.0.0.1:3129";
const now=new Date("2026-12-15T18:00:00Z");
const bars=Array.from({length:150},(_,i)=>{const open=145+i*.025+Math.sin(i/7)*.4;const close=open+Math.sin(i*3)*.13;return {timestamp:new Date(+now-(150-i)*60000).toISOString(),open,close,high:Math.max(open,close)+.09,low:Math.min(open,close)-.09,volume:10000+(i*137)%16000}});
const row=(symbol,name,price,percentChange)=>({symbol,name,exchange:"NASDAQ",price,percentChange,change:price-price/(1+percentChange/100),volume:3200000,turnover:90000000,splitAdjusted:false,windowMoves:{1:.18,2:.37,5:-1.05,10:1.26,15:2.09,45:3.81,120:4.52}});
const result={status:"ok",source:"Synthetic QA fixture",feed:"SIP",session:"regular",sessionDate:"2026-12-15",lastUpdated:now.toISOString(),checkedAt:now.toISOString(),windowAsOf:now.toISOString(),windowFeed:"iex",gainers:[row("NVDA","NVIDIA Corporation",149.82,4.52),row("MU","Micron Technology",118.39,4.38),{...row("AMD","Advanced Micro Devices",170,3),windowMoves:{}}],losers:[row("AAPL","Apple Inc.",200,-3),row("MSFT","Microsoft Corporation",450,-2)],coverage:{}};
await mkdir(out,{recursive:true});
const browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE,chromiumSandbox:true}:{args:["--no-sandbox"]});
try{
 for(const viewport of [{width:1672,height:941},{width:1920,height:1080},{width:2560,height:1440},{width:1348,height:926},{width:1182,height:1920},{width:390,height:844}]){
  const page=await browser.newPage({viewport,hasTouch:viewport.width<600});
  await page.clock.setFixedTime(now);
  await page.route("**/api/**",route=>{
   const u=new URL(route.request().url());
   if(u.pathname==="/api/market-movers")return route.fulfill({json:result});
   if(u.pathname==="/api/market/chart")return route.fulfill({json:{status:"ok",bars,source:"Synthetic QA fixture",delay:"Synthetic QA fixture"}});
   if(u.pathname==="/api/market/display-quotes")return route.fulfill({json:{status:"ok",quotes:{NVDA:{symbol:"NVDA",price:143.35,change:2,changePercent:1.41,date:"2026-12-14",volume:90000000,source:"Completed SIP session"}}}});
   if(u.pathname==="/api/account")return route.fulfill({json:{accountId:"fixture",symbols:[],volatileSymbols:[]}});
   return route.fulfill({status:503,json:{status:"unavailable"}});
  });
  const errors=[];page.on("pageerror",e=>errors.push(String(e)));
  await page.goto(base+"/market-movers");
  const table=page.getByRole("region",{name:"Top gainers table",exact:true});
  await table.getByRole("link",{name:/MU/}).first().waitFor();
  assert.equal(await table.getByRole("columnheader",{name:"Session change",exact:true}).count(),1,"Session change has its own column");
  assert.equal(await table.getByRole("columnheader",{name:"Company",exact:true}).count(),1,"Company has its own column");
  assert.equal(await page.getByText("Regular U.S. session · Tue, 15 Dec 2026",{exact:true}).count(),2,"Board and table show the dated US session");
  const links=table.locator("tbody th a[href^='/stocks/']");
  const positions=await links.evaluateAll(items=>items.map(item=>item.getBoundingClientRect().left));
  assert.ok(positions.length>=3&&positions.every(x=>Math.abs(x-positions[0])<=1),"Stock links line up across rows");
  assert.equal(await table.locator('tbody td [aria-label="Intraday changes unavailable"]').count(),1,"The missing windows row has one placeholder");
  const headings=await table.getByRole("columnheader").allTextContents();
  assert.deepEqual(headings.slice(1,5),["1m","5m","15m","45m"],"Four consecutive time-window columns");
  assert.equal(headings.at(-1),"Move","Session change is the last column");
  const intervals=table.locator("tbody tr").first().locator("[data-mover-interval]");
  assert.deepEqual(await intervals.allTextContents(),["+0.18%","−1.05%","+2.09%","+3.81%"]);
  assert.ok(await intervals.evaluateAll(items=>items.every((cell,i)=>i===0||cell.getBoundingClientRect().left>items[i-1].getBoundingClientRect().left)),"Every interval sits to the right of the previous one");
  for(const side of ["Falling","Rising"])assert.equal(await page.getByRole("region",{name:side,exact:true}).count(),0,side+" bars are removed from the Movers page");
  assert.equal(await page.getByRole("heading",{name:"Who jumped and who fell",exact:true}).count(),1,"Session heading remains");
  assert.equal(await page.getByRole("group",{name:"Which hours",exact:true}).count(),1,"Session controls remain");
  assert.equal(await page.getByRole("region",{name:"A closer look",exact:true}).count(),0,"The movers page is the full list only");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Page must not overflow viewport");
  if(viewport.width>1000)assert.ok(await table.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Movers table must fit at "+viewport.width);
  if(viewport.width<600){
   const delta=await table.evaluate(el=>{
    const today=el.querySelector("tbody tr td:last-child");
    const edge=today.getBoundingClientRect().right;
    el.scrollLeft=el.scrollWidth;
    const result={scrolled:el.scrollLeft, drift:Math.abs(today.getBoundingClientRect().right-edge)};
    el.scrollLeft=0;
    return result;
   });
   assert.ok(delta.scrolled>0&&delta.drift<=2,"Session change stays pinned while the intervals scroll");
  }
  await page.evaluate(()=>{const label=document.createElement("div");label.textContent="SYNTHETIC QA FIXTURE";label.style.cssText="position:fixed;bottom:5px;left:8px;z-index:1000;background:#111;color:white;padding:3px;font:11px sans-serif";document.body.append(label);});
  await page.screenshot({path:out+"/"+viewport.width+"x"+viewport.height+".png",fullPage:true});
  assert.deepEqual(errors,[]);
  await page.close();
 }
}finally{await browser.close();}
