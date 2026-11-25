-- Private disposition of the two already identified historical obligations.
CREATE SCHEMA access_transition_history AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA access_transition_history FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE access_transition_history.terminal_receipts(
  order_id uuid PRIMARY KEY REFERENCES public.access_orders(id) ON DELETE RESTRICT,
  payment_attempt_id uuid UNIQUE NOT NULL, authorization_id uuid UNIQUE NOT NULL
    REFERENCES public.access_order_fulfillment_authorizations(authorization_id) ON DELETE RESTRICT,
  facts_sha256 bytea NOT NULL CHECK(octet_length(facts_sha256)=32),
  FOREIGN KEY(payment_attempt_id,order_id) REFERENCES public.payment_attempts(id,order_id) ON DELETE RESTRICT
);
CREATE TABLE access_transition_history.email_holds(
  order_id uuid PRIMARY KEY REFERENCES public.access_orders(id) ON DELETE RESTRICT,
  authorization_id uuid UNIQUE NOT NULL REFERENCES public.access_order_fulfillment_authorizations(authorization_id) ON DELETE RESTRICT,
  generation integer NOT NULL CHECK(generation>0), facts_sha256 bytea NOT NULL CHECK(octet_length(facts_sha256)=32),
  held_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
  released_at timestamptz, released_by name, release_reason text,
  CHECK ((released_at IS NULL AND released_by IS NULL AND release_reason IS NULL)
      OR (released_at IS NOT NULL AND released_at>=held_at AND released_by IS NOT NULL
          AND release_reason IS NOT NULL AND length(btrim(release_reason)) BETWEEN 1 AND 160))
);
ALTER TABLE access_transition_history.terminal_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_transition_history.email_holds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA access_transition_history FROM PUBLIC,anon,authenticated,service_role;

-- Fingerprint the bound order, not mutable catalogue/availability for other sales. No row content is exported.
CREATE FUNCTION access_transition_history.fact_hash(subject uuid) RETURNS bytea
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' SET datestyle='ISO,YMD' SET bytea_output='hex'
AS $facts$
  SELECT sha256(convert_to(jsonb_build_array(to_jsonb(o),
    (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM public.payment_attempts p WHERE p.order_id=o.id),
    (SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM public.access_order_items i WHERE i.order_id=o.id),
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.access_stock_reservations r WHERE r.order_id=o.id),
    (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM public.access_entries e WHERE e.order_id=o.id),
    (SELECT to_jsonb(a) FROM public.access_order_fulfillment_authorizations a WHERE a.order_id=o.id),
    (SELECT to_jsonb(f) FROM public.access_order_fulfillments f WHERE f.order_id=o.id),
    (SELECT jsonb_agg(to_jsonb(d) ORDER BY d.id) FROM public.access_email_delivery_attempts d WHERE d.order_id=o.id),
    (SELECT jsonb_agg(to_jsonb(ad) ORDER BY ad.admission_id) FROM public.access_email_delivery_admissions ad WHERE ad.order_id=o.id)
  )::text,'UTF8')) FROM public.access_orders o WHERE o.id=subject;
$facts$;

