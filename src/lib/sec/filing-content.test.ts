import { describe, expect, it } from "vitest";
import { parseSecFilingContent, type SecFilingContentMetadata } from "./filing-content";

const metadata: SecFilingContentMetadata = {
  cik: "0000320193", form: "10-K", filed: "2026-02-12", reportDate: "2025-12-31",
  accession: "0000320193-26-000012", url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000012/report.htm",
};
const checked = "2026-03-01T09:00:00.000Z";
const context = (id: string, member?: string, start = "2025-01-01", end = "2025-12-31", cik = "0000320193", axis = "us-gaap:StatementBusinessSegmentsAxis", extra = "") =>
  `<xbrli:context id="${id}"><xbrli:entity><xbrli:identifier scheme="http://www.sec.gov/CIK">${cik}</xbrli:identifier>${member ? `<xbrli:segment><xbrldi:explicitMember dimension="${axis}">${member}</xbrldi:explicitMember>${extra}</xbrli:segment>` : ""}</xbrli:entity><xbrli:period>${start ? `<xbrli:startDate>${start}</xbrli:startDate><xbrli:endDate>${end}</xbrli:endDate>` : `<xbrli:instant>${end}</xbrli:instant>`}</xbrli:period></xbrli:context>`;
const unit = (currency = "USD") => `<xbrli:unit id="${currency}"><xbrli:measure>iso4217:${currency}</xbrli:measure></xbrli:unit>`;
const number = (ctx: string, value: string, options = 'format="ixt:num-dot-decimal" scale="6"', concept = "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax", currency = "USD") =>
  `<ix:nonFraction name="${concept}" contextRef="${ctx}" unitRef="${currency}" decimals="-6" ${options}>${value}</ix:nonFraction>`;
const bodyText = (topic: string) => `${topic} is an issuer discussion with sufficient detail to identify the substantive filing section. The company reported operating conditions in the annual filing and explained the commercial, operational and regulatory conditions affecting its business and financial performance.`;
const sections = '<table><tr><td><a href="#risks">Item 1A. Risk Factors</a></td><td>3</td></tr></table>' +
  ['Item 1. Business','Item 1A. Risk Factors','Item 7. Management’s Discussion and Analysis of Financial Condition and Results of Operations','Item 10. Directors, Executive Officers and Corporate Governance'].map((heading,i) => `<div><b>${heading}</b></div><div>${bodyText(['Business','Risk Factors','Management','Governance'][i])}</div>`).join('') +
  '<div>Item 11. Executive Compensation</div><div>Do not include this.</div>';
const wrap = (content: string, contexts="", identityForm="10-K", identityDate="December 31, 2025", identifier="0000320193") =>
  `<html xmlns:ix="http://www.xbrl.org/2013/inlineXBRL" xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:xbrldi="http://xbrl.org/2006/xbrldi" xmlns:dei="http://xbrl.sec.gov/dei/2025" xmlns:us-gaap="http://fasb.org/us-gaap/2025" xmlns:ifrs-full="https://xbrl.ifrs.org/taxonomy/2025-03-27/ifrs-full" xmlns:srt="http://fasb.org/srt/2025" xmlns:iso4217="http://www.xbrl.org/2003/iso4217" xmlns:ixt="http://www.xbrl.org/inlineXBRL/transformation/2020-02-12" xmlns:issuer="https://example.test/20251231"><head></head><body><div style="display:none"><ix:header><ix:hidden><ix:nonNumeric name="dei:DocumentType" contextRef="base">${identityForm}</ix:nonNumeric><ix:nonNumeric name="dei:EntityCentralIndexKey" contextRef="base">${identifier}</ix:nonNumeric><ix:nonNumeric name="dei:DocumentPeriodEndDate" contextRef="base" format="ixt:date-monthname-day-year-en">${identityDate}</ix:nonNumeric></ix:hidden><ix:resources>${context("base")}${contexts}${unit()}${unit('EUR')}</ix:resources></ix:header></div>${content}</body></html>`;

