-- Track requested HTTP locator alongside final resolved URL across redirects
ALTER TABLE public.source_fetches
  ADD COLUMN IF NOT EXISTS requested_url text;
