export type SecTickerRecord = { cik_str: number; ticker: string; title: string };
export type SecObservation = {
  end: string; val: number; accn?: string; fy?: number; fp?: string; form?: string;
  filed?: string; start?: string; frame?: string;
};
export type SecFactTag = { label?: string; units?: Record<string, SecObservation[]> };
export type SecCompanyFactsPayload = {
  cik: number;
  entityName: string;
  facts: Record<string, Record<string, SecFactTag>>;
};
export type SecCompanyTickersPayload = Record<string, SecTickerRecord>;
export type SecSubmissionPayload = {
  cik: number | string; name: string;
  entityType?: unknown; sic?: unknown; sicDescription?: unknown; tickers?: unknown; exchanges?: unknown;
  filings?: { recent?: {
    accessionNumber?: string[]; acceptanceDateTime?: string[]; filingDate?: string[]; reportDate?: string[];
    form?: string[]; primaryDocument?: string[]; primaryDocDescription?: string[]; items?: string[];
  } };
};
export type SecFinancialFact = {
  metric: string; label: string; taxonomy: string; tag: string; unit: string; value: number;
  start: string | null; end: string; filed: string; form: string; fiscalYear: number | null;
  fiscalPeriod: string | null; accession: string | null; frame: string | null; sourceUrl: string;
};
export type SecFiling = {
  form: string; filed: string; reportDate: string | null; accession: string;
  description: string | null; url: string;
};
