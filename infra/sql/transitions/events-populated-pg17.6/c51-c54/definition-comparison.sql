-- Three exact CRLF definitions still present after C50. The comparison does not change pg_proc.
CREATE FUNCTION pg_temp.events_definition_176(fn oid, body_only boolean) RETURNS text
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $def$
DECLARE actual text; body text; raw_hash text; pin record;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(oid), prosrc INTO STRICT actual,body FROM pg_catalog.pg_proc WHERE oid=fn;
  IF position(chr(13) IN body)=0 THEN RETURN CASE WHEN body_only THEN body ELSE actual END; END IF;
  raw_hash:=encode(sha256(convert_to(actual,'UTF8')),'hex');
  SELECT * INTO pin FROM (VALUES __FUNCTION_PINS__) v(signature,raw_definition,lf_definition,raw_body)
    WHERE pg_catalog.to_regprocedure(v.signature)=fn AND v.raw_definition=raw_hash;
  IF NOT FOUND THEN RETURN CASE WHEN body_only THEN body ELSE actual END; END IF;
  IF encode(sha256(convert_to(body,'UTF8')),'hex')<>pin.raw_body OR
     encode(sha256(convert_to(replace(actual,chr(13)||chr(10),chr(10)),'UTF8')),'hex')<>pin.lf_definition THEN
    RAISE EXCEPTION 'Unqualified representation of %',pin.signature;
  END IF;
  RETURN replace(CASE WHEN body_only THEN body ELSE actual END,chr(13)||chr(10),chr(10));
END;$def$;
