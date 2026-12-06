import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
const out="overview-design-screenshots";
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 for(const [width,height] of [[1366,768],[1440,900],[390,844]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  await page.goto("http://127.0.0.1:3129/overview-design-qa",{waitUntil:"networkidle",timeout:90000});
  await page.getByText("LOCAL QA",{exact:false}).waitFor();
  await page.getByRole("textbox",{name:"Entry price ($)"}).fill("138.81");
  await page.getByText("What usually happens next",{exact:true}).click();
  await page.getByText("Indicator readings",{exact:true}).click();
  await page.getByText("Upcoming events",{exact:true}).click();
  const size=await page.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  if(size.scroll>size.client+1)throw Error("Page overflow: "+JSON.stringify(size));
  await page.screenshot({path:out+"/nvda-"+width+".png",fullPage:true});
  await page.getByText("Check this trade · NVDA",{exact:true}).scrollIntoViewIfNeeded();
  await page.screenshot({path:out+"/copilot-"+width+".png"});
  await page.close();
 }
}finally{await browser.close();}
