-- Private Events certification. Install before exposing the reserved B2C route.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;

DO $$ BEGIN
  IF current_user<>'postgres' THEN RAISE EXCEPTION 'Expected owner for certification objects'; END IF;
END $$;
CREATE SCHEMA events_certification;
REVOKE ALL ON SCHEMA events_certification FROM PUBLIC, anon, authenticated, service_role;

-- Operator-provisioned. Revocation is one-way; a new window needs a new permit.
CREATE TABLE events_certification.permits (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  auth_user_id uuid NOT NULL,
  event_id uuid NOT NULL REFERENCES public.events(id),
  product_id uuid NOT NULL REFERENCES public.access_ticket_types(id),
  batch_code text NOT NULL CHECK (btrim(batch_code) <> ''),
  access_date date NOT NULL,
  recipient text NOT NULL CHECK (recipient = lower(btrim(recipient)) AND recipient <> ''),
  environment text NOT NULL CHECK (environment = 'staging'),
  merchant_sha256 text NOT NULL CHECK (merchant_sha256 ~ '^[0-9a-f]{64}$'),
  amount_gs bigint NOT NULL CHECK (amount_gs > 0),
  currency text NOT NULL CHECK (currency = 'PYG'),
  quantity integer NOT NULL CHECK (quantity = 1),
  quota integer NOT NULL CHECK (quota > 0),
  valid_from timestamptz NOT NULL,
  valid_until timestamptz NOT NULL CHECK (valid_until > valid_from AND isfinite(valid_until)),
  revoked_at timestamptz
);
CREATE UNIQUE INDEX events_certification_one_window ON events_certification.permits(auth_user_id)
  WHERE revoked_at IS NULL;

CREATE TABLE events_certification.admissions (
  permit_id uuid NOT NULL REFERENCES events_certification.permits(id),
  slot integer NOT NULL CHECK (slot > 0),
  request_key text PRIMARY KEY,
  request_hash text NOT NULL,
  order_id uuid UNIQUE NOT NULL REFERENCES public.access_orders(id),
  attempt_id uuid UNIQUE NOT NULL REFERENCES public.payment_attempts(id),
  checkout_id uuid UNIQUE NOT NULL REFERENCES public.access_checkout_idempotency_keys(id),
  dispatch_id uuid UNIQUE, reference text UNIQUE,
  CHECK ((dispatch_id IS NULL) = (reference IS NULL)),
  UNIQUE (permit_id,slot)
);
ALTER TABLE events_certification.permits ENABLE ROW LEVEL SECURITY;
ALTER TABLE events_certification.admissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA events_certification FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION events_certification.freeze_permit() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF to_jsonb(NEW)-'revoked_at' IS DISTINCT FROM to_jsonb(OLD)-'revoked_at'
     OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN
    RAISE EXCEPTION 'Issue a new certification permit' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER freeze_scope BEFORE UPDATE ON events_certification.permits
FOR EACH ROW EXECUTE FUNCTION events_certification.freeze_permit();

-- The reserved identity cannot be renamed into a public listing (or retrofitted onto a public event).
CREATE FUNCTION events_certification.freeze_slug() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  RAISE EXCEPTION 'Reserved certification slug' USING ERRCODE='23514';
END $$;
CREATE TRIGGER events_certification_slug BEFORE UPDATE OF slug ON public.events
FOR EACH ROW WHEN (OLD.slug IS DISTINCT FROM NEW.slug AND
  (OLD.slug='certificacion-pago-ocasional' OR NEW.slug='certificacion-pago-ocasional'))
EXECUTE FUNCTION events_certification.freeze_slug();

