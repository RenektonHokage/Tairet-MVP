begin;

-- Private audit evidence. Only the existing service-role boundary may submit an observation.
create schema access_bancard_evidence authorization postgres;
revoke all on schema access_bancard_evidence from public, anon, authenticated, service_role;

create table access_bancard_evidence.queries (
  observation_id uuid primary key,
  order_id uuid not null references public.access_orders(id) on delete cascade,
  payment_attempt_id uuid not null references public.payment_attempts(id) on delete cascade,
  observed_at timestamptz not null default clock_timestamp(),
  target jsonb not null,
  observation jsonb not null,
  financial text not null check (financial in ('unchanged','approved','rejected','manual_review','canonical_error')),
  canonical_result jsonb,
  authorization_id uuid
);
create index access_bancard_queries_attempt on access_bancard_evidence.queries(payment_attempt_id, observed_at);
-- A matching terminal replay of 053 need not update payment_attempts.callback_payload.
-- Preserve genuine callbacks arriving after a query without changing that shared replay contract.
create table access_bancard_evidence.late_callbacks (
  payment_attempt_id uuid not null references public.payment_attempts(id) on delete cascade,
  callback_sha256 text not null,
  observed_at timestamptz not null default clock_timestamp(),
  primary key (payment_attempt_id, callback_sha256)
);
alter table access_bancard_evidence.queries enable row level security;
alter table access_bancard_evidence.late_callbacks enable row level security;
revoke all on all tables in schema access_bancard_evidence from public, anon, authenticated, service_role;

