import {describe,expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {BrowserAnalystView} from "./browser-analyst";
const props={busy:null,result:null,verification:"not-tested" as const,onCheck:()=>{},onRun:()=>{},onDiagnostic:()=>{},onCancel:()=>{}};
describe("browser AI readiness controls",()=>{
 it("disables inference when the browser API is absent while showing deterministic analysis remains available",()=>{
  const html=renderToStaticMarkup(<BrowserAnalystView {...props} availability="unsupported"/>);
  expect(html).toMatch(/disabled=""[^>]*>Run synthetic device test/);
  expect(html).toMatch(/disabled=""[^>]*>Generate local AI focus/);
  expect(html).toContain("Deterministic analysis remains available");
 });
 it("shows that availability is not proof of successful model inference",()=>{
  const html=renderToStaticMarkup(<BrowserAnalystView {...props} availability="available"/>);
  expect(html).toContain("Inference not yet verified on this page");
  expect(html).not.toContain("Inference validated on this page");
 });
 it("requires an explicit download and test action if the browser reports downloadable",()=>{
  const html=renderToStaticMarkup(<BrowserAnalystView {...props} availability="downloadable"/>);
  expect(html).toContain("Download model and run synthetic device test");
  expect(html).not.toMatch(/disabled=""[^>]*>Download model and run synthetic device test/);
  expect(html).toContain("No model download starts on a readiness check");
 });
 it("reports validated inference separately from market accuracy",()=>{
  const html=renderToStaticMarkup(<BrowserAnalystView {...props} availability="available" verification="validated"/>);
  expect(html).toContain("Inference validated on this page");
  expect(html).toContain("This does not validate market predictions or data coverage");
 });
});
