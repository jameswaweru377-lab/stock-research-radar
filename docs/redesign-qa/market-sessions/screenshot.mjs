import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
const browser=await chromium.launch({headless:true});
try{
 await mkdir("market-session-screenshots",{recursive:true});
 for(const [width,height] of [[1366,768],[1440,900],[1182,1920],[390,844]]){
  const page=await browser.newPage({viewport:{width,height},colorScheme:"dark"});
  // The fixture is self-contained: without the sign-in service some live requests never settle, so answer them here.
  await page.route("**/api/**",route=>route.fulfill({status:503,json:{status:"unavailable"}}));
  await page.goto("http://127.0.0.1:3129/market-session-qa",{waitUntil:"networkidle",timeout:90000});
  await page.getByText("LOCAL QA · SYNTHETIC FIXTURE · NOT LIVE MARKET DATA").waitFor();
  await page.getByRole("heading",{name:"After hours",exact:true}).waitFor();
  await page.evaluate(()=>document.fonts.ready);
  if(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth))throw Error("Horizontal page overflow at "+width);
  if(width>1000&&await page.locator("table").first().evaluate(t=>t.scrollWidth>t.parentElement.clientWidth+1))throw Error("Session table does not fit at "+width);
  await page.screenshot({path:`market-session-screenshots/${width}x${height}.png`});
  const controls=await page.locator("form.market-search-row").first().locator("input[type=search],summary").evaluateAll(nodes=>nodes.map(n=>({y:n.getBoundingClientRect().y,height:n.getBoundingClientRect().height})));
  if(controls.length!==2||controls.some(c=>Math.abs(c.height-controls[0].height)>1||Math.abs(c.y-controls[0].y)>1))throw Error("Misaligned search controls "+JSON.stringify(controls));
  await page.getByText("Filters").click();
  await page.getByText("Sort by",{exact:true}).waitFor();
  if(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth))throw Error("Filter panel overflow at "+width);
  await page.screenshot({path:`market-session-screenshots/${width}x${height}-filters.png`});
  await page.getByText("LOCAL QA · SYNTHETIC FIXTURE · NOT LIVE MARKET DATA", {exact:true}).click();
  await page.getByText("Sort by",{exact:true}).waitFor({state:"hidden",timeout:3000});
  await page.getByRole("region",{name:"LOCAL QA Movers table"}).scrollIntoViewIfNeeded();
  await page.screenshot({path:`market-session-screenshots/${width}x${height}-movers.png`});
  console.log(width+" ok");
  await page.close();
 }
 const directory=await browser.newPage({viewport:{width:920,height:780},colorScheme:"dark"});
 await directory.route("**/api/**",route=>route.fulfill({status:503,json:{status:"unavailable"}}));
 await directory.goto("http://127.0.0.1:3129/market-session-qa?directory=1",{waitUntil:"networkidle",timeout:90000});
 const region=directory.getByRole("region",{name:"US market listings",exact:true});
 const pager=directory.getByRole("navigation",{name:"Market listing pages"});
 if(await region.locator("tbody tr").count()!==30)throw Error("Markets directory did not render its full page");
 if(await region.locator('th[aria-sort="descending"]').innerText()!=="Market cap ↓")throw Error("Market cap should be the default order");
 if((await pager.innerText()).replace(/\s+/g," ").trim()!=="← Previous Next →")throw Error("Markets pager should show only Previous and Next");
 const firstRow=region.locator("tbody tr").first();
 await firstRow.scrollIntoViewIfNeeded();
 const state=await region.evaluate(el=>({hidden:getComputedStyle(el).scrollbarWidth==="none",overflow:el.scrollWidth>el.clientWidth,tab:el.tabIndex}));
 if(!state.hidden||!state.overflow||state.tab!==0)throw Error("Markets horizontal scrolling is not accessible: "+JSON.stringify(state));
 const box=await region.boundingBox(),rowBox=await firstRow.boundingBox();
 if(!box||!rowBox)throw Error("Market directory missing");
 const x=box.x+box.width*.75,y=rowBox.y+rowBox.height/2;
 const hit=await directory.evaluate(([x,y])=>Boolean(document.elementFromPoint(x,y)?.closest(".markets-directory-scroll")),[x,y]);
 if(!hit)throw Error("Drag must begin inside a visible Markets row");
 await directory.mouse.move(x,y);
 await directory.mouse.down();
 await directory.mouse.move(x-160,y,{steps:8});
 await directory.mouse.up();
 if(await region.evaluate(el=>el.scrollLeft)<=0)throw Error("Dragging the Markets directory did not scroll it");
 await directory.close();
}finally{await browser.close();}
