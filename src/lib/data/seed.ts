import type { StockDetail } from "./types";
import { unavailable } from "./quality";

const profiles = [
  ["EXEL", "Exelixis", "Healthcare", "Biotechnology", "How much of the thesis depends on the existing oncology franchise?", "Check product concentration and whether newer programs can diversify revenue."],
  ["EPAM", "EPAM Systems", "Technology", "IT services", "Can demand for digital engineering support a recovery in growth?", "Check client spending, utilization and free cash flow conversion."],
  ["ANF", "Abercrombie & Fitch", "Consumer discretionary", "Apparel retail", "Can the brands sustain demand without heavier discounts?", "Check inventories, comparable sales and product margins."],
  ["SN", "SharkNinja", "Consumer discretionary", "Household appliances", "Which product categories can sustain profitable growth?", "Check retailer exposure, inventory and the cost of expansion."],
  ["TGTX", "TG Therapeutics", "Healthcare", "Biotechnology", "How durable is uptake of its multiple sclerosis therapy?", "Check product concentration, competition and access."],
  ["VNT", "Vontier", "Industrials", "Mobility technology", "Which operations generate durable recurring cash flow?", "Check leverage, the revenue mix and demand from fuel retailers."],
  ["KNSA", "Kiniksa Pharmaceuticals", "Healthcare", "Biotechnology", "Can the commercial franchise support continued pipeline investment?", "Check cash runway, trial outcomes and commercialization costs."],
  ["CGON", "CG Oncology", "Healthcare", "Biotechnology", "What evidence would change the risk assessment for its lead bladder cancer program?", "Check trial design, regulatory milestones and financing needs."],
  ["CHKP", "Check Point Software Technologies", "Technology", "Cybersecurity", "Can recurring security sales translate into sustained growth?", "Check competition, retention indicators and margins."],
  ["BBIO", "BridgeBio Pharma", "Healthcare", "Biotechnology", "What does commercial execution need to deliver to fund the pipeline?", "Check uptake, financing obligations and clinical milestones."],
  ["SNDK", "Sandisk", "Technology", "Flash storage", "How sensitive are earnings to shifts in flash memory supply and demand?", "Check pricing, inventories and capital investment across the cycle."],
  ["NVDA", "NVIDIA", "Technology", "Semiconductors", "Can growth in accelerated computing translate into durable earnings and cash flow?", "Check demand concentration, competition, supply and leadership developments."],
  ["MRNA", "Moderna", "Healthcare", "Biotechnology", "Can its clinical pipeline and commercial products sustain cash flow?", "Check trial results, regulatory decisions, liquidity and financing needs."],
  ["AAPL", "Apple", "Technology", "Consumer electronics", "Can device sales and services support sustainable profits?", "Check product concentration, consumer demand, services economics and regulatory exposure."],
  ["MSFT", "Microsoft", "Technology", "Enterprise software", "Can enterprise and cloud demand support capital investment?", "Check capital intensity, cloud growth, competition and regulatory risk."],
  ["AMD", "Advanced Micro Devices", "Technology", "Semiconductors", "Can compute product demand translate into sustainable margins?", "Check design wins, competition, inventory and cyclicality."],
  ["COST", "Costco Wholesale", "Consumer staples", "Broadline retail", "Can membership renewals and sales sustain cash flow at the current valuation?", "Check store economics, membership trends and margins."],
  ["WMT", "Walmart", "Consumer staples", "Broadline retail", "Can retail growth and efficiency sustain cash generation?", "Check inventory, wage costs, product mix and competition."],
  ["JPM", "JPMorgan Chase", "Financials", "Diversified banks", "How resilient are earnings under changing credit and interest-rate conditions?", "Check capital ratios, credit losses and funding rather than comparing bank leverage to industrial businesses."],
  ["XOM", "Exxon Mobil", "Energy", "Integrated oil and gas", "How sensitive is cash generation to commodity prices and capital spending?", "Check commodity-price exposure, project returns and transition risk."],
] as const;

export const researchProfiles: StockDetail[] = profiles.map(([symbol, name, sector, industry, question, risk]) => ({
  symbol, name, sector, industry, question, risk,
  price: unavailable("Market prices", "No approved quote feed is connected."),
  return1y: unavailable("Market prices", "Comparable split-adjusted historical closes are unavailable."),
}));

export const researchSymbols = profiles.map(([symbol]) => symbol);