create function public.read_access_bancard_query_target(p_order_id uuid, p_payment_attempt_id uuid)
returns jsonb language sql stable security definer set search_path='' as $target$
  select pg_catalog.jsonb_build_object(
    'order_id',o.id, 'payment_attempt_id',p.id, 'shop_process_id',p.provider_attempt_ref,
    'amount',p.provider_amount_text, 'currency',p.currency, 'environment',b.environment,
    'merchant_sha256',pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.request_payload#>>'{payload,public_key}','UTF8')),'hex'))
  from public.payment_attempts p join public.access_orders o on o.id=p.order_id
  cross join lateral (select case p.request_payload->>'endpoint'
    when 'https://vpos.infonet.com.py:8888/vpos/api/0.3/single_buy' then 'staging'
    when 'https://vpos.infonet.com.py/vpos/api/0.3/single_buy' then 'production' end as environment) b
  where o.id=p_order_id and p.id=p_payment_attempt_id and o.source_type='event' and o.event_id is not null
    and o.local_id is null and o.order_source='electronic_checkout'
    and row(p.source_type,p.local_id,p.event_id,p.access_date,p.amount_gs,p.currency)
        is not distinct from row(o.source_type,o.local_id,o.event_id,o.access_date,o.amount_gs,o.currency)
    and p.provider='bancard' and p.provider_operation='single_buy' and p.currency='PYG'
    and p.provider_attempt_ref ~ '^[1-9][0-9]{0,14}$' and p.provider_amount_text=p.amount_gs::text||'.00'
    and p.request_payload->>'provider'='bancard' and p.request_payload->>'provider_operation'='single_buy'
    and b.environment is not null and coalesce(p.request_payload->>'environment',b.environment)=b.environment
    and pg_catalog.jsonb_typeof(p.request_payload#>'{payload,public_key}')='string'
    and pg_catalog.length(p.request_payload#>>'{payload,public_key}')>0
    and p.request_payload#>>'{payload,operation,shop_process_id}'=p.provider_attempt_ref
    and p.request_payload#>>'{payload,operation,amount}'=p.provider_amount_text
    and p.request_payload#>>'{payload,operation,currency}'=p.currency
$target$;

create function public.read_access_bancard_query_observation(p_order_id uuid,p_payment_attempt_id uuid,p_observation_id uuid)
returns jsonb language sql stable security definer set search_path='' as $read$
  select pg_catalog.jsonb_build_object('source','query','observation_id',q.observation_id,'observed_at',q.observed_at,
    'target',q.target,'observation',q.observation,'financial',q.financial,'authorization_id',q.authorization_id,
    'canonical_result',q.canonical_result,'replay',true,
    'callback_after_query_observed',exists(select 1 from access_bancard_evidence.late_callbacks c where c.payment_attempt_id=q.payment_attempt_id))
  from access_bancard_evidence.queries q
  where q.observation_id=p_observation_id and q.order_id=p_order_id and q.payment_attempt_id=p_payment_attempt_id
$read$;

create function public.record_access_bancard_query_observation(
  p_order_id uuid,p_payment_attempt_id uuid,p_observation_id uuid,p_target jsonb,p_observation jsonb
) returns jsonb language plpgsql volatile security definer set search_path='' as $record$
declare
  original jsonb; previous jsonb; existing_callback jsonb; outcome jsonb; auth_id uuid;
  kind text:=p_observation->>'kind'; observed_ref text:=p_observation->>'shop';
  amount_text text:=p_observation->>'amount'; currency_text text:=p_observation->>'currency';
  response_code text:=p_observation->>'code'; financial text:='unchanged'; terminal boolean;
begin
  if p_observation_id is null or pg_catalog.jsonb_typeof(p_observation) is distinct from 'object'
    or not (p_observation ?& array['kind','http']) or pg_catalog.jsonb_typeof(p_observation->'kind') is distinct from 'string'
    or kind not in ('approval','decline','financial_mismatch','reference_mismatch','binding_mismatch','no_confirmation',
      'rollback_reported','provider_error','inconclusive','invalid_response','unverified_token','http_error','network_error','timeout')
    or p_observation-array['kind','http','message_key','shop','amount','currency','response','code','ticket','authorization','token_diagnostic']<>'{}'::jsonb
    or (p_observation->'http'<>'null'::jsonb and
       (pg_catalog.jsonb_typeof(p_observation->'http')<>'number' or p_observation->>'http' !~ '^[1-5][0-9]{2}$'))
    or exists(select 1 from pg_catalog.jsonb_each(p_observation-'http') v where pg_catalog.jsonb_typeof(v.value)<>'string')
    or (p_observation?'token_diagnostic' and
        (kind<>'unverified_token' or p_observation->>'token_diagnostic' not in ('missing','invalid_format','mismatch')))
    or (p_observation?'shop' and observed_ref !~ '^[1-9][0-9]{0,14}$')
    or (p_observation?'amount' and amount_text !~ '^(0|[1-9][0-9]{0,12})[.][0-9]{2}$')
    or (p_observation?'currency' and currency_text !~ '^[A-Z]{3}$')
    or (p_observation?'response' and p_observation->>'response' not in ('S','N'))
    or (p_observation?'code' and response_code !~ '^[0-9]{2}$')
    or (p_observation?'ticket' and p_observation->>'ticket' !~ '^[1-9][0-9]{0,14}$')
    or (p_observation?'authorization' and p_observation->>'authorization' !~ '^[A-Za-z0-9]{1,6}$')
    or (p_observation?'message_key' and p_observation->>'message_key' not in ('InvalidJsonError','UnauthorizedOperationError',
      'ApplicationNotFoundError','BuyNotFoundError','InvalidPublicKeyError','InvalidTokenError','InvalidOperationError',
      'PaymentNotFoundError','AlreadyRollbackedError')) then
    raise exception using errcode='22023',message='Invalid Bancard query observation';
  end if;

  -- Same lock order as 053: order, all of its payment attempts by id, then the existing transition.
  perform 1 from public.access_orders where id=p_order_id for update;
  if not found then raise exception using errcode='22023',message='Query order missing';end if;
  perform 1 from public.payment_attempts where order_id=p_order_id order by id for update;
  original:=public.read_access_bancard_query_target(p_order_id,p_payment_attempt_id);
  if original is null or original is distinct from p_target then
    raise exception using errcode='40001',message='Query target changed';
  end if;
  previous:=public.read_access_bancard_query_observation(p_order_id,p_payment_attempt_id,p_observation_id);
  if previous is not null then
    if previous->'observation' is distinct from p_observation or previous->'target' is distinct from p_target then
      raise exception using errcode='22023',message='Query observation identity reused';end if;
    return previous;
  end if;

  terminal:=kind in ('approval','decline','financial_mismatch');
  if terminal then
    if p_observation->>'http' is null or p_observation->>'http' !~ '^2[0-9]{2}$'
      or not (p_observation ?& array['shop','amount','currency','response','code'])
      or observed_ref is distinct from original->>'shop_process_id' or p_observation->>'response' not in ('S','N')
      or response_code not in ('00','05','12','15','51')
      or (response_code='00' and (p_observation->>'response'<>'S' or not (p_observation ?& array['ticket','authorization'])))
      or ((amount_text is distinct from original->>'amount' or currency_text is distinct from original->>'currency')
          is distinct from (kind='financial_mismatch'))
      or (kind='approval' and response_code<>'00') or (kind='decline' and response_code='00') then
      raise exception using errcode='22023',message='Uncorrelated financial observation';
    end if;
    -- A query never supplies a fabricated callback. Maintain the exact previous nullable callback field.
    select p.callback_payload into strict existing_callback from public.payment_attempts p where p.id=p_payment_attempt_id;
    outcome:=public.confirm_bancard_access_payment(observed_ref,amount_text,currency_text,p_observation->>'response',
      response_code,null,null,p_observation->>'authorization',p_observation->>'ticket',existing_callback);
    if outcome->'ok'='true'::jsonb and outcome->>'status' in ('approved','rejected','manual_review') then
      if outcome->>'order_id' is distinct from p_order_id::text or outcome->>'payment_attempt_id' is distinct from p_payment_attempt_id::text then
        raise exception using errcode='55000',message='Canonical result subject mismatch';end if;
      financial:=outcome->>'status';
    else financial:='canonical_error';
    end if;
  end if;
  select a.authorization_id into auth_id from public.access_order_fulfillment_authorizations a
    where a.order_id=p_order_id and a.payment_attempt_id=p_payment_attempt_id and a.fulfillment_authorization_kind='APPROVED_PAYMENT';
  insert into access_bancard_evidence.queries(observation_id,order_id,payment_attempt_id,target,observation,financial,canonical_result,authorization_id)
    values(p_observation_id,p_order_id,p_payment_attempt_id,original,p_observation,financial,outcome,auth_id);
  return public.read_access_bancard_query_observation(p_order_id,p_payment_attempt_id,p_observation_id)
    || pg_catalog.jsonb_build_object('replay',false);
end;
$record$;

-- Preserve the public 053 OID, signature, ACL, owner, search path, return values and original financial body.
-- Add one observation-only statement after the order/attempt identity was revalidated under its original locks.
do $patch$
declare
  fn regprocedure:='public.confirm_bancard_access_payment(text,text,text,text,text,text,text,text,text,jsonb)'::regprocedure;
  src text; definition text; anchor text:=E'  select coalesce(array_agg(stock_keys.key_text order by stock_keys.key_text), array[]::text[])\n  into v_stock_keys_before';
  addition text:=$observer$  if v_order.source_type='event' and p_callback_payload is not null
     and pg_catalog.jsonb_typeof(p_callback_payload)='object'
     and p_callback_payload->>'shop_process_id'=v_shop_process_id
     and p_callback_payload->>'amount'=v_amount and p_callback_payload->>'currency'=v_currency
     and p_callback_payload->>'response_code'=v_response_code
     and p_callback_payload is distinct from v_attempt.callback_payload
     and exists(select 1 from access_bancard_evidence.queries q where q.payment_attempt_id=v_attempt.id)
  then
    insert into access_bancard_evidence.late_callbacks(payment_attempt_id,callback_sha256)
      values(v_attempt.id,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
        pg_catalog.jsonb_build_array(v_shop_process_id,v_amount,v_currency,v_response,v_response_code,v_authorization_number,v_ticket_number)::text,'UTF8')),'hex'))
      on conflict do nothing;
  end if;

