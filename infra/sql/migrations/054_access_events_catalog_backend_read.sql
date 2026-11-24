-- Events integration R2. Fresh 001–052 + accepted 053, then this sole 054.
-- R1 backend read grants are retained. No protected object is replaced.
-- First-use trace lives on the canonical entry; no parallel activity ledger.
begin;
do $precondition$
begin
  if not exists (
    select 1 from pg_catalog.pg_attribute
    where attrelid='public.access_orders'::regclass
      and attname='m053_issuance_history_state' and not attisdropped
  ) then raise exception 'Accepted M053 installation required'; end if;
end;
$precondition$;

grant select (
  id,slug,title,status,starts_at,timezone,location_name,address,
  organizer_name,description,cover_image_url
) on public.events to service_role;
grant select (event_id,auth_user_id,role,display_name)
on public.event_panel_users to service_role;

-- Existing used_at / used_by retain their definitions. Only this new Event field
-- is added. A pre-existing consumed Event without method cannot be guessed or
-- backfilled: validation must stop that installation for a separate disposition.
alter table public.access_entries add column event_checkin_method text null;
alter table public.access_entries add constraint access_entries_event_first_use_trace_chk
check (
  (source_type <> 'event' and event_checkin_method is null)
  or (source_type = 'event' and (
    (checkin_status='unused' and event_checkin_method is null)
    or (checkin_status='used' and used_by is not null
      and event_checkin_method is not null and event_checkin_method in ('qr','manual'))
  ))
);

create function public.guard_access_event_first_use() returns trigger
language plpgsql security definer set search_path='' as $body$
begin
  -- Preserve the pre-existing fixture-owner cleanup protocol; never enabled by
  -- this RPC or available through the non-superuser PostgREST connector.
  if session_user='postgres'
    and pg_catalog.current_setting('app.access_core_allow_fulfillment_cleanup',true)='on' then
    if tg_op='DELETE' then return old; end if;
    return new;
  end if;
  if old.source_type='event' and old.checkin_status='used' then
    if tg_op='DELETE' then
      raise exception using errcode='55000',message='Event first use is immutable';
    end if;
    if row(new.checkin_status,new.used_at,new.used_by,new.event_checkin_method)
       is distinct from row(old.checkin_status,old.used_at,old.used_by,old.event_checkin_method) then
      raise exception using errcode='55000',message='Event first use is immutable';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$body$;
revoke all on function public.guard_access_event_first_use() from public,anon,authenticated,service_role;
create trigger access_entries_event_first_use_immutable
before update or delete on public.access_entries
for each row execute function public.guard_access_event_first_use();

-- Private, deterministic predicate used by the real writer. Tests of equality
-- invoke this predicate as fixture owner, never a public supplied clock.
create function public.access_event_checkin_window_contains(
  p_from timestamptz,p_to timestamptz,p_observed_at timestamptz
) returns boolean language sql immutable security invoker set search_path='' as $body$
  select coalesce(p_from <= p_observed_at and p_observed_at <= p_to,false);
$body$;
revoke all on function public.access_event_checkin_window_contains(timestamptz,timestamptz,timestamptz)
from public,anon,authenticated,service_role;

create function public.consume_access_event_entry(
  p_event_id uuid,p_actor_auth_user_id uuid,p_selector uuid,p_method text
) returns jsonb language plpgsql volatile security definer set search_path='' as $body$
declare
  v_entry_id uuid; v_order_id uuid; v_role text; v_now timestamptz;
  v_entry public.access_entries%rowtype;
  v_order public.access_orders%rowtype;
  v_event public.events%rowtype;
  v_gate jsonb; v_summary jsonb; v_result jsonb; v_label text;
  v_invalid constant jsonb := '{"result":{"outcome":"invalid"},"entryId":null,"firstUseMethod":null}'::jsonb;