-- Membership remains distinct from validity: a changed fact can never fall through to a normal writer.
CREATE FUNCTION access_transition_history.delivery_closed(subject uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $closed$
 SELECT EXISTS(SELECT FROM access_transition_history.terminal_receipts WHERE order_id=subject)
     OR EXISTS(SELECT FROM access_transition_history.email_holds WHERE order_id=subject AND released_at IS NULL)
$closed$;

CREATE FUNCTION access_transition_history.compatible_observation(subject uuid,attempt uuid,cb jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $compatible$
 WITH dispositions AS (
   SELECT 'sent' AS kind, r.order_id, r.payment_attempt_id, r.authorization_id, r.facts_sha256
   FROM access_transition_history.terminal_receipts r
   UNION ALL
   SELECT 'held', h.order_id, f.approved_payment_attempt_id, h.authorization_id, h.facts_sha256
   FROM access_transition_history.email_holds h
   JOIN public.access_order_fulfillments f ON f.order_id=h.order_id AND f.authorization_id=h.authorization_id
     AND f.email_generation=h.generation AND f.email_status='pending'
   WHERE h.released_at IS NULL
 ), witnessed AS MATERIALIZED (
   SELECT d.kind, o.id AS order_id, p.id AS attempt_id, p.provider_attempt_ref AS ref,
          p.callback_payload AS receipt, p.provider_amount_text AS amount, p.currency,
          p.request_payload#>>'{payload,public_key}' AS merchant,
          nullif(btrim(p.provider_transaction_id),'') AS stored_id,
          nullif(btrim(p.callback_payload->>'ticket_number'),'') AS ticket
   FROM dispositions d
   JOIN public.access_orders o ON o.id=d.order_id AND o.fulfillment_authorization_id=d.authorization_id
   JOIN public.access_order_fulfillment_authorizations auth
     ON auth.authorization_id=d.authorization_id AND auth.order_id=o.id AND auth.payment_attempt_id=d.payment_attempt_id
   JOIN public.payment_attempts p ON p.id=d.payment_attempt_id AND p.order_id=o.id
   WHERE d.facts_sha256=access_transition_history.fact_hash(o.id)
     AND o.source_type='local' AND o.status='paid' AND p.status='approved' AND p.provider_response_code='00'
     AND p.callback_payload->>'response'='S' AND p.callback_payload->>'response_code'='00'
     AND p.callback_payload->>'shop_process_id'=p.provider_attempt_ref
     AND p.callback_payload->>'amount'=p.provider_amount_text AND p.callback_payload->>'currency'=p.currency
     AND public.access_bancard_dispatch_matches(o.id,p.id,p.provider_attempt_ref,'staging',
           encode(sha256(convert_to(p.request_payload#>>'{payload,public_key}','UTF8')),'hex'))
 )
 SELECT EXISTS (
   SELECT FROM witnessed sent CROSS JOIN witnessed held
   CROSS JOIN LATERAL (VALUES (sent.order_id,sent.attempt_id,sent.receipt),
                              (held.order_id,held.attempt_id,held.receipt)) own(order_id,attempt_id,receipt)
   WHERE sent.kind='sent' AND held.kind='held'
     AND sent.order_id<>held.order_id AND sent.attempt_id<>held.attempt_id AND sent.ref<>held.ref
     AND (sent.merchant,sent.amount,sent.currency)=(held.merchant,held.amount,held.currency)
     AND nullif(sent.receipt->>'authorization_number','')=held.receipt->>'authorization_number'
     AND sent.stored_id<>sent.ticket AND sent.ticket=held.stored_id AND held.stored_id=held.ticket
     AND NOT EXISTS (
       SELECT FROM public.payment_attempts other
       WHERE other.id NOT IN (sent.attempt_id,held.attempt_id)
         AND other.provider='bancard' AND other.provider_operation='single_buy'
         AND (btrim(other.provider_transaction_id) IN (sent.stored_id,sent.ticket)
           OR btrim(other.callback_payload->>'ticket_number') IN (sent.stored_id,sent.ticket))
     )
     -- The handler stamps each arrival. Every bank field belongs to this exact order and attempt.
     AND (own.order_id,own.attempt_id)=(subject,attempt)
     AND jsonb_typeof(cb)='object' AND (cb-'received_at')=(own.receipt-'received_at')
 );
$compatible$;

CREATE FUNCTION access_transition_history.issued_receipt(subject uuid, attempt uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $issued$
  WITH witnessed AS (
    SELECT order_id,authorization_id,facts_sha256 FROM access_transition_history.terminal_receipts WHERE order_id=subject
    UNION ALL SELECT order_id,authorization_id,facts_sha256 FROM access_transition_history.email_holds WHERE order_id=subject AND released_at IS NULL
  )
  SELECT jsonb_build_object('ok',true,'status','issued','delivery_authority','durable',
    'authorization_id',a.authorization_id,'order_id',subject,'payment_attempt_id',attempt,'public_ref',o.public_ref,
    'expected_entries',f.expected_entries,'existing_entries_before',f.issued_entries,'inserted_entries',0,
    'total_entries',f.issued_entries,'idempotent',true)
  FROM witnessed h JOIN public.access_orders o ON o.id=h.order_id
  JOIN public.access_order_fulfillment_authorizations a ON a.order_id=o.id AND a.authorization_id=h.authorization_id
  JOIN public.access_order_fulfillments f ON f.order_id=o.id AND f.authorization_id=a.authorization_id
  WHERE o.status='paid' AND o.fulfillment_authorization_id=a.authorization_id AND a.fulfillment_authorization_kind='APPROVED_PAYMENT'
    AND a.payment_attempt_id=attempt AND f.approved_payment_attempt_id=attempt AND f.issuance_status='complete'
    AND f.issued_entries=f.expected_entries AND f.issued_entries>0 AND h.facts_sha256=access_transition_history.fact_hash(subject);
$issued$;

INSERT INTO access_transition_history.terminal_receipts(order_id,payment_attempt_id,authorization_id,facts_sha256)
SELECT c.order_id,c.payment_attempt_id,a.authorization_id,access_transition_history.fact_hash(c.order_id)
FROM pg_temp.events_adoption_cut c JOIN public.access_order_fulfillment_authorizations a
 ON a.order_id=c.order_id AND a.payment_attempt_id=c.payment_attempt_id
WHERE c.disposition='financial_receipt';
INSERT INTO access_transition_history.email_holds(order_id,authorization_id,generation,facts_sha256)
SELECT c.order_id,a.authorization_id,c.generation,access_transition_history.fact_hash(c.order_id)
FROM pg_temp.events_adoption_cut c JOIN public.access_order_fulfillment_authorizations a
 ON a.order_id=c.order_id AND a.payment_attempt_id=c.payment_attempt_id
JOIN public.access_order_fulfillments f ON f.order_id=c.order_id AND f.authorization_id=a.authorization_id AND f.email_generation=c.generation
WHERE c.disposition='email_hold';

DO $prove$
BEGIN
 IF (SELECT count(*) FROM access_transition_history.terminal_receipts)<>1 OR
    (SELECT count(*) FROM access_transition_history.email_holds)<>1 OR
    EXISTS(SELECT FROM pg_temp.events_adoption_cut c JOIN public.payment_attempts p ON p.id=c.payment_attempt_id WHERE
     access_transition_history.issued_receipt(c.order_id,p.id) IS NULL OR
     NOT access_transition_history.compatible_observation(c.order_id,p.id,p.callback_payload)) THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Historical recognition cannot prove the original receipt or issuance';
 END IF;
END;$prove$;

CREATE FUNCTION access_transition_history.release_email_hold(subject uuid, authority uuid, email_generation integer, reason text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $release$
DECLARE prior_guard text:=current_setting('events_transition.release_order',true); h access_transition_history.email_holds%rowtype; f public.access_order_fulfillments%rowtype;
BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Historical disposition requires the designated operator'; END IF;
 IF num_nonnulls(subject,authority,email_generation,reason)<>4 OR email_generation<1 OR reason<>btrim(reason)
    OR length(reason) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Invalid historical release identity'; END IF;
 PERFORM 1 FROM public.access_orders WHERE id=subject FOR UPDATE;
 SELECT * INTO f FROM public.access_order_fulfillments WHERE order_id=subject FOR UPDATE;
 SELECT * INTO h FROM access_transition_history.email_holds WHERE order_id=subject FOR UPDATE;
 IF NOT FOUND OR (h.authorization_id,h.generation) IS DISTINCT FROM (authority,email_generation) THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Historical release subject mismatch';
 END IF;
 IF h.released_at IS NOT NULL THEN
    IF h.release_reason=reason AND h.released_by=session_user THEN RETURN false; END IF;
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Historical release was already disposed';
 END IF;
 IF f.authorization_id IS DISTINCT FROM authority OR f.email_generation IS DISTINCT FROM email_generation
    OR f.email_status<>'pending' OR f.reconcile_lease_token IS NOT NULL OR f.reconcile_lease_epoch<>0
    OR h.facts_sha256 IS DISTINCT FROM access_transition_history.fact_hash(subject) THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Historical release facts changed';
 END IF;
 PERFORM set_config('events_transition.release_order',subject::text,true);
 UPDATE access_transition_history.email_holds SET released_at=clock_timestamp(),released_by=session_user,release_reason=reason
 WHERE order_id=subject;
 PERFORM set_config('events_transition.release_order',coalesce(prior_guard,''),true);
 RETURN true;
END;$release$;