$observer$;
begin
  select prosrc,pg_catalog.pg_get_functiondef(oid) into strict src,definition from pg_catalog.pg_proc where oid=fn;
  if pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(src,'UTF8')),'hex')
     <> '86262d171bd49038c14d5d621d5c59be4cf5b8fb6c3bf5ef9d53f0cf20d8e82d'
     or pg_catalog.cardinality(pg_catalog.string_to_array(src,anchor))<>2 then
    raise exception using errcode='55000',message='Unexpected canonical Bancard transition preimage';
  end if;
  execute pg_catalog.replace(definition,anchor,addition||anchor);
end;
$patch$;

revoke all on function public.read_access_bancard_query_target(uuid,uuid),
  public.read_access_bancard_query_observation(uuid,uuid,uuid),
  public.record_access_bancard_query_observation(uuid,uuid,uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.read_access_bancard_query_target(uuid,uuid),
  public.read_access_bancard_query_observation(uuid,uuid,uuid),
  public.record_access_bancard_query_observation(uuid,uuid,uuid,jsonb,jsonb) to service_role;
-- Compact proof for an internal, already-authorized fulfillment operator. No callback or provider secrets are returned.
create function public.read_access_bancard_fulfillment_query_proof(p_order_id uuid,p_payment_attempt_id uuid)
returns jsonb language sql stable security definer set search_path='' as $proof$
  select pg_catalog.jsonb_build_object('source','bancard_query','observation_id',q.observation_id,
    'observed_at',q.observed_at,'order_id',o.id,'payment_attempt_id',p.id,'authorization_id',a.authorization_id,
    'shop_process_id',q.observation->>'shop','amount',q.observation->>'amount','currency',q.observation->>'currency',
    'response',q.observation->>'response','code',q.observation->>'code','environment',q.target->>'environment',
    'merchant_sha256',q.target->>'merchant_sha256','financial',q.financial)
  from access_bancard_evidence.queries q
  join public.access_orders o on o.id=q.order_id
  join public.payment_attempts p on p.id=q.payment_attempt_id and p.order_id=o.id
  join public.access_order_fulfillment_authorizations a on a.order_id=o.id and a.payment_attempt_id=p.id
    and a.authorization_id=o.fulfillment_authorization_id and a.authorization_id=q.authorization_id
  where o.id=p_order_id and p.id=p_payment_attempt_id and o.source_type='event' and o.order_source='electronic_checkout'
    and o.status='paid' and p.status='approved' and pg_catalog.isfinite(p.confirmed_at) and a.fulfillment_authorization_kind='APPROVED_PAYMENT'
    and q.financial='approved' and q.canonical_result->'ok'='true'::jsonb and q.canonical_result->>'status'='approved'
    and q.observation->>'kind'='approval' and q.observation->>'response'='S' and q.observation->>'code'='00'
    and q.observation->>'shop'=p.provider_attempt_ref and q.observation->>'amount'=p.provider_amount_text
    and q.observation->>'currency'=p.currency and q.observation->>'ticket'=p.provider_transaction_id
    and q.target=public.read_access_bancard_query_target(o.id,p.id)
    and not exists(select 1 from public.access_reconciliation_cases c where c.order_id=o.id and c.status='open')
    -- An older approval must not qualify a later uncertain or contradictory query for this operator.
    and not exists(select 1 from access_bancard_evidence.queries later
      where later.payment_attempt_id=p.id and later.observation_id<>q.observation_id and later.observed_at>=q.observed_at
        and (later.financial<>'approved' or later.observation->>'kind'<>'approval'))
  order by q.observed_at desc,q.observation_id desc limit 1
$proof$;
revoke all on function public.read_access_bancard_fulfillment_query_proof(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_access_bancard_fulfillment_query_proof(uuid,uuid) to service_role;

-- A dispatch is a consumed permission to start one query. It is independent of a bank observation.
-- Its row survives an empty journal, a process restart and a change of application replica.
create table access_bancard_evidence.query_dispatches (
  observation_id uuid primary key,
  grant_id uuid not null unique,
  dispatch_sha256 text not null unique check (dispatch_sha256 ~ '^[0-9a-f]{64}$'),
  -- A spent operational UUID survives removal of a subject and introduces no new constraint on that subject.
  order_id uuid not null,
  payment_attempt_id uuid not null,
  target jsonb not null,
  registered_at timestamptz not null default clock_timestamp(),
  start_before timestamptz not null check (isfinite(start_before)),
  consumed_at timestamptz,
  handoff_sha256 text,
  sender_entered_at timestamptz,
  check (handoff_sha256 is null or consumed_at is not null),
  check (sender_entered_at is null or handoff_sha256 is not null)
);
alter table access_bancard_evidence.query_dispatches enable row level security;
revoke all on access_bancard_evidence.query_dispatches from public,anon,authenticated,service_role;

-- Only the controller registers the UUID from its exclusive grant. The query CLI cannot self-register.
create function public.register_access_bancard_query_dispatch(
  p_order_id uuid,p_payment_attempt_id uuid,p_observation_id uuid,p_grant_id uuid,p_dispatch_sha256 text,
  p_shop_process_id text,p_environment text,p_merchant_sha256 text,p_start_before timestamptz
) returns jsonb language plpgsql volatile security definer set search_path='' as $register$
declare
  original jsonb;
  registered uuid;
  now_at timestamptz:=pg_catalog.clock_timestamp();
begin
  if p_observation_id is null or p_grant_id is null or p_dispatch_sha256 is null or p_dispatch_sha256 !~ '^[0-9a-f]{64}$'
     or p_start_before is null or not pg_catalog.isfinite(p_start_before)
     or p_start_before<=now_at or p_start_before>now_at+interval '60 minutes' then return null; end if;
  original:=public.read_access_bancard_query_target(p_order_id,p_payment_attempt_id);
  if original is null or original->>'shop_process_id' is distinct from p_shop_process_id
     or original->>'environment' is distinct from p_environment
     or original->>'merchant_sha256' is distinct from p_merchant_sha256 then return null; end if;
  if exists(select 1 from access_bancard_evidence.queries where observation_id=p_observation_id) then return null; end if;
  insert into access_bancard_evidence.query_dispatches(observation_id,grant_id,dispatch_sha256,order_id,payment_attempt_id,target,start_before)
    values(p_observation_id,p_grant_id,p_dispatch_sha256,p_order_id,p_payment_attempt_id,original,p_start_before)
    on conflict do nothing returning observation_id into registered;
  if registered is null then return null; end if;
  return pg_catalog.jsonb_build_object('state','registered','observation_id',registered,'grant_id',p_grant_id,
    'dispatch_sha256',p_dispatch_sha256,'target',original,'start_before',p_start_before);
end;$register$;

-- A replay of the full launcher command first checks its own UUID without acquiring a row lock or attempting an UPDATE.
create function public.read_access_bancard_query_dispatch_ready(
  p_order_id uuid,p_payment_attempt_id uuid,p_observation_id uuid,p_dispatch_id uuid
) returns jsonb language sql stable security definer set search_path='' as $ready$
  select pg_catalog.jsonb_build_object('state','available','observation_id',d.observation_id)
  from access_bancard_evidence.query_dispatches d
  where d.observation_id=p_observation_id and d.order_id=p_order_id and d.payment_attempt_id=p_payment_attempt_id
    and d.dispatch_sha256=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_dispatch_id::text,'UTF8')),'hex')
    and d.consumed_at is null and d.start_before>pg_catalog.statement_timestamp()
