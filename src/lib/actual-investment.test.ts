import { afterEach, describe, expect, it, vi } from "vitest";
import { actualInvestmentConfigStatus, ActualInvestmentError, parseInvestment, readActualInvestment } from "./actual-investment";
const overview = ["portfolio_name","retrieved_at_utc","quote_as_of_utc","reporting_currency","portfolio_value","daily_change","daily_change_pct_points","holding_count","transaction_count","purchase_totals_usd","holding_gain_loss_sum_kes","source","status"];
const holdings = ["holding_key","ticker","company","exchange","share_price_usd","shares_displayed","day_change_kes","day_change_pct_points","gain_loss_kes","return_pct_points","market_value_kes","avg_purchase_price_usd","purchase_cost_usd","retrieved_at_utc"];
const transactions = ["transaction_key","transaction_date","ticker","company","exchange","action","price_usd","shares_displayed","total_usd","currency","first_seen_at_utc"];
const history = ["retrieved_at_utc","quote_as_of_utc","portfolio_value","currency","daily_change","daily_change_pct_points","holding_count","purchase_totals_usd","holding_gain_loss_sum_kes"];
function fixture(count = 1) {return {valueRanges:[{values:[overview,["Synthetic","2026-01-01",null,"KES",100,null,null,count,0,1,null,"Test","ok"]]},{values:[holdings,["test","ZZTEST","Synthetic","NYSE",100,0.01,null,null,null,null,100,null,1]]},{values:[transactions]},{values:[history]}]};}
function configure(){
  vi.stubEnv("RADAR_INVESTMENT_ENABLED","true");
  vi.stubEnv("RADAR_INVESTMENT_SHEET_ID","1k_t_soWF7SJdw26xuDHtajo6pJAQG4WIlOB4JMa3_D0");
  vi.stubEnv("RADAR_GOOGLE_CLIENT_ID","client-id");
  vi.stubEnv("RADAR_GOOGLE_CLIENT_SECRET","client-secret");
  vi.stubEnv("RADAR_GOOGLE_REFRESH_TOKEN","refresh-token");
}
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe("private investment source",()=>{
  it("preserves fractional shares, blanks and supplied purchase amounts",()=>{const result=parseInvestment(fixture());expect(result.holdings[0].shares_displayed).toBe(0.01);expect(result.holdings[0].purchase_cost_usd).toBe(1);expect(result.holdings[0].gain_loss_kes).toBeNull();});
  it("rejects inconsistent counts",()=>expect(()=>parseInvestment(fixture(2))).toThrow());
  it("rejects malformed headers",()=>expect(()=>parseInvestment({valueRanges:[{values:[["wrong"]]},{values:[holdings]},{values:[transactions]},{values:[history]}]})).toThrow());
  it("reports configured flags without exposing credentials",()=>{
    configure();
    expect(actualInvestmentConfigStatus()).toEqual({enabled:true,sheetIdConfigured:true,googleClientIdConfigured:true,googleClientSecretConfigured:true,googleRefreshTokenConfigured:true});
  });
  it("classifies missing configuration without attempting network access",async()=>{
    vi.stubEnv("RADAR_INVESTMENT_ENABLED","false");
    const fetcher=vi.fn();
    vi.stubGlobal("fetch",fetcher);
    await expect(readActualInvestment()).rejects.toMatchObject({stage:"not_configured"});
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("classifies Google OAuth refresh failures without returning provider details",async()=>{
    configure();
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(null,{status:400})));
    await expect(readActualInvestment()).rejects.toMatchObject({stage:"google_oauth"});
  });
  it("classifies Google Sheets access failures separately from OAuth",async()=>{
    configure();
    vi.stubGlobal("fetch",vi.fn()
      .mockResolvedValueOnce(Response.json({access_token:"temporary-token"}))
      .mockResolvedValueOnce(new Response(null,{status:403})));
    await expect(readActualInvestment()).rejects.toMatchObject({stage:"google_sheets"});
  });
  it("classifies an unexpected sheet schema without returning spreadsheet values",async()=>{
    configure();
    vi.stubGlobal("fetch",vi.fn()
      .mockResolvedValueOnce(Response.json({access_token:"temporary-token"}))
      .mockResolvedValueOnce(Response.json({valueRanges:[]})));
    await expect(readActualInvestment()).rejects.toMatchObject({stage:"sheet_schema"});
  });
  it("reads the source when OAuth and Sheets access both succeed",async()=>{
    configure();
    vi.stubGlobal("fetch",vi.fn()
      .mockResolvedValueOnce(Response.json({access_token:"temporary-token"}))
      .mockResolvedValueOnce(Response.json(fixture())));
    const result=await readActualInvestment();
    expect(result.holdings).toHaveLength(1);
    expect(result.overview.portfolio_name).toBe("Synthetic");
  });
});
