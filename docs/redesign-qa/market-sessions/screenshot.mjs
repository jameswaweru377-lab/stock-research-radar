import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
const browser=await chromium.launch({headless:true});
try{
 await mkdir("market-session-screenshots",{recursive:true});
 for(const [width,height] of [[1366,768],[1440,900],[390,844]]){
  const page=await browser.newPage({viewport:{width,height},colorScheme:"dark"});
  // The fixture is self-contained: without the sign-in service some live requests never settle, so answer them here.
  await page.route("**/api/**",route=>route.fulfill({status:503,json:{status:"unavailable"}}));
  await page.goto("http://127.0.0.1:3129/market-session-qa",{waitUntil:"networkidle",timeout:90000});
  await page.getByText("LOCAL QA · SYNTHETIC FIXTURE · NOT LIVE MARKET DATA").waitFor();
  await page.getByRole("heading",{name:"After hours",exact:true}).waitFor();
  await page.evaluate(()=>document.fonts.ready);
  if(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth))throw Error("Horizontal page overflow at "+width);
  await page.screenshot({path:`market-session-screenshots/${width}x${height}.png`});
  const controls=await page.locator("form").filter({has:page.getByRole("button",{name:"Search",exact:true})}).first().locator("input[type=search],summary,button").evaluateAll(nodes=>nodes.map(n=>({y:n.getBoundingClientRect().y,height:n.getBoundingClientRect().height})));
  if(controls.length!==3||controls.some(c=>Math.abs(c.height-controls[0].height)>1||Math.abs(c.y-controls[0].y)>1))throw Error("Misaligned search controls "+JSON.stringify(controls));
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
}finally{await browser.close();}
