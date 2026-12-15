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
  await page.goto("http://127.0.0.1:3129/ranked");
  await page.locator(".mover-profile-trigger").waitFor();
  // The local environment has no listings Worker. Inject synthetic table geometry for CSS-only verification.
  await page.locator(".rk-panel").evaluate(panel=>{
   panel.innerHTML='<div class="rk-scroll studio-scroll" role="region" aria-label="Synthetic table"><table class="rk-table"><thead><tr>'+["#","Company","Industry","Last Close","Last Day","Since Rank","Profit","Revenue Growth","P/E","12 Month Trend","New Shares","Quality Rank","Watchlist"].map(v=>'<th>'+v+'</th>').join("")+'</tr></thead><tbody>'+Array.from({length:10},(_,i)=>'<tr><td><span class="rk-rank">'+(i+1)+'</span></td><th><a class="rk-company"><span style="width:36px;flex:none">QA</span><span><b>Long Synthetic Company Name</b><span class="rk-ticker">TEST</span></span></a></th><td class="rk-industry">Petroleum and Natural Gas</td><td class="rk-num">KSh 123,456.78</td><td class="rk-num">+1.23%</td><td class="rk-num"><span class="since-notes"><span>−12.1%</span><span class="since-flag">Since rank</span></span></td>'+["96","+12%","13.2","+45%","98","100","☆"].map(v=>'<td class="rk-num">'+v+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
  });
  const geometry=()=>page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,table:document.querySelector(".rk-scroll").clientWidth,tableScroll:document.querySelector(".rk-scroll").scrollWidth}));
  const g=await geometry();
  await page.screenshot({path:out+"/"+width+".png"});
  assert.ok(g.document<=g.viewport+1,JSON.stringify(g));
  if(width>=1280)assert.ok(g.tableScroll<=g.table+1,"Unnecessary table scrolling at "+width+": "+JSON.stringify(g));
  if(width>=1101){const toggle=page.getByRole("button",{name:"Collapse sidebar"});await toggle.click();await page.getByRole("button",{name:"Expand sidebar"}).waitFor({state:"visible"});const collapsed=await geometry();assert.ok(collapsed.table>g.table,"Collapsing sidebar must create usable table space");await page.getByRole("button",{name:"Expand sidebar"}).click();}
  await page.close();
 }
}finally{await browser.close();}