CREATE FUNCTION public.read_event_certification_permit(p_uid uuid,p_merchant text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT jsonb_build_object('permit_id',g.id,'event_id',g.event_id,'product_id',g.product_id,'valid_until',g.valid_until)
  FROM events_certification.permits g JOIN public.events e ON e.id=g.event_id
  JOIN public.access_ticket_types t ON t.id=g.product_id AND t.event_id=e.id
  WHERE g.auth_user_id=p_uid AND g.merchant_sha256=p_merchant
    AND g.revoked_at IS NULL AND statement_timestamp()>=g.valid_from AND statement_timestamp()<g.valid_until
    AND e.slug='certificacion-pago-ocasional' AND e.status='published'
    AND (e.starts_at AT TIME ZONE e.timezone)::date=g.access_date
    AND t.source_type='event' AND t.active AND t.payment_kind='paid' AND t.entries_per_unit=1
    AND t.commercial_batch_code=g.batch_code AND t.price_gs=g.amount_gs AND t.currency=g.currency
$$;

CREATE FUNCTION events_certification.lock_permit(p_permit uuid,p_uid uuid,p_merchant text)
RETURNS events_certification.permits LANGUAGE plpgsql VOLATILE SET search_path='' AS $$
DECLARE g events_certification.permits;
BEGIN
  SELECT * INTO g FROM events_certification.permits WHERE id=p_permit AND auth_user_id=p_uid
    AND merchant_sha256=p_merchant FOR UPDATE;
  IF NOT FOUND OR g.revoked_at IS NOT NULL OR clock_timestamp()<g.valid_from OR clock_timestamp()>=g.valid_until THEN
    RAISE EXCEPTION 'Certification unavailable' USING ERRCODE='42501';
  END IF;
  RETURN g;
END $$;

CREATE FUNCTION public.create_event_certification_checkout(
  p_permit uuid,p_uid uuid,p_merchant text,p_key text,p_request_hash text,p_source_type text,p_local_id uuid,
  p_event_id uuid,p_access_date date,p_buyer jsonb,p_items jsonb,p_reservation_ttl_seconds integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE g events_certification.permits; a events_certification.admissions; result jsonb; next_slot integer;
BEGIN
  g:=events_certification.lock_permit(p_permit,p_uid,p_merchant);
  IF (p_source_type,p_event_id,p_access_date,lower(btrim(p_buyer->>'email')),p_reservation_ttl_seconds)
     IS DISTINCT FROM ('event'::text,g.event_id,g.access_date,g.recipient,600) OR p_local_id IS NOT NULL
     OR p_items IS DISTINCT FROM jsonb_build_array(jsonb_build_object('access_ticket_type_id',g.product_id,'quantity',g.quantity)) THEN
    RAISE EXCEPTION 'Selection outside permit' USING ERRCODE='42501';
  END IF;
  SELECT * INTO a FROM events_certification.admissions WHERE request_key=p_key;
  IF FOUND THEN
    IF (a.permit_id,a.request_hash) IS DISTINCT FROM (g.id,p_request_hash) THEN
      RAISE EXCEPTION 'Certification identity mismatch' USING ERRCODE='42501';
    END IF;
  ELSE
    SELECT coalesce(max(slot),0)+1 INTO next_slot FROM events_certification.admissions WHERE permit_id=g.id;
    IF next_slot>g.quota THEN
      RAISE EXCEPTION 'Certification quota exhausted' USING ERRCODE='42501';
    END IF;
  END IF;
  PERFORM 1 FROM public.events e JOIN public.access_ticket_types t ON t.event_id=e.id
    WHERE e.id=g.event_id AND e.slug='certificacion-pago-ocasional' AND e.status='published'
      AND (e.starts_at AT TIME ZONE e.timezone)::date=g.access_date AND t.id=g.product_id
      AND t.source_type='event' AND t.active AND t.payment_kind='paid' AND t.entries_per_unit=1
      AND t.commercial_batch_code=g.batch_code AND t.price_gs=g.amount_gs AND t.currency=g.currency
    FOR SHARE OF e,t;
  IF NOT FOUND THEN RAISE EXCEPTION 'Certification offer unavailable' USING ERRCODE='42501'; END IF;
  result:=public.create_access_bancard_checkout(p_key,p_request_hash,p_source_type,p_local_id,p_event_id,
    p_access_date,p_buyer,p_items,p_reservation_ttl_seconds);
  IF a.order_id IS NULL THEN
    IF result->>'status' IS DISTINCT FROM 'CREATED' OR result#>>'{checkout,amount_gs}' IS DISTINCT FROM g.amount_gs::text
       OR result#>>'{checkout,currency}' IS DISTINCT FROM g.currency THEN
      RAISE EXCEPTION 'No new matching canonical checkout' USING ERRCODE='42501';
    END IF;
    INSERT INTO events_certification.admissions(permit_id,slot,request_key,request_hash,order_id,attempt_id,checkout_id)
      VALUES(g.id,next_slot,p_key,p_request_hash,(result->>'order_id')::uuid,(result->>'payment_attempt_id')::uuid,
             (result->>'checkout_id')::uuid);
  ELSIF (result->>'order_id',result->>'payment_attempt_id',result->>'checkout_id')
      IS DISTINCT FROM (a.order_id::text,a.attempt_id::text,a.checkout_id::text) THEN
    RAISE EXCEPTION 'Canonical checkout mismatch' USING ERRCODE='42501';
  END IF;
  -- A catalog, stock or unique-index wait may have crossed the end of this window.
  IF clock_timestamp()>=g.valid_until THEN RAISE EXCEPTION 'Certification expired' USING ERRCODE='42501'; END IF;
  RETURN result;
END $$;

CREATE FUNCTION public.read_event_certification_checkout(p_permit uuid,p_uid uuid,p_merchant text,
  p_key text,p_request_hash text,p_dispatch_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE g events_certification.permits; a events_certification.admissions; result jsonb;
BEGIN
  g:=events_certification.lock_permit(p_permit,p_uid,p_merchant);
  SELECT * INTO a FROM events_certification.admissions WHERE request_key=p_key AND request_hash=p_request_hash AND permit_id=g.id;
  result:=public.read_access_bancard_operation(p_key,p_request_hash,p_dispatch_id);
  IF a.order_id IS NULL AND result->>'status'='ABSENT' THEN RETURN result; END IF;
  IF a.order_id IS NULL OR (result->>'order_id',result->>'payment_attempt_id',result->>'checkout_id')
     IS DISTINCT FROM (a.order_id::text,a.attempt_id::text,a.checkout_id::text) THEN
    RAISE EXCEPTION 'No matching certification admission' USING ERRCODE='42501';
  END IF;
  RETURN result;
END $$;

CREATE FUNCTION public.prepare_event_certification_dispatch(p_permit uuid,p_uid uuid,p_merchant text,
  p_order_id uuid,p_payment_attempt_id uuid,p_checkout_id uuid,p_dispatch_id uuid,p_provider_attempt_ref text,p_sanitized_request jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE g events_certification.permits; a events_certification.admissions; result jsonb;
BEGIN
  g:=events_certification.lock_permit(p_permit,p_uid,p_merchant);
  SELECT * INTO a FROM events_certification.admissions WHERE permit_id=g.id AND order_id=p_order_id
    AND attempt_id=p_payment_attempt_id AND checkout_id=p_checkout_id FOR UPDATE;
  IF NOT FOUND OR (a.dispatch_id IS NOT NULL AND (a.dispatch_id,a.reference) IS DISTINCT FROM (p_dispatch_id,p_provider_attempt_ref))
    OR (p_sanitized_request->>'environment',p_sanitized_request->>'endpoint',
        encode(sha256(convert_to(p_sanitized_request#>>'{payload,public_key}','UTF8')),'hex'),
        p_sanitized_request#>>'{payload,operation,shop_process_id}',p_sanitized_request#>>'{payload,operation,amount}',
        p_sanitized_request#>>'{payload,operation,currency}')
       IS DISTINCT FROM (g.environment,'https://vpos.infonet.com.py:8888/vpos/api/0.3/single_buy'::text,
                         g.merchant_sha256,p_provider_attempt_ref,g.amount_gs::text||'.00',g.currency) THEN
    RAISE EXCEPTION 'Invalid certification dispatch' USING ERRCODE='42501';
  END IF;
  result:=public.prepare_access_bancard_single_buy(p_order_id,p_payment_attempt_id,p_checkout_id,
     p_dispatch_id,p_provider_attempt_ref,p_sanitized_request);
  IF result->>'status' IN ('ADMITTED','SAME_DISPATCH_ADMITTED') AND result->>'ok'='true'
    AND (result->>'dispatch_id',result->>'provider_attempt_ref') IS NOT DISTINCT FROM (p_dispatch_id::text,p_provider_attempt_ref) THEN
    UPDATE events_certification.admissions SET dispatch_id=p_dispatch_id, reference=p_provider_attempt_ref
      WHERE checkout_id=a.checkout_id AND dispatch_id IS NULL;
  END IF;
  IF clock_timestamp()>=g.valid_until THEN RAISE EXCEPTION 'Certification expired' USING ERRCODE='42501'; END IF;
  RETURN result;
END $$;

-- Only this projection of the immutable origin is visible to the invoker of the existing comparator.
CREATE FUNCTION events_certification.matches(p_event uuid,p_order uuid,p_attempt uuid,p_ref text,
  p_merchant text,p_amount text,p_currency text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT FROM events_certification.admissions a JOIN events_certification.permits g ON g.id=a.permit_id
    WHERE a.order_id=p_order AND a.attempt_id=p_attempt AND a.reference=p_ref AND a.dispatch_id IS NOT NULL
      AND g.event_id=p_event AND g.merchant_sha256=p_merchant AND g.amount_gs::text||'.00'=p_amount AND g.currency=p_currency)
$$;
DO $$ BEGIN
  IF encode(sha256(convert_to((SELECT prosrc FROM pg_proc WHERE oid=
    'public.access_bancard_dispatch_matches(uuid,uuid,text,text,text)'::regprocedure),'UTF8')),'hex')
    IS DISTINCT FROM '28c34555c963aa42b3bde42db178fa95eb7ac523c5b73014a44103d8939ae424'
    OR EXISTS (SELECT FROM pg_proc WHERE oid='public.access_bancard_dispatch_matches(uuid,uuid,text,text,text)'::regprocedure
               AND (prosecdef OR proowner<>'postgres'::regrole OR provolatile<>'s'))
    OR has_function_privilege('anon','public.access_bancard_dispatch_matches(uuid,uuid,text,text,text)','EXECUTE')
    OR has_function_privilege('authenticated','public.access_bancard_dispatch_matches(uuid,uuid,text,text,text)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.access_bancard_dispatch_matches(uuid,uuid,text,text,text)','EXECUTE')
    THEN RAISE EXCEPTION 'Unexpected callback comparator preimage'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.access_bancard_dispatch_matches(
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
        (p_environment='staging' AND (p.source_type='local' OR
          (p.source_type='event' AND p.request_payload->>'environment'='staging'
           AND events_certification.matches(o.event_id,o.id,p.id,p_reference,p_merchant_sha256,p.provider_amount_text,p.currency)))
          AND p.request_payload->>'endpoint'='https://vpos.infonet.com.py:8888/vpos/api/0.3/single_buy'
          AND (p.request_payload->>'environment'='staging' OR p.request_payload->>'environment' IS NULL))
        OR (p_environment='production' AND p.request_payload->>'environment'='production'
          AND p.request_payload->>'endpoint' IN ('https://vpos.infonet.com.py/vpos/api/0.3/single_buy',
            'https://vpos.infonet.com.py:443/vpos/api/0.3/single_buy'))
      )
  );
$match$;

CREATE FUNCTION public.read_event_certification_origin(p_permit uuid,p_uid uuid,p_merchant text,
  p_order_id uuid,p_attempt_id uuid,p_reference text,p_dispatch_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT g.environment FROM events_certification.permits g JOIN events_certification.admissions a ON a.permit_id=g.id
    WHERE g.id=p_permit AND g.auth_user_id=p_uid AND g.merchant_sha256=p_merchant
      AND g.revoked_at IS NULL AND statement_timestamp()>=g.valid_from AND statement_timestamp()<g.valid_until
      AND a.order_id=p_order_id AND a.attempt_id=p_attempt_id AND a.reference=p_reference AND a.dispatch_id=p_dispatch_id
      AND public.access_bancard_dispatch_matches(a.order_id,a.attempt_id,a.reference,g.environment,g.merchant_sha256)
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA events_certification FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA events_certification TO service_role;
GRANT EXECUTE ON FUNCTION events_certification.matches(uuid,uuid,uuid,text,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.read_event_certification_permit(uuid,text),
  public.create_event_certification_checkout(uuid,uuid,text,text,text,text,uuid,uuid,date,jsonb,jsonb,integer),
  public.read_event_certification_checkout(uuid,uuid,text,text,text,uuid),
  public.prepare_event_certification_dispatch(uuid,uuid,text,uuid,uuid,uuid,uuid,text,jsonb),
  public.read_event_certification_origin(uuid,uuid,text,uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_event_certification_permit(uuid,text),
  public.create_event_certification_checkout(uuid,uuid,text,text,text,text,uuid,uuid,date,jsonb,jsonb,integer),
  public.read_event_certification_checkout(uuid,uuid,text,text,text,uuid),
  public.prepare_event_certification_dispatch(uuid,uuid,text,uuid,uuid,uuid,uuid,text,jsonb),
  public.read_event_certification_origin(uuid,uuid,text,uuid,uuid,text,uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
