import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
const browser=await chromium.launch({headless:true});
try{
 await mkdir("market-session-screenshots",{recursive:true});
 for(const [width,height] of [[1366,768],[390,844]]){
  const page=await browser.newPage({viewport:{width,height},colorScheme:"dark"});
  await page.goto("http://127.0.0.1:3129/market-session-qa");
  await page.getByText("LOCAL QA · SYNTHETIC FIXTURE · NOT LIVE MARKET DATA").waitFor();
  await page.getByRole("heading",{name:"After hours",exact:true}).waitFor();
  await page.evaluate(()=>document.fonts.ready);
  if(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth))throw Error("Horizontal page overflow at "+width);
  await page.screenshot({path:`market-session-screenshots/${width}x${height}.png`});
  await page.getByText("Filters").click();
  await page.getByText("Sort by").waitFor();
  if(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth))throw Error("Filter panel overflow at "+width);
  await page.screenshot({path:`market-session-screenshots/${width}x${height}-filters.png`});
  await page.close();
 }
}finally{await browser.close();}
