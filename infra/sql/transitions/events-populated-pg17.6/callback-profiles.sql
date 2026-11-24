-- Optional callback cutover adapter after the accepted C53/C54 contract.
-- Invoker-only. Bank authentication stays in the API. The sole financial writer is unchanged.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;
DO $qualify$
DECLARE
  body text;
BEGIN
  IF session_user <> 'postgres' OR current_user <> 'postgres' OR current_setting('server_version_num') <> '170006' THEN
    RAISE EXCEPTION 'Unqualified callback cutover executor or PostgreSQL version';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1163284052,1229869908);
  SELECT prosrc INTO STRICT body FROM pg_proc WHERE oid=
    'public.read_access_bancard_callback_state(text,jsonb)'::regprocedure;
  IF encode(sha256(convert_to(body,'UTF8')),'hex') <> '08b236204031d0e0643d49c05f387a3f52091397a258b4491b7d3b7d11ea0125' THEN
    RAISE EXCEPTION 'Unqualified canonical order-attempt locking readback';
  END IF;
  IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=
    'public.confirm_bancard_access_payment(text,text,text,text,text,text,text,text,text,jsonb)'::regprocedure)
      IS DISTINCT FROM '86262d171bd49038c14d5d621d5c59be4cf5b8fb6c3bf5ef9d53f0cf20d8e82d' THEN
    RAISE EXCEPTION 'Unqualified canonical financial authority at install time';
  END IF;
  IF NOT has_table_privilege('service_role','public.payment_attempts','SELECT') OR
     NOT has_table_privilege('service_role','public.access_orders','SELECT') THEN
    RAISE EXCEPTION 'Missing existing invoker read rights';
  END IF;
END
$qualify$;


CREATE FUNCTION public.access_bancard_dispatch_matches(
  p_order_id uuid,p_attempt_id uuid,p_reference text,p_environment text,p_merchant_sha256 text
) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $match$
  SELECT EXISTS (
    SELECT 1 FROM public.payment_attempts p JOIN public.access_orders o
      ON o.id=p.order_id AND o.source_type=p.source_type
    WHERE p.id=p_attempt_id AND o.id=p_order_id
      AND p.provider='bancard' AND p.provider_operation='single_buy'
      AND p.provider_attempt_ref=p_reference AND p.currency='PYG'
      AND jsonb_typeof(p.request_payload#>'{payload,public_key}')='string'
      AND p.request_payload#>>'{payload,public_key}'<>''
      AND encode(sha256(convert_to(p.request_payload#>>'{payload,public_key}','UTF8')),'hex')=p_merchant_sha256
      AND p.request_payload#>>'{payload,operation,shop_process_id}'=p_reference
      AND p.request_payload#>>'{payload,operation,amount}'=p.provider_amount_text
      AND p.request_payload#>>'{payload,operation,currency}'=p.currency
      AND (
        (p_environment='staging' AND p.source_type='local'
          AND p.request_payload->>'endpoint'='https://vpos.infonet.com.py:8888/vpos/api/0.3/single_buy'
          AND (p.request_payload->>'environment'='staging' OR p.request_payload->>'environment' IS NULL))
        OR (p_environment='production' AND p.request_payload->>'environment'='production'
          AND p.request_payload->>'endpoint' IN ('https://vpos.infonet.com.py/vpos/api/0.3/single_buy',
            'https://vpos.infonet.com.py:443/vpos/api/0.3/single_buy'))
      )
  );
$match$;

CREATE FUNCTION public.process_bound_access_bancard_callback(
  p_environment text, p_merchant_sha256 text, p_callback jsonb, p_readback boolean
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $bound$
DECLARE
  ref text := p_callback->>'shop_process_id';
  receipt jsonb;
  matched boolean;
BEGIN
  IF p_readback IS NULL OR jsonb_typeof(p_callback) IS DISTINCT FROM 'object' OR ref IS NULL
     OR p_environment IS NULL OR p_environment NOT IN ('staging','production')
     OR p_merchant_sha256 IS NULL OR p_merchant_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Invalid callback binding';
  END IF;
  -- The pinned existing readback locks O then P and rechecks the reference. The locks
  -- survive this call and cover both the comparison and the canonical financial decision.
  receipt := public.read_access_bancard_callback_state(ref,p_callback);
  IF receipt->'ok' IS DISTINCT FROM 'true'::jsonb OR receipt->>'status' IS NULL
     OR receipt->>'provider_attempt_ref' IS DISTINCT FROM ref THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Original Bancard dispatch unavailable';
  END IF;
  IF receipt->>'status'='NOT_FOUND' THEN
    IF p_readback THEN RETURN receipt; END IF;
    RETURN jsonb_build_object('ok',false,'error',jsonb_build_object(
      'code','payment_attempt_not_found','message','Payment attempt not found'));
  END IF;
  matched:=public.access_bancard_dispatch_matches((receipt->>'order_id')::uuid,(receipt->>'payment_attempt_id')::uuid,
    ref,p_environment,p_merchant_sha256);
  IF NOT matched THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Callback profile disagrees with the original dispatch';
  END IF;
  IF p_readback THEN RETURN receipt; END IF;
  RETURN public.confirm_bancard_access_payment(ref,p_callback->>'amount',p_callback->>'currency',
    p_callback->>'response',p_callback->>'response_code',p_callback->>'response_details',
    p_callback->>'response_description',p_callback->>'authorization_number',p_callback->>'ticket_number',p_callback);
END;
$bound$;
REVOKE ALL ON FUNCTION public.access_bancard_dispatch_matches(uuid,uuid,text,text,text), public.process_bound_access_bancard_callback(text,text,jsonb,boolean)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.access_bancard_dispatch_matches(uuid,uuid,text,text,text), public.process_bound_access_bancard_callback(text,text,jsonb,boolean) TO service_role;
COMMIT;