$ready$;

-- The sole winning RPC response is acknowledged before the bank runner is invoked.
-- Neither this RPC nor read_access_bancard_query_observation can reopen the dispatch.
create function public.consume_access_bancard_query_dispatch(
  p_order_id uuid,p_payment_attempt_id uuid,p_observation_id uuid,p_dispatch_id uuid
) returns jsonb language plpgsql volatile security definer set search_path='' as $consume$
declare
  slot access_bancard_evidence.query_dispatches%rowtype;
  started timestamptz;
  handoff uuid;
begin
  select * into slot from access_bancard_evidence.query_dispatches
    where observation_id=p_observation_id and dispatch_sha256=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_dispatch_id::text,'UTF8')),'hex') and order_id=p_order_id
      and payment_attempt_id=p_payment_attempt_id and consumed_at is null for update;
  if not found then return null; end if;
  started:=pg_catalog.clock_timestamp();
  update access_bancard_evidence.query_dispatches set consumed_at=started where observation_id=slot.observation_id;
  if started>=slot.start_before
     or public.read_access_bancard_query_target(p_order_id,p_payment_attempt_id) is distinct from slot.target
     or exists(select 1 from access_bancard_evidence.queries where observation_id=slot.observation_id)
     then return null; end if;
  -- Only this committed response carries the transient handoff. It never appears in argv, environment, logs or readback.
  handoff:=pg_catalog.gen_random_uuid();
  update access_bancard_evidence.query_dispatches
     set handoff_sha256=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(handoff::text,'UTF8')),'hex')
   where observation_id=slot.observation_id;
  return pg_catalog.jsonb_build_object('state','consumed','observation_id',slot.observation_id,
    'dispatch_id',p_dispatch_id,'target',slot.target,'start_before',slot.start_before,'handoff',handoff);
