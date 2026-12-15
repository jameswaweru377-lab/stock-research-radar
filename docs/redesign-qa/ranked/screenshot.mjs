import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {chromium} from "playwright";
const out=process.env.RADAR_RANKED_SCREENSHOTS??"/tmp/ranked-screenshots";
await mkdir(out,{recursive:true});
const browser=await chromium.launch({args:["--no-sandbox"]});
try{
 for(const width of [1672,1440,1280,1024,768,390]){
  const page=await browser.newPage({viewport:{width,height:941}});
  await page.route("**/api/account",route=>route.fulfill({json:{account:{id:"test",email:"example@example.com",name:"James Example"}}}));
  await page.route("**/api/exchange-rate",route=>route.fulfill({json:{rate:130,updatedAt:"2026-12-15T00:00:00Z"}}));
  const sidebarGeometry=()=>page.evaluate(()=>{const sidebar=document.querySelector(".terminal-sidebar"),link=sidebar.querySelector(".terminal-nav-desktop > a"),icon=link.querySelector("svg");return {width:Math.round(sidebar.getBoundingClientRect().width),font:getComputedStyle(link).fontSize,icon:Math.round(icon.getBoundingClientRect().width),row:Math.round(link.getBoundingClientRect().height)};});
  let marketSidebar=null;
  if(width>=1101){await page.goto("http://127.0.0.1:3129/market-analysis?mode=regular&page=1");await page.locator("[data-markets-ref] .terminal-sidebar").waitFor();marketSidebar=await sidebarGeometry();}
  await page.goto("http://127.0.0.1:3129/ranked");
  await page.locator(".mover-profile-trigger").waitFor();
  if(marketSidebar){const rankedSidebar=await sidebarGeometry();assert.deepEqual(rankedSidebar,marketSidebar,"Ranked sidebar must match Markets dimensions");console.log("Sidebar geometry "+JSON.stringify({width,rankedSidebar,marketSidebar}));}
  // The local environment has no listings Worker. Inject synthetic table geometry for CSS-only verification.
  await page.locator(".rk-panel").evaluate(panel=>{
   panel.innerHTML='<div class="rk-scroll studio-scroll" role="region" aria-label="Synthetic table"><table class="rk-table"><thead><tr>'+["#","Company","Industry","Last Close","Last Day","Since Rank","Profit","Revenue Growth","P/E","12 Month Trend","New Shares","Quality Rank","Watchlist"].map(v=>'<th>'+v+'</th>').join("")+'</tr></thead><tbody>'+Array.from({length:10},(_,i)=>'<tr><td><span class="rk-rank">'+(i+1)+'</span></td><th><a class="rk-company"><span style="width:36px;flex:none">QA</span><span class="rk-symbol-stack"><b>TEST</b><span class="rk-ticker rk-rising">Rising</span></span></a></th><td class="rk-industry" title="Petroleum and Natural Gas">Petroleum and Gas</td><td class="rk-num">KSh 123,456.78</td><td class="rk-num">+1.23%</td><td class="rk-num"><span class="since-notes"><span>−12.1%</span><span class="since-flag">Since rank</span></span></td>'+["96","+12%","13.2","+45%","98","100","☆"].map(v=>'<td class="rk-num">'+v+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
  });
  const geometry=()=>page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,table:document.querySelector(".rk-scroll").clientWidth,tableScroll:document.querySelector(".rk-scroll").scrollWidth}));
  const g=await geometry();
  await page.screenshot({path:out+"/"+width+".png"});
  assert.ok(g.document<=g.viewport+1,JSON.stringify(g));
  if(width>=1280)assert.ok(g.tableScroll<=g.table+1,"Unnecessary table scrolling at "+width+": "+JSON.stringify(g));
  if(width>=1101){const toggle=page.getByRole("button",{name:"Collapse sidebar"});await toggle.click();await page.getByRole("button",{name:"Expand sidebar"}).waitFor({state:"visible"});const collapsed=await geometry();assert.ok(collapsed.table>g.table,"Collapsing sidebar must create usable table space");await page.getByRole("button",{name:"Expand sidebar"}).click();}
  const size=page.getByRole("button",{name:"Company size: All Sizes"});
  await size.click();await page.getByRole("menu",{name:"Company size"}).waitFor();
  assert.ok(await page.getByText("Market-cap data is not available",{exact:false}).isVisible());
  await page.keyboard.press("Escape");
  const rank=page.getByRole("button",{name:"Minimum rank: All Ranks"});
  await rank.click();await page.getByRole("menu",{name:"Minimum rank"}).waitFor();
  const bounds=await page.getByRole("menu",{name:"Minimum rank"}).boundingBox();
  assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1,"Menu must stay inside viewport");
  await page.screenshot({path:out+"/"+width+"-menu.png"});
  await page.keyboard.press("Escape");
  assert.equal(await rank.getAttribute("aria-expanded"),"false");
  if(width===1672){await rank.click();await page.getByRole("menuitemradio",{name:"70 and above"}).click();await page.waitForURL("**/ranked?min=70");}
  if(width===1672||width===390){await page.getByRole("tab",{name:"ETFs",exact:true}).click();await page.waitForURL("**/ranked?view=etfs");await page.getByRole("heading",{name:"Ranked ETFs"}).waitFor();assert.equal(await page.getByRole("tab",{name:"ETFs",exact:true}).getAttribute("aria-selected"),"true");assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:out+"/"+width+"-etfs.png"});await page.getByRole("tab",{name:"Companies",exact:true}).click();await page.getByRole("heading",{name:"Ranked Companies"}).waitFor();}
  await page.close();
 }
}finally{await browser.close();}
