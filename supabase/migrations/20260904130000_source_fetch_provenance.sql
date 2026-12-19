-- Migration: 20260904130000_source_fetch_provenance.sql
-- Description: Adds explicit fetch_provenance to source_fetches so legacy synthetic rows
-- written from manual excerpts without a real HTTP fetch default to 'legacy-unverified'
-- and cannot satisfy verified-locator promotion gates.

ALTER TABLE public.source_fetches
  ADD COLUMN IF NOT EXISTS fetch_provenance TEXT NOT NULL DEFAULT 'legacy-unverified';

ALTER TABLE public.source_fetches
  DROP CONSTRAINT IF EXISTS chk_source_fetches_provenance;

ALTER TABLE public.source_fetches
  ADD CONSTRAINT chk_source_fetches_provenance
  CHECK (fetch_provenance IN ('verified-http-fetch', 'legacy-unverified', 'manual-excerpt'));
