DO $preserve$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_temp.events_transition_originals s WHERE
        EXISTS (SELECT 1 FROM unnest(s.original_columns) AS cols(k) WHERE NOT EXISTS (
                  SELECT 1 FROM pg_attribute a WHERE a.attrelid=s.rel AND a.attname=cols.k AND NOT a.attisdropped))
        OR pg_temp.events_original_digest(s.rel,s.original_columns) IS DISTINCT FROM s.original_digest) THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Original row values changed in the populated transition';
  END IF;
END
$preserve$;