begin
  if p_method is null or p_method not in ('qr','manual') or p_selector is null then
    raise exception using errcode='22023',message='Invalid Event check-in request';
  end if;
  if p_event_id is null or p_actor_auth_user_id is null or not exists (
    select 1 from public.event_panel_users
    where event_id=p_event_id and auth_user_id=p_actor_auth_user_id and role in ('owner','staff')
  ) then raise exception using errcode='42501',message='Event check-in not authorized'; end if;

  if p_method='qr' then
    select id,order_id into v_entry_id,v_order_id from public.access_entries
    where source_type='event' and event_id=p_event_id and local_id is null and checkin_token=p_selector;
  else
    select id,order_id into v_entry_id,v_order_id from public.access_entries
    where source_type='event' and event_id=p_event_id and local_id is null and id=p_selector;
  end if;
  if not found then return v_invalid; end if;

  -- Same parent-first mutex as Access writers; no entry -> parent late edge.
  select * into v_order from public.access_orders where id=v_order_id for update;
  if not found or v_order.source_type<>'event' or v_order.event_id is distinct from p_event_id
    or v_order.local_id is not null then return v_invalid; end if;
  select * into v_event from public.events where id=p_event_id for share;
  if not found then return v_invalid; end if;
  select role into v_role from public.event_panel_users
    where event_id=p_event_id and auth_user_id=p_actor_auth_user_id and role in ('owner','staff') for share;
  if not found then raise exception using errcode='42501',message='Event check-in not authorized'; end if;
  select * into v_entry from public.access_entries
    where id=v_entry_id and order_id=v_order_id and source_type='event'
      and event_id=p_event_id and local_id is null for update;
  if not found then return v_invalid; end if;

  select name_snapshot into v_label from public.access_order_items
    where id=v_entry.order_item_id and order_id=v_order_id;
  if not found then return v_invalid; end if;
  v_summary:=pg_catalog.jsonb_build_object('ticketLabel',v_label,
    'holderDisplayName',pg_catalog.btrim(v_entry.attendee_name||' '||v_entry.attendee_last_name));

  -- Authorized replay returns the first fact, even after the window has closed.
  if v_entry.checkin_status='used' then
    if v_entry.used_at is null or v_entry.used_by is null
      or v_entry.event_checkin_method is null then return v_invalid; end if;
    return pg_catalog.jsonb_build_object('result',v_summary||pg_catalog.jsonb_build_object(
      'outcome','already_used','checkedInAt',
      pg_catalog.to_char(v_entry.used_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
      'entryId',v_entry.id,'firstUseMethod',v_entry.event_checkin_method);
  end if;
  if v_entry.status='voided' then
    return pg_catalog.jsonb_build_object('result',v_summary||'{"outcome":"voided"}'::jsonb,
      'entryId',v_entry.id,'firstUseMethod',null);
  end if;
  if v_entry.status<>'issued' or v_entry.checkin_status<>'unused'
    or v_entry.used_at is not null or v_entry.used_by is not null
    or v_entry.event_checkin_method is not null then return v_invalid; end if;

  -- Reuse the accepted read-only replay eligibility under the parent mutex.
  -- This neither authorizes a new sale nor issues entries, and adds no financial
  -- exclusions or Event publication/sales reauthorization.
  v_gate:=public.access_order_current_eligibility(v_order_id,'REPLAY');
  if (v_gate->>'eligible')::boolean is not true then return v_invalid; end if;

  -- Single effective instant AFTER every relevant lock wait and before decision.
  v_now:=pg_catalog.clock_timestamp();
  if not public.access_event_checkin_window_contains(v_event.checkin_valid_from,v_event.checkin_valid_to,v_now) then
    v_result:=v_summary||pg_catalog.jsonb_build_object('outcome',
      case when v_now<v_event.checkin_valid_from then 'too_early' else 'expired' end);
    return pg_catalog.jsonb_build_object('result',v_result,'entryId',v_entry.id,'firstUseMethod',null);
  end if;

  -- Consumption, actor, time and fixed server method are one canonical row write.
  -- Any guard/constraint/trace persistence error aborts the entire transaction.
  update public.access_entries set checkin_status='used',used_at=v_now,
    used_by=p_actor_auth_user_id,event_checkin_method=p_method
    where id=v_entry.id;
  return pg_catalog.jsonb_build_object('result',v_summary||pg_catalog.jsonb_build_object(
    'outcome','checked_in','checkedInAt',
    pg_catalog.to_char(v_now at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
    'entryId',v_entry.id,'firstUseMethod',p_method);
end;
$body$;
revoke all on function public.consume_access_event_entry(uuid,uuid,uuid,text)
from public,anon,authenticated,service_role;

create function public.check_in_access_event_by_token(
  p_event_id uuid,p_actor_auth_user_id uuid,p_checkin_token uuid
) returns jsonb language sql volatile security definer set search_path='' as $body$
  select public.consume_access_event_entry(p_event_id,p_actor_auth_user_id,p_checkin_token,'qr');
$body$;
revoke all on function public.check_in_access_event_by_token(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.check_in_access_event_by_token(uuid,uuid,uuid) to service_role;

create function public.check_in_access_event_manually(
  p_event_id uuid,p_actor_auth_user_id uuid,p_entry_id uuid
) returns jsonb language sql volatile security definer set search_path='' as $body$
  select public.consume_access_event_entry(p_event_id,p_actor_auth_user_id,p_entry_id,'manual');
$body$;
revoke all on function public.check_in_access_event_manually(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.check_in_access_event_manually(uuid,uuid,uuid) to service_role;
commit;
