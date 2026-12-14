import {describe,expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {SinceNotes} from "./since-notes";

describe("since-ranking notes",()=>{
 it("shows the change, a linked results note and a big-fall note",()=>{
  const html=renderToStaticMarkup(<SinceNotes row={{base:100,baseDay:"2026-11-30",last:85,lastDay:"2026-12-11",change:-0.15,worst:{day:"2026-12-10",change:-0.11},
   results:[{date:"2026-12-09",accepted:"2026-12-09T16:05:00.000Z",form:"8-K",url:"https://www.sec.gov/Archives/edgar/data/1/2/a.htm"}],checkedAt:null}}/>);
  expect(html).toContain("−15.0%");
  expect(html).toContain('href="https://www.sec.gov/Archives/edgar/data/1/2/a.htm"');
  expect(html).toContain("Results 9 Dec");
  expect(html).toContain("−11.0% on 10 Dec");
  expect(html).not.toMatch(/\b(sell|buy)\b(?! signals)/i);
 });
 it("shows a dash when nothing is measured yet",()=>{
  expect(renderToStaticMarkup(<SinceNotes row={null}/>)).toContain("—");
 });
});
