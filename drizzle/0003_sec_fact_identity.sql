-- PostgreSQL 15+: instant facts have NULL period_start, which must participate in uniqueness.
-- This migration never deletes or rewrites facts; existing duplicates must be reviewed before application.
CREATE UNIQUE INDEX IF NOT EXISTS financial_facts_identity_null_aware_idx
ON public.financial_facts (issuer_id, accession_number, taxonomy, tag, unit, period_start, period_end)
NULLS NOT DISTINCT;