end;$consume$;

-- Protect the process boundary itself: a duplicated IPC handoff cannot result in two sends.
create function public.begin_access_bancard_query_http(
  p_order_id uuid,p_payment_attempt_id uuid,p_observation_id uuid,p_dispatch_id uuid,p_handoff uuid
) returns jsonb language plpgsql volatile security definer set search_path='' as $begin_http$
declare
  slot access_bancard_evidence.query_dispatches%rowtype;
  entered timestamptz;
begin
  select * into slot from access_bancard_evidence.query_dispatches
    where observation_id=p_observation_id and order_id=p_order_id and payment_attempt_id=p_payment_attempt_id
      and consumed_at is not null and sender_entered_at is null
      and dispatch_sha256=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_dispatch_id::text,'UTF8')),'hex')
      and handoff_sha256=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_handoff::text,'UTF8')),'hex') for update;
  if not found then return null; end if;
  entered:=pg_catalog.clock_timestamp();
  update access_bancard_evidence.query_dispatches set sender_entered_at=entered where observation_id=slot.observation_id;
  if entered>=slot.start_before or public.read_access_bancard_query_target(p_order_id,p_payment_attempt_id) is distinct from slot.target
     or exists(select 1 from access_bancard_evidence.queries where observation_id=p_observation_id)
     then return null; end if;
  return pg_catalog.jsonb_build_object('state','sender_entered','observation_id',slot.observation_id,
    'dispatch_id',p_dispatch_id,'target',slot.target);
end;$begin_http$;
revoke all on function public.register_access_bancard_query_dispatch(uuid,uuid,uuid,uuid,text,text,text,text,timestamptz),
  public.read_access_bancard_query_dispatch_ready(uuid,uuid,uuid,uuid),
  public.consume_access_bancard_query_dispatch(uuid,uuid,uuid,uuid),
  public.begin_access_bancard_query_http(uuid,uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.register_access_bancard_query_dispatch(uuid,uuid,uuid,uuid,text,text,text,text,timestamptz),
  public.read_access_bancard_query_dispatch_ready(uuid,uuid,uuid,uuid),
  public.consume_access_bancard_query_dispatch(uuid,uuid,uuid,uuid),
  public.begin_access_bancard_query_http(uuid,uuid,uuid,uuid,uuid) to service_role;

commit;
