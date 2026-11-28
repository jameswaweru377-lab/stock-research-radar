-- Stock Research Radar Phase 2 PostgreSQL persistence foundation.
-- Apply only after a free PostgreSQL database is explicitly provisioned.
CREATE TABLE IF NOT EXISTS issuers (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cik CHAR(10) NOT NULL UNIQUE CHECK (cik ~ '^[0-9]{10}$'),
  legal_name TEXT NOT NULL, sic_code TEXT, sic_description TEXT, ein TEXT, website TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS securities (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  issuer_id BIGINT NOT NULL REFERENCES issuers(id) ON DELETE CASCADE,
  ticker TEXT NOT NULL CHECK (ticker ~ '^[A-Z0-9.-]{1,10}$'),
  exchange TEXT, security_type TEXT NOT NULL DEFAULT 'common_stock',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (ticker, issuer_id)
);
CREATE INDEX IF NOT EXISTS securities_ticker_idx ON securities (ticker);
CREATE TABLE IF NOT EXISTS sec_filings (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  issuer_id BIGINT NOT NULL REFERENCES issuers(id) ON DELETE CASCADE,
  accession_number TEXT NOT NULL UNIQUE CHECK (accession_number ~ '^[0-9]{10}-[0-9]{2}-[0-9]{6}$'),
  form TEXT NOT NULL, filed_on DATE NOT NULL, report_period DATE, primary_document TEXT,
  description TEXT, source_url TEXT NOT NULL, retrieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS sec_filings_issuer_filed_idx ON sec_filings (issuer_id, filed_on DESC);
CREATE TABLE IF NOT EXISTS financial_facts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  issuer_id BIGINT NOT NULL REFERENCES issuers(id) ON DELETE CASCADE,
  accession_number TEXT NOT NULL, taxonomy TEXT NOT NULL, tag TEXT NOT NULL, unit TEXT NOT NULL,
  value NUMERIC(30, 8) NOT NULL, period_start DATE, period_end DATE NOT NULL, filed_on DATE NOT NULL,
  form TEXT NOT NULL, fiscal_year INTEGER, fiscal_period TEXT, frame TEXT, source_url TEXT NOT NULL,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (issuer_id, accession_number, taxonomy, tag, unit, period_start, period_end)
);
CREATE INDEX IF NOT EXISTS financial_facts_metric_period_idx
  ON financial_facts (issuer_id, taxonomy, tag, period_end DESC);
CREATE TABLE IF NOT EXISTS ingestion_runs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider TEXT NOT NULL, job_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'succeeded', 'partial', 'failed')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), finished_at TIMESTAMPTZ,
  records_seen INTEGER NOT NULL DEFAULT 0, records_written INTEGER NOT NULL DEFAULT 0,
  error_summary TEXT
);
