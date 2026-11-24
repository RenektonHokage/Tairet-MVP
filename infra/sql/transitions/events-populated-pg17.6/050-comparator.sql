-- Normalize exactly one physically attested representation for the 050 comparison.
-- The installed name, raw definition, raw body and the original LF pin must all match.
-- The deployed function and the expected hash in 050 stay byte-exact.
CREATE FUNCTION pg_temp.events_050_definition_17_6(fn oid) RETURNS text
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $compare$
DECLARE
  raw text := pg_catalog.pg_get_functiondef(fn);
  canonical text;
BEGIN
  IF fn IS DISTINCT FROM pg_catalog.to_regprocedure(
       'public.create_access_paid_checkout(text,uuid,uuid,date,jsonb,jsonb,text,text,integer)') THEN
    RETURN raw;
  END IF;
  IF current_setting('server_version_num') <> '170006'
     OR encode(sha256(convert_to(raw,'UTF8')),'hex') <> 'e2c1f91de0b36922efa774ca720c14190fbf5d26e5f2b9ce27c1ef88567bf08f'
     OR (SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') FROM pg_proc p WHERE p.oid=fn)
          IS DISTINCT FROM '7c6f9efe890d393615a49d27f21347691d7df9183e3ed4d9142ea4db61890eea' THEN
    RAISE EXCEPTION 'Unqualified 037 identity for the populated 17.6 transition';
  END IF;
  canonical := replace(raw,chr(13)||chr(10),chr(10));
  IF encode(sha256(convert_to(canonical,'UTF8')),'hex') <> '39fe960c70d4f6dff79aa4910f913762831745191f4c6634e77a987b327123ad' THEN
    RAISE EXCEPTION '037 representation differs from the accepted 050 contract';
  END IF;
  RETURN canonical;
END;
$compare$;
