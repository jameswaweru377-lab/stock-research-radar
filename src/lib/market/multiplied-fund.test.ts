import { expect, it } from "vitest";
import { isMultipliedFund } from "./multiplied-fund";

it("finds funds that multiply or reverse a move", () => {
  for (const name of ["T-Rex 2X Long MSTR Daily Target ETF", "Tradr 2X Short NBIS Daily ETF", "2x Ether ETF", "Direxion Daily Semiconductor Bull 3X Shares", "ProShares UltraPro QQQ", "ProShares UltraShort S&P500", "T-Rex 2X Inverse NVIDIA", "ProShares Short QQQ", "GraniteShares 1.5x Long COIN Daily ETF"]) expect(isMultipliedFund(name), name).toBe(true);
});
it("leaves companies and ordinary funds alone", () => {
  for (const name of ["10x Genomics, Inc.", "Ultra Clean Holdings, Inc.", "Ultragenyx Pharmaceutical Inc.", "Vanguard Short-Term Bond ETF", "JPMorgan Ultra-Short Income ETF", "SPDR S&P 500 ETF Trust", "Bear Creek Mining", "NVIDIA Corporation", "X Financial"]) expect(isMultipliedFund(name), name).toBe(false);
});