describe("SEC annual filing content", () => {
  it("extracts actual canonical narrative and explicitly dimensioned same-year numeric facts, with filing provenance", () => {
    const result = parseSecFilingContent(wrap(sections + number('business','1,250') + number('geo','2.5','format="ixt:num-dot-decimal" scale="6"'),context('business','issuer:AmericasOperationsMember') + context('geo','issuer:EuropeMember','2025-01-01','2025-12-31','320193','srt:StatementGeographicalAxis')),metadata,checked);
    expect(result).toMatchObject({status:'ok',source:'SEC EDGAR annual report',sourceUrl:metadata.url,cik:metadata.cik,asOf:metadata.reportDate,retrievedAt:checked,narratives:{status:'ok'},segments:{status:'ok'}});
    expect(result.narratives.sections.map(s=>s.id)).toEqual(['business','risks','management','governance']);
    expect(result.narratives.sections.find(s=>s.id==='risks')?.excerpt).toContain('Risk Factors is an issuer discussion');
    expect(result.narratives.sections.find(s=>s.id==='governance')?.excerpt).not.toContain('Do not include this');
    expect(result.segments.records).toEqual(expect.arrayContaining([
      expect.objectContaining({concept:'us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax',dimension:'us-gaap:StatementBusinessSegmentsAxis',member:'issuer:AmericasOperationsMember',value:1250000000,unit:'USD',periodStart:'2025-01-01',periodEnd:'2025-12-31'}),
      expect.objectContaining({member:'issuer:EuropeMember',value:2500000,dimension:'srt:StatementGeographicalAxis'})
    ]));
  });
  it("rejects foreign/mismatched issuer, period, form, untrusted paths and non-annual forms", () => {
    for (const [html, meta] of [[wrap(sections,'','10-K','December 31, 2024'),metadata],[wrap(sections,'','10-K','December 31, 2025','0000123456'),metadata],[wrap(sections,'','20-F'),metadata],[wrap(sections),{...metadata,url:'https://not-sec.gov/Archives/edgar/data/320193/000032019326000012/report.htm'}],[wrap(sections),{...metadata,url:metadata.url.replace('320193/','999/')}],[wrap(sections),{...metadata,form:'10-K/A'}]] as [string,SecFilingContentMetadata][]) {
      const result = parseSecFilingContent(html,meta,checked);
      expect(result.status).toBe('unavailable');
      expect(result.narratives.sections).toEqual([]);
      expect(result.segments.records).toEqual([]);
    }
  });
  it("never invents segments from consolidated facts, wrong periods, typed/multi-axis or foreign contexts", () => {
    const contexts = context('short','issuer:Member','2025-10-01') + context('future','issuer:Member','2026-01-01','2026-12-31') + context('foreign','issuer:Member','2025-01-01','2025-12-31','999') + context('multi','issuer:Member','2025-01-01','2025-12-31','320193','us-gaap:StatementBusinessSegmentsAxis','<xbrldi:explicitMember dimension="srt:StatementGeographicalAxis">issuer:EuropeMember</xbrldi:explicitMember>');
    const result = parseSecFilingContent(wrap(sections + ['base','short','future','foreign','multi'].map(id=>number(id,'1')).join(''),contexts),metadata,checked);
    expect(result.status).toBe('partial');
    expect(result.segments).toMatchObject({status:'unavailable',records:[]});
  });
  it("preserves ISO currency, sign, instant balance-sheet facts and conflicts without silently assuming USD", () => {
    const contexts = context('eur','issuer:EuropeMember')+context('assets','issuer:EuropeMember','','2025-12-31')+context('conflicting','issuer:OtherMember');
    const html = wrap(sections + number('eur','1.234,5','format="ixt:num-comma-decimal" scale="3" sign="-"','us-gaap:OperatingIncomeLoss','EUR')+number('assets','10','scale="6"','us-gaap:Assets')+number('conflicting','1')+number('conflicting','2')+number('eur','3,4','format="unknown:unknown"','us-gaap:GrossProfit','EUR'),contexts);
    const result = parseSecFilingContent(html,metadata,checked);
    expect(result.segments.status).toBe('partial');
    expect(result.segments.records).toHaveLength(2);
    expect(result.segments.records).toEqual(expect.arrayContaining([expect.objectContaining({value:-1234500,unit:'EUR',concept:'us-gaap:OperatingIncomeLoss'}),expect.objectContaining({value:10000000,unit:'USD',periodStart:null,concept:'us-gaap:Assets'})]));
  });
  it("does not treat table-of-contents links, hidden, or script text as actual narratives", () => {
    const result = parseSecFilingContent(wrap('<table><tr><td>Item 1A. Risk Factors</td></tr></table><div style="display:none"><div>Item 1A. Risk Factors</div><p>'+bodyText('Hidden')+'</p></div><script>Item 1A. Risk Factors '+bodyText('Script')+'</script>'),metadata,checked);
    expect(result.narratives.status).toBe('unavailable');
    expect(result.narratives.sections).toEqual([]);
  });
  it("identifies 20-F canonical sections and reports incomplete extracts honestly", () => {
    const text = '<div>Item 3. Key Information</div><p>D. Risk Factors</p><p>'+bodyText('Risks')+'</p><p>Item 4. Information on the Company</p><p>'+bodyText('Business')+'</p><p>Item 5. Operating and Financial Review and Prospects</p><p>'+bodyText('Management')+'</p><p>Item 6. Directors, Senior Management and Employees</p><p>'+bodyText('Governance')+'</p>';
    const result = parseSecFilingContent(wrap(text,'','20-F'),{...metadata,form:'20-F'},checked);
    expect(result.narratives.status).toBe('ok');
    expect(result.narratives.sections.map(s=>s.id)).toEqual(['business','risks','management','governance']);
    expect(result.segments.status).toBe('unavailable');
  });
  it("preserves reported IFRS revenue and exact context/member evidence for a foreign issuer",()=>{
    const ctx=context('foreignSegment','issuer:EuropeMember','2025-01-01','2025-12-31','320193','ifrs-full:GeographicalAreasAxis');
    const result=parseSecFilingContent(wrap(number('foreignSegment','12.4','format="ixt:num-dot-decimal" scale="6"','ifrs-full:Revenue','EUR'),ctx,'20-F'),{...metadata,form:'20-F'},checked);
    expect(result.segments).toMatchObject({status:'ok',records:[{concept:'ifrs-full:Revenue',metric:'Revenue',dimension:'ifrs-full:GeographicalAreasAxis',member:'issuer:EuropeMember',memberNamespace:'https://example.test/20251231',contextRef:'foreignSegment',decimals:'-6',unit:'EUR',value:12400000}]});
  });
  it("rejects repeated context IDs and false taxonomy namespaces",()=>{
    const contexts=context('dupe','issuer:OneMember')+context('dupe','issuer:TwoMember')+context('fake','issuer:OtherMember');
    const forged=number('fake','9').replace('<ix:nonFraction ','<ix:nonFraction xmlns:us-gaap="https://not-fasb.example/2025" ');
    const result=parseSecFilingContent(wrap(number('dupe','1')+forged,contexts),metadata,checked);
    expect(result.segments.records).toEqual([]);
    expect(result.segments.status).toBe('unavailable');
  });
  it("caps inputs and refuses invalid metadata timestamps", () => {
    expect(parseSecFilingContent("x".repeat(15_000_001),metadata,checked).status).toBe("unavailable");
    expect(parseSecFilingContent(wrap(sections),metadata,"not-a-date").status).toBe("unavailable");
  });
});
