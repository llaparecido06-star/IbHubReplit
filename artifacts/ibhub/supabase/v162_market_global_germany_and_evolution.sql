-- v162_market_global_germany_and_evolution.sql
-- Normalizes the European country-base label used by the Global market.
--
-- Apply manually in Supabase SQL Editor (development, then production).
-- Idempotent: safe to run more than once.

UPDATE public.market_global
SET "país base" = 'Germany'
WHERE LOWER(BTRIM("país base")) = 'fr germany';