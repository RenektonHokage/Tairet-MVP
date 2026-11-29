BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.locals ADD COLUMN commercial_mode text
  CONSTRAINT locals_commercial_mode_check
  CHECK (commercial_mode IN ('informational', 'affiliated', 'affiliated_active'));

COMMENT ON COLUMN public.locals.commercial_mode IS
  'TAIRET only. NULL preserves unclassified venues. Affiliation and commercial tool activation are separate administrative decisions.';

-- The API is the sole client-facing writer (021). Check column grants as well.
DO $$
BEGIN
  IF has_column_privilege('anon', 'public.locals', 'commercial_mode', 'INSERT,UPDATE')
     OR has_column_privilege('authenticated', 'public.locals', 'commercial_mode', 'INSERT,UPDATE') THEN
    RAISE EXCEPTION 'The locals Data API boundary from 021 is required';
  END IF;
END $$;
COMMIT;
