import { expect, it } from "vitest";
import { shortCompanyName } from "./company-name";
it("shortens legal names without losing the company", () => {
  const names = { "NVIDIA Corporation": "NVIDIA", "Costco Wholesale Corporation": "Costco Wholesale", "JPMorgan Chase & Co.": "JPMorgan Chase", "Amazon.com, Inc.": "Amazon.com", "Eli Lilly and Company": "Eli Lilly and", "ASML Holding N.V.": "ASML", "The Home Depot, Inc.": "Home Depot", "Apple Inc. Common Stock": "Apple", "Visa Inc.": "Visa", "Advanced Micro Devices, Inc.": "Advanced Micro Devices", "Co": "Co", "Meta Platforms, Inc. - Class A Common Stock": "Meta Platforms", "Palantir Technologies Inc. - Class A Common Stock": "Palantir Technologies", "PDD Holdings Inc. - American Depositary Shares": "PDD", "Trinity Biotech plc American Depositary Shares": "Trinity Biotech", "Nomura Holdings Inc ADR American Depositary Shares": "Nomura" };
  for (const [full, short] of Object.entries(names)) expect(shortCompanyName(full)).toBe(short.replace(/ and$/, ""));
});
