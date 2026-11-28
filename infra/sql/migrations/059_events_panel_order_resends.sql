-- Events panel: an explicit owner request is a separate obligation of the same email worker.
-- Existing signatures, first-delivery generation, public sent markers and bank writers are untouched.
begin;
set local search_path = pg_catalog;
create schema access_event_resend authorization postgres;
revoke all on schema access_event_resend from public, anon, authenticated, service_role;

-- A business refusal binds the submitted UUID, but creates neither an email obligation nor activity.
-- Authorization failures and out-of-scope subjects are rejected before this private journal.
create table access_event_resend.decisions (
  request_id uuid primary key,
  order_id uuid not null, event_id uuid not null, actor_id uuid not null,
  status text not null check(status in ('requested','no_eligible_entries','first_delivery_unavailable','previous_resend_unresolved','rate_limited')),
  eligible_count integer,
  decided_at timestamptz not null default clock_timestamp(),
  foreign key(order_id,event_id) references public.access_orders(id,event_id),
  unique(request_id,order_id,event_id,actor_id),
  check ((status='requested' and eligible_count is not null and eligible_count>0) or (status<>'requested' and eligible_count is null))
);
alter table access_event_resend.decisions enable row level security;
revoke all on access_event_resend.decisions from public,anon,authenticated,service_role;

create table access_event_resend.requests (
  request_id uuid primary key,
  order_id uuid not null,
  event_id uuid not null,
  actor_id uuid not null,
  activity_id uuid not null unique default gen_random_uuid(),
  authorization_id uuid not null,
  item_revision bigint not null,
  payment_revision bigint not null,
  generation integer not null check (generation > 1),
  entry_ids uuid[] not null check (cardinality(entry_ids)>0 and array_position(entry_ids,null) is null),
  snapshot_hash text not null check(snapshot_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp(),
  state text not null default 'requested' check (state in
    ('requested','leased','claimed','admitted','accepted','denied','failed','ambiguous','review')),
  lease_token uuid, lease_epoch integer not null default 0 check(lease_epoch>=0), lease_expires_at timestamptz,
  next_attempt_at timestamptz not null default clock_timestamp(),
  attempt_id uuid unique, admission_id uuid unique, preclaim_code text,
  unique(order_id,generation),
  foreign key(request_id,order_id,event_id,actor_id) references access_event_resend.decisions(request_id,order_id,event_id,actor_id),
  foreign key(order_id,event_id) references public.access_orders(id,event_id),
  foreign key(authorization_id,order_id,item_revision) references public.access_order_fulfillment_authorizations(authorization_id,order_id,authorized_item_set_revision),
  foreign key(attempt_id,order_id) references public.access_email_delivery_attempts(id,order_id),
  foreign key(admission_id) references public.access_email_delivery_admissions(admission_id),
  foreign key(activity_id) references public.access_activity_events(id) deferrable initially deferred,
  check ((lease_token is null) = (lease_expires_at is null))
);
create unique index access_event_resend_one_unresolved on access_event_resend.requests(order_id)
 where state not in ('accepted','denied');
create unique index access_event_resend_lease_identity on access_event_resend.requests(lease_token)
 where lease_token is not null;
create index access_event_resend_job on access_event_resend.requests(next_attempt_at,created_at,request_id)
 where state in ('requested','leased');
create index access_event_resend_rate on access_event_resend.requests(order_id,actor_id,created_at);
alter table access_event_resend.requests enable row level security;
revoke all on access_event_resend.requests from public,anon,authenticated,service_role;

-- Extend the two closed activity checks with ONE new nominal alternative. Retain each old expression.
do $extend$
declare k text; previous text;
begin
 foreach k in array array['access_activity_values_chk','access_activity_entity_action_chk'] loop
  select pg_get_expr(conbin,conrelid) into strict previous from pg_constraint
  where conrelid='public.access_activity_events'::regclass and conname=k and convalidated and contype='c';
  execute format('alter table public.access_activity_events drop constraint %I',k);
  execute format($ddl$alter table public.access_activity_events add constraint %I check (
    (%s) or coalesce((source='EVENTS_PANEL_RESEND' and entity_type='EMAIL_RESEND' and action='EMAIL_RESEND_REQUESTED'
    and actor_kind='EVENT_OWNER' and actor_id is not null and metadata='{}'::jsonb
    and isfinite(created_at) and octet_length(operation_key_digest)=32 and octet_length(request_digest)=32
    and authorization_id is not null and authorized_item_set_revision is not null and payment_attempt_id is not null
    and num_nonnulls(refund_case_id,reconciliation_case_id,delivery_attempt_id,delivery_admission_id,provider_call_ordinal,
                     checkout_id,repair_missing_digest,repair_before_digest)=0),false))$ddl$,k,previous);
 end loop;
end;$extend$;
create or replace trigger access_activity_system_scope_guard before insert on public.access_activity_events
 for each row when (new.source <> 'EVENTS_PANEL_RESEND') execute function public.guard_access_m053_system_activity();

create function access_event_resend.activity_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare r access_event_resend.requests%rowtype;
begin
 select * into r from access_event_resend.requests where activity_id=new.id;
 if not found or row(r.order_id,r.event_id,r.actor_id,r.authorization_id,r.item_revision)
    is distinct from row(new.order_id,new.event_id,new.actor_id,new.authorization_id,new.authorized_item_set_revision)
    or new.operation_key_digest<>sha256(convert_to('event_email_resend/'||r.request_id::text,'UTF8'))
    or new.request_digest<>sha256(convert_to(jsonb_build_array(r.request_id,r.event_id,r.order_id,r.actor_id,r.authorization_id,r.generation,r.snapshot_hash)::text,'UTF8'))
    or not exists(select from public.access_order_fulfillment_authorizations a where a.authorization_id=r.authorization_id and a.order_id=r.order_id and a.payment_attempt_id=new.payment_attempt_id)
 then raise exception using errcode='23514',message='Event resend activity identity mismatch';end if;
 return new;
end;$$;
create trigger access_event_resend_activity before insert on public.access_activity_events
 for each row when (new.source='EVENTS_PANEL_RESEND') execute function access_event_resend.activity_guard();

-- Inputs which affect the rendered message are frozen by hash. QR and address stay in their authoritative rows.
create function access_event_resend.snapshot(p_order uuid)
returns table(ids uuid[], fingerprint text, message_data jsonb)
language sql stable security invoker set search_path='' as $$
  select coalesce(s.ids,'{}'::uuid[]),encode(sha256(convert_to(msg.body::text,'UTF8')),'hex'),msg.body
  from public.access_orders o join public.events e on e.id=o.event_id
  cross join lateral (select array_agg(x.id order by x.order_item_id,x.unit_index,x.id) ids,
    jsonb_agg(jsonb_build_object('id',x.id,'orderItemId',x.order_item_id,'unitIndex',x.unit_index,
       'ticketName',i.name_snapshot,'checkinToken',x.checkin_token,'attendeeName',x.attendee_name,'attendeeLastName',x.attendee_last_name)
       order by x.order_item_id,x.unit_index,x.id) material
    from public.access_entries x join public.access_order_items i on i.id=x.order_item_id and i.order_id=x.order_id
      and i.access_ticket_type_id=x.access_ticket_type_id
    where x.order_id=o.id and x.event_id=o.event_id and x.local_id is null and x.source_type='event'
      and x.status='issued' and x.checkin_status='unused') s
  cross join lateral (select jsonb_build_object('buyerEmail',o.buyer_email,
    'buyerName',coalesce(nullif(btrim(o.buyer_name||' '||o.buyer_last_name),''),'Cliente'),'publicRef',o.public_ref,
    'accessDate',o.access_date,'sourceName',coalesce(nullif(btrim(e.title),''),'Tairet'),'entries',coalesce(s.material,'[]'::jsonb)) as body) msg
  where o.id=p_order and o.source_type='event' and o.local_id is null;
$$;

create function access_event_resend.eligible(p_order uuid,p_actor uuid,p_authority uuid,p_item bigint,p_payment bigint)
returns boolean language plpgsql volatile security invoker set search_path='' as $$
declare o public.access_orders%rowtype; f public.access_order_fulfillments%rowtype; blocked boolean;
begin
 -- Same parent-first mutex as check-in, payment and stock authority. Hold relevant inputs to admission COMMIT.
 select * into o from public.access_orders where id=p_order for update;
 if not found or o.source_type<>'event' or o.local_id is not null or o.status<>'paid' or o.order_source is distinct from 'electronic_checkout'
    or row(o.fulfillment_authorization_id,o.authorized_item_set_revision,o.item_set_revision,o.payment_evidence_revision)
       is distinct from row(p_authority,p_item,p_item,p_payment) then return false;end if;
 perform 1 from public.event_panel_users where auth_user_id=p_actor and event_id=o.event_id and role='owner' for share;
 if not found then return false;end if;
 if to_regprocedure('access_transition_history.delivery_closed(uuid)') is not null then
   execute 'select access_transition_history.delivery_closed($1)' into blocked using o.id;
   if blocked then return false;end if;
 end if;
 perform 1 from public.payment_attempts where order_id=o.id order by id for share;
 perform 1 from public.access_ticket_types t where exists(select from public.access_order_items i where i.order_id=o.id and i.access_ticket_type_id=t.id) order by t.id for share;
 perform 1 from public.access_stock_limits s where s.access_date=o.access_date and exists(select from public.access_order_items i where i.order_id=o.id and i.access_ticket_type_id=s.access_ticket_type_id) order by s.access_ticket_type_id for share;
 select * into f from public.access_order_fulfillments where order_id=o.id for share;
 if not found or f.email_status<>'sent' or f.email_sent_at is null or f.issuance_status<>'complete'
   or f.issuance_review_status<>'none' or f.authorization_id is distinct from p_authority or f.issued_entries<>f.expected_entries or f.issued_entries<1
   or (f.reconcile_lease_token is not null and f.reconcile_lease_expires_at>clock_timestamp())
   or not exists(select from public.access_order_fulfillment_authorizations a where a.authorization_id=p_authority and a.order_id=o.id
     and a.fulfillment_authorization_kind='APPROVED_PAYMENT' and a.payment_attempt_id=f.approved_payment_attempt_id)
   or exists(select from public.access_reconciliation_cases c where c.order_id=o.id and c.status<>'resolved')
   or exists(select from public.access_email_delivery_attempts d where d.order_id=o.id and d.generation=f.email_generation and d.status in ('processing','ambiguous'))
   or exists(select from public.access_email_delivery_admissions ad where ad.order_id=o.id and ad.generation=f.email_generation and ad.decision='ADMITTED' and ad.observed_outcome is null)
 then return false;end if;
 perform 1 from public.events where id=o.event_id for share;
 perform 1 from public.access_entries where order_id=o.id order by order_item_id,unit_index,id for share;
 return not exists(select from public.access_entries where order_id=o.id and (email_status<>'sent' or email_sent_at is null))
   and (public.access_order_current_eligibility(o.id,'ADMIT_EMAIL')->'eligible') is not distinct from 'true'::jsonb;
end;$$;

create function public.request_access_event_email_resend(p_event_id uuid,p_actor_id uuid,p_order_id uuid,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.access_orders%rowtype; r access_event_resend.requests%rowtype; s record; next_gen integer;
 previous access_event_resend.decisions%rowtype; decision text;
begin
 if num_nonnulls(p_event_id,p_actor_id,p_order_id,p_request_id)<>4 then raise exception using errcode='22023',message='Required resend identity missing';end if;
 if not exists(select from public.event_panel_users where event_id=p_event_id and auth_user_id=p_actor_id and role='owner') then return jsonb_build_object('status','forbidden');end if;
 -- Serialize requests reusing one UUID even if two owners name different orders.
 perform pg_advisory_xact_lock(hashtextextended('access-event-resend-request:'||p_request_id::text,0));
 select * into o from public.access_orders where id=p_order_id and event_id=p_event_id and source_type='event' and local_id is null for update;
 if not found then return jsonb_build_object('status','not_found');end if;
 perform 1 from public.event_panel_users where event_id=p_event_id and auth_user_id=p_actor_id and role='owner' for share;
 if not found then return jsonb_build_object('status','forbidden');end if;
 select * into previous from access_event_resend.decisions where request_id=p_request_id;
 if found then
   if row(previous.order_id,previous.event_id,previous.actor_id) is distinct from row(p_order_id,p_event_id,p_actor_id)
     then return jsonb_build_object('status','request_conflict');end if;
   if previous.status='requested' then
     return jsonb_build_object('status','requested','requestId',previous.request_id,'eligibleCount',previous.eligible_count);
   end if;
   return jsonb_build_object('status',previous.status);
 end if;
 if exists(select from access_event_resend.requests where order_id=o.id and state not in ('accepted','denied')) then
   decision:='previous_resend_unresolved';
 elsif not access_event_resend.eligible(o.id,p_actor_id,o.fulfillment_authorization_id,o.authorized_item_set_revision,o.payment_evidence_revision) then
   decision:='first_delivery_unavailable';
 else
   select * into strict s from access_event_resend.snapshot(o.id);
   if cardinality(s.ids)=0 then decision:='no_eligible_entries';
   elsif (select count(*) from access_event_resend.requests where actor_id=p_actor_id and order_id=o.id and created_at>clock_timestamp()-interval '24 hours')>=3
     then decision:='rate_limited';end if;
 end if;
 if decision is not null then
   insert into access_event_resend.decisions(request_id,order_id,event_id,actor_id,status)
     values(p_request_id,o.id,o.event_id,p_actor_id,decision);
   return jsonb_build_object('status',decision);
 end if;
 insert into access_event_resend.decisions(request_id,order_id,event_id,actor_id,status,eligible_count)
   values(p_request_id,o.id,o.event_id,p_actor_id,'requested',cardinality(s.ids));
 select greatest(f.email_generation,coalesce((select max(generation) from access_event_resend.requests where order_id=o.id),0),
     coalesce((select max(generation) from public.access_email_delivery_attempts where order_id=o.id),0))+1
 into strict next_gen from public.access_order_fulfillments f where f.order_id=o.id;
 insert into access_event_resend.requests(request_id,order_id,event_id,actor_id,authorization_id,item_revision,payment_revision,generation,entry_ids,snapshot_hash)
 values(p_request_id,o.id,o.event_id,p_actor_id,o.fulfillment_authorization_id,o.authorized_item_set_revision,o.payment_evidence_revision,next_gen,s.ids,s.fingerprint)
 returning * into strict r;
 insert into public.access_activity_events(id,event_id,order_id,entity_type,action,source,actor_kind,actor_id,
     authorization_id,authorized_item_set_revision,payment_attempt_id,operation_key_digest,request_digest)
 select r.activity_id,r.event_id,r.order_id,'EMAIL_RESEND','EMAIL_RESEND_REQUESTED','EVENTS_PANEL_RESEND','EVENT_OWNER',r.actor_id,
     r.authorization_id,r.item_revision,a.payment_attempt_id,sha256(convert_to('event_email_resend/'||r.request_id::text,'UTF8')),
     sha256(convert_to(jsonb_build_array(r.request_id,r.event_id,r.order_id,r.actor_id,r.authorization_id,r.generation,r.snapshot_hash)::text,'UTF8'))
 from public.access_order_fulfillment_authorizations a where a.authorization_id=r.authorization_id;
 return jsonb_build_object('status','requested','requestId',r.request_id,'eligibleCount',cardinality(r.entry_ids));
end;$$;

create function access_event_resend.authority(r access_event_resend.requests)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('authorization_id',a.authorization_id,'fulfillment_authorization_kind',a.fulfillment_authorization_kind,
   'source_type',a.source_type,'local_id',a.local_id,'event_id',a.event_id,'authorized_item_set_revision',a.authorized_item_set_revision::text,
   'payment_evidence_revision',r.payment_revision::text,'payment_attempt_id',a.payment_attempt_id)
 from public.access_order_fulfillment_authorizations a where a.authorization_id=r.authorization_id and a.order_id=r.order_id;
$$;

-- Project raw mail material only for its current fenced worker. Return a single SQL snapshot;
-- separate table reads could otherwise build a payload from an intermediate recipient or title.
create function public.read_access_event_resend_message(p_order_id uuid,p_resend_request_id uuid,
 p_reconcile_lease_token uuid,p_reconcile_lease_epoch bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r access_event_resend.requests%rowtype; s record;
begin
 perform 1 from public.access_orders where id=p_order_id for update;
 select * into r from access_event_resend.requests where request_id=p_resend_request_id and order_id=p_order_id for share;
 if not found or r.state<>'leased' or p_reconcile_lease_token is null or r.lease_expires_at<=clock_timestamp()
   or row(r.lease_token,r.lease_epoch) is distinct from row(p_reconcile_lease_token,p_reconcile_lease_epoch)
 then raise exception using errcode='42501',message='Event resend work lease required';end if;
 if not access_event_resend.eligible(r.order_id,r.actor_id,r.authorization_id,r.item_revision,r.payment_revision)
 then return jsonb_build_object('kind','terminal_error','errorCode','order_invalid');end if;
 select * into strict s from access_event_resend.snapshot(r.order_id);
 if row(s.ids,s.fingerprint) is distinct from row(r.entry_ids,r.snapshot_hash) then
   return jsonb_build_object('kind','terminal_error','errorCode','entry_not_deliverable');
 end if;
 return jsonb_build_object('kind','success','orderId',r.order_id,'authorization',access_event_resend.authority(r),'data',s.message_data);
end;$$;

-- Only workers opting into the new purpose receive its fenced items. First-delivery RPC is called unchanged.
create function public.claim_access_fulfillment_batch(p_reconcile_lease_token uuid,p_limit integer,p_lease_seconds integer,p_include_event_resends boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r access_event_resend.requests%rowtype; firsts jsonb; replay boolean; job jsonb;
begin
 if p_include_event_resends is not true or p_reconcile_lease_token is null or p_limit not between 1 and 100 or p_lease_seconds not between 30 and 900 or p_limit is null or p_lease_seconds is null then
   return public.claim_access_fulfillment_batch(p_reconcile_lease_token,p_limit,p_lease_seconds);
 end if;
 -- Hold the original batch mutex before looking in either queue. Concurrent replay sees the same job.
 perform pg_advisory_xact_lock(hashtextextended('access-fulfillment-batch:'||p_reconcile_lease_token::text,0));
 select * into r from access_event_resend.requests where lease_token=p_reconcile_lease_token and lease_expires_at>clock_timestamp() for update;
 if found and r.state<>'leased' then
   return jsonb_build_object('ok',true,'contract_version',2,'claimed_count',0,'idempotent',false,'items','[]'::jsonb);
 end if;
 replay:=found;
 if not replay then
  firsts:=public.claim_access_fulfillment_batch(p_reconcile_lease_token,p_limit,p_lease_seconds);
  if firsts->'ok' is distinct from 'true'::jsonb or (firsts->>'claimed_count')::integer is distinct from 0 then return firsts;end if;
  if access_event_resend.recover_one(p_reconcile_lease_token,p_lease_seconds) then return firsts;end if;
  select * into r from access_event_resend.requests where (state='requested' or (state='leased' and lease_expires_at<=clock_timestamp()))
    and next_attempt_at<=clock_timestamp() order by next_attempt_at,created_at,request_id limit 1 for update skip locked;
  if not found then return firsts;end if;
  update access_event_resend.requests set state='leased',lease_token=p_reconcile_lease_token,lease_epoch=lease_epoch+1,
     lease_expires_at=clock_timestamp()+make_interval(secs=>p_lease_seconds) where request_id=r.request_id returning * into r;
 end if;
 select jsonb_build_object('order_id',r.order_id,'work_authority','AUTHORIZED','authorization',access_event_resend.authority(r),
    'work_type','email','issuance_status',f.issuance_status,'email_status','pending','expected_entries',f.expected_entries,
    'issued_entries',f.issued_entries,'email_generation',r.generation,'reconcile_lease_epoch',r.lease_epoch::text,
    'resend',jsonb_build_object('request_id',r.request_id,'entry_ids',r.entry_ids)) into strict job
 from public.access_order_fulfillments f where f.order_id=r.order_id;
 return jsonb_build_object('ok',true,'contract_version',2,'claimed_count',1,'idempotent',replay,'items',jsonb_build_array(job));
end;$$;

-- Parent then obligation then attempt/admission. Independent requests never borrow the first-delivery fence.
create function access_event_resend.lock_request(p_order uuid,p_request uuid)
returns access_event_resend.requests language plpgsql volatile security invoker set search_path='' as $$
declare r access_event_resend.requests%rowtype;
begin
 perform 1 from public.access_orders where id=p_order for update;
 select * into strict r from access_event_resend.requests where order_id=p_order and request_id=p_request for update;
 return r;
end;$$;
create function access_event_resend.stale(p_order uuid)
returns jsonb language sql immutable security invoker set search_path='' as $$
 select jsonb_build_object('ok',false,'order_id',p_order,'retryable',false,'error',jsonb_build_object('code','stale_lease','message','Stale lease'))
$$;
create function access_event_resend.remaining(deadline timestamptz)
returns bigint language sql volatile security invoker set search_path='' as $$
 select greatest(0,least(2147483647,floor(extract(epoch from (deadline-clock_timestamp()))*1000)))::bigint
$$;

create function public.claim_access_email_delivery(p_order_id uuid,p_reconcile_lease_token uuid,p_reconcile_lease_epoch bigint,
  p_entry_ids uuid[],p_request_payload_hash text,p_template_version text,p_provider text,p_resend_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r access_event_resend.requests%rowtype; d public.access_email_delivery_attempts%rowtype;
 s record; t timestamptz; replay boolean; did uuid;
begin
 r:=access_event_resend.lock_request(p_order_id,p_resend_request_id);
 if p_reconcile_lease_token is null or p_reconcile_lease_epoch is null
   or row(r.lease_token,r.lease_epoch) is distinct from row(p_reconcile_lease_token,p_reconcile_lease_epoch)
   or r.lease_expires_at<=clock_timestamp() or r.state not in ('leased','claimed') then return access_event_resend.stale(p_order_id);end if;
 if p_provider is distinct from 'resend' or p_entry_ids is distinct from r.entry_ids
   or p_request_payload_hash is null or p_request_payload_hash!~'^[0-9a-f]{64}$'
   or p_template_version is null or p_template_version='' or length(p_template_version)>120 or btrim(p_template_version)<>p_template_version
 then raise exception using errcode='22023',message='Invalid resend payload identity';end if;
 replay:=r.attempt_id is not null;
 if replay then
   select * into strict d from public.access_email_delivery_attempts where id=r.attempt_id and order_id=r.order_id for share;
   if row(d.status,d.entry_ids,d.request_payload_hash,d.template_version) is distinct from row('processing'::text,r.entry_ids,p_request_payload_hash,p_template_version)
    then raise exception using errcode='22023',message='Resend claim identity conflict';end if;
 else
   if not access_event_resend.eligible(r.order_id,r.actor_id,r.authorization_id,r.item_revision,r.payment_revision) then
     update access_event_resend.requests set state='review' where request_id=r.request_id;
     return jsonb_build_object('ok',false,'order_id',p_order_id,'retryable',false,'error',jsonb_build_object('code','issuance_ineligible','message','Issuance is ineligible'));
   end if;
   select * into strict s from access_event_resend.snapshot(r.order_id);
   if row(s.ids,s.fingerprint) is distinct from row(r.entry_ids,r.snapshot_hash) then
     update access_event_resend.requests set state='denied' where request_id=r.request_id;
     return jsonb_build_object('ok',false,'order_id',p_order_id,'retryable',false,'error',jsonb_build_object('code','payload_drift','message','Payload drift'));
   end if;
   t:=clock_timestamp();
   if r.lease_expires_at<=t then return access_event_resend.stale(p_order_id);end if;
   did:=gen_random_uuid();
   insert into public.access_email_delivery_attempts(id,order_id,generation,trigger_type,status,idempotency_key,idempotency_expires_at,provider,
      entry_ids,entry_count,entry_snapshot_hash,request_payload_hash,template_version,requested_by_auth_user_id,
      provider_call_count,pre051_provider_call_count,last_provider_call_at,started_at,created_at)
   values(did,r.order_id,r.generation,'manual','processing','access-email-delivery/'||did,t+interval '24 hours','resend',
      r.entry_ids,cardinality(r.entry_ids),r.snapshot_hash,p_request_payload_hash,p_template_version,r.actor_id,1,0,t,t,t) returning * into d;
   update access_event_resend.requests set state='claimed',attempt_id=d.id where request_id=r.request_id;
   perform public.record_access_m053_core_activity(r.order_id,'SYSTEM_EMAIL_CLAIMED',null,null,d.id,null,1,null);
 end if;
 return jsonb_build_object('ok',true,'contract_version',2,'status','processing','order_id',r.order_id,
   'authorization',access_event_resend.authority(r),'delivery_attempt_id',d.id,'provider_call_ordinal',1,'generation',d.generation,
   'provider',d.provider,'idempotency_key',d.idempotency_key,'entry_ids',d.entry_ids,'entry_count',d.entry_count,
   'entry_snapshot_hash',d.entry_snapshot_hash,'request_payload_hash',d.request_payload_hash,'template_version',d.template_version,
   'idempotency_remaining_ms',access_event_resend.remaining(d.idempotency_expires_at),'epoch',r.lease_epoch::text,'idempotent',replay);
end;$$;

create function public.admit_access_email_delivery(p_admission_id uuid,p_order_id uuid,p_delivery_attempt_id uuid,
 p_provider_call_ordinal integer,p_generation integer,p_reconcile_lease_token uuid,p_reconcile_lease_epoch bigint,
 p_request_payload_hash text,p_idempotency_key text,p_resend_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r access_event_resend.requests%rowtype; d public.access_email_delivery_attempts%rowtype;
 ad public.access_email_delivery_admissions%rowtype; s record; why text; replay boolean;
begin
 r:=access_event_resend.lock_request(p_order_id,p_resend_request_id);
 if p_admission_id is null or p_reconcile_lease_token is null or p_reconcile_lease_epoch is null or r.attempt_id is null
   or row(p_delivery_attempt_id,p_provider_call_ordinal,p_generation,p_reconcile_lease_token,p_reconcile_lease_epoch)
    is distinct from row(r.attempt_id,1,r.generation,r.lease_token,r.lease_epoch) then raise exception using errcode='22023',message='Resend admission identity mismatch';end if;
 select * into strict d from public.access_email_delivery_attempts where id=r.attempt_id and order_id=r.order_id for update;
 if row(d.request_payload_hash,d.idempotency_key) is distinct from row(p_request_payload_hash,p_idempotency_key) then raise exception using errcode='22023',message='Resend admission payload mismatch';end if;
 replay:=r.admission_id is not null;
 if replay then
   if r.admission_id<>p_admission_id then raise exception using errcode='22023',message='Resend admission already decided';end if;
   select * into strict ad from public.access_email_delivery_admissions where admission_id=r.admission_id;
 else
   if r.state<>'claimed' or d.status<>'processing' then raise exception using errcode='55000',message='Resend claim is unavailable';end if;
   if not access_event_resend.eligible(r.order_id,r.actor_id,r.authorization_id,r.item_revision,r.payment_revision) then why:='issuance_ineligible';
   else
    select * into strict s from access_event_resend.snapshot(r.order_id);
    if row(s.ids,s.fingerprint) is distinct from row(r.entry_ids,r.snapshot_hash) then why:='payload_drift';end if;
   end if;
   if r.lease_expires_at<=clock_timestamp() then why:='lease_expired';
   elsif d.idempotency_expires_at<=clock_timestamp() then why:='idempotency_window_expired';end if;
   insert into public.access_email_delivery_admissions(admission_id,delivery_attempt_id,provider_call_ordinal,order_id,authorization_id,
      authorized_item_set_revision,payment_evidence_revision,generation,reconcile_lease_token,reconcile_lease_epoch,
      request_payload_hash,idempotency_key,decision,decision_code,decided_at)
   values(p_admission_id,d.id,1,r.order_id,r.authorization_id,r.item_revision,r.payment_revision,r.generation,r.lease_token,r.lease_epoch,
      d.request_payload_hash,d.idempotency_key,case when why is null then 'ADMITTED' else 'DENIED_NO_SEND' end,why,clock_timestamp()) returning * into ad;
   update access_event_resend.requests set admission_id=p_admission_id,state=case when why is null then 'admitted' else 'denied' end where request_id=r.request_id;
   perform public.record_access_m053_core_activity(r.order_id,case when why is null then 'SYSTEM_EMAIL_ADMITTED' else 'SYSTEM_EMAIL_DENIED' end,null,null,d.id,p_admission_id,1,why);
   if why is not null then
    update public.access_email_delivery_attempts set status='failed',error_code=why,finished_at=clock_timestamp() where id=d.id;
   end if;
 end if;
 return jsonb_build_object('ok',true,'contract_version',2,'status',ad.decision,'admission_id',ad.admission_id,'order_id',r.order_id,
  'authorization',access_event_resend.authority(r),'delivery_attempt_id',d.id,'provider_call_ordinal',1,'generation',r.generation,
  'authorization_id',r.authorization_id,'authorized_item_set_revision',r.item_revision::text,'payment_evidence_revision',r.payment_revision::text,
  'epoch',r.lease_epoch::text,'request_payload_hash',d.request_payload_hash,'idempotency_key',d.idempotency_key,'decision_code',ad.decision_code,
  'idempotency_remaining_ms',access_event_resend.remaining(d.idempotency_expires_at),
  'lease_remaining_ms',case when ad.observed_outcome is null then access_event_resend.remaining(r.lease_expires_at) else 0 end,'idempotent',replay);
end;$$;

-- Only the current fence may project an immutable canonical admission receipt into its manual
-- attempt. Late provider outcomes may be recorded independently by M053, as for first delivery.
create function access_event_resend.project_receipt(r access_event_resend.requests, p_fence uuid, p_epoch integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare ad public.access_email_delivery_admissions%rowtype; d public.access_email_delivery_attempts%rowtype; settlement jsonb;
begin
 if r.state<>'admitted' or r.lease_token is distinct from p_fence or r.lease_epoch is distinct from p_epoch
   or r.lease_expires_at<=clock_timestamp() then raise exception using errcode='55000',message='Active resend projection fence required';end if;
 select * into strict ad from public.access_email_delivery_admissions where admission_id=r.admission_id and order_id=r.order_id for update;
 if ad.observed_outcome is null or ad.decision<>'ADMITTED' or ad.m053_receipt_activity_version is distinct from 1
    or row(ad.delivery_attempt_id,ad.generation,ad.authorization_id,ad.authorized_item_set_revision)
    is distinct from row(r.attempt_id,r.generation,r.authorization_id,r.item_revision)
 then raise exception using errcode='55000',message='Canonical resend receipt is missing or inconsistent';end if;
 update public.access_email_delivery_attempts set status=ad.observed_outcome,provider_message_id=ad.observed_provider_message_id,error_code=ad.observed_error_code,
    finished_at=case when ad.observed_outcome='ambiguous' then null else ad.outcome_observed_at end
 where id=ad.delivery_attempt_id and order_id=r.order_id and generation=r.generation and trigger_type='manual'
    and status='processing' and request_payload_hash=ad.request_payload_hash and idempotency_key=ad.idempotency_key
 returning * into strict d;
 update access_event_resend.requests set state=d.status where request_id=r.request_id;
 perform public.record_access_m053_core_activity(r.order_id,'SYSTEM_EMAIL_SETTLED',null,null,d.id,r.admission_id,1,null);
 if d.status='accepted' then
   settlement:=jsonb_build_object('ok',true,'status','accepted','order_id',r.order_id,'delivery_attempt_id',d.id,'accepted',true,'manual_review',false,'idempotent',false);
 else
   settlement:=jsonb_build_object('ok',true,'status','manual_review','order_id',r.order_id,'delivery_attempt_id',d.id,'manual_review',true,'retryable',false,'idempotent',false);
 end if;
 return settlement;
end;$$;

-- Store the authoritative receipt using the existing M053 function, including its exact activity readback.
-- Its first-delivery fence/generation cannot project this later generation into the public "sent" row.
create function public.record_access_email_admitted_outcome(p_admission_id uuid,p_order_id uuid,p_delivery_attempt_id uuid,
 p_reconcile_lease_token uuid,p_reconcile_lease_epoch bigint,p_outcome text,p_provider_message_id text,p_error_code text,
 p_retry_after_seconds integer,p_resend_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r access_event_resend.requests%rowtype; observed jsonb; settlement jsonb; ad public.access_email_delivery_admissions%rowtype;
begin
 r:=access_event_resend.lock_request(p_order_id,p_resend_request_id);
 select * into ad from public.access_email_delivery_admissions where admission_id=r.admission_id and order_id=r.order_id;
 if not found or row(r.admission_id,r.attempt_id,ad.reconcile_lease_token,ad.reconcile_lease_epoch)
   is distinct from row(p_admission_id,p_delivery_attempt_id,p_reconcile_lease_token,p_reconcile_lease_epoch)
 then return jsonb_build_object('ok',false,'retryable',false,'error',jsonb_build_object('code','admission_identity_conflict','message','Admission identity conflict'));end if;
 observed:=public.record_access_email_admitted_outcome(p_admission_id,p_order_id,p_delivery_attempt_id,p_reconcile_lease_token,p_reconcile_lease_epoch,
     p_outcome,p_provider_message_id,p_error_code,p_retry_after_seconds);
 if observed->'ok' is distinct from 'true'::jsonb or observed->>'status'='SETTLED' then return observed;end if;
 if r.lease_expires_at<=clock_timestamp() or row(r.lease_token,r.lease_epoch) is distinct from row(p_reconcile_lease_token,p_reconcile_lease_epoch) then return observed;end if;
 settlement:=access_event_resend.project_receipt(r,p_reconcile_lease_token,r.lease_epoch);
 return observed||jsonb_build_object('status','SETTLED','settlement',settlement);
end;$$;

-- Repair one closed-over operation without granting provider authority. A missing receipt after
-- ADMITTED is intentionally invisible to this sweep: a new request must never race an ambiguous send.
create function access_event_resend.recover_one(p_new_fence uuid,p_seconds integer)
returns boolean language plpgsql security invoker set search_path='' as $$
declare candidate record; r access_event_resend.requests%rowtype; d public.access_email_delivery_attempts%rowtype;
 ad public.access_email_delivery_admissions%rowtype; receipt jsonb;
begin
 select x.request_id,x.order_id into candidate from access_event_resend.requests x
 where x.lease_expires_at<=clock_timestamp() and x.lease_token<>p_new_fence and
  ((x.state='claimed' and x.admission_id is null) or (x.state='admitted' and exists(
    select from public.access_email_delivery_admissions a where a.admission_id=x.admission_id and a.observed_outcome is not null)))
 order by x.lease_expires_at,x.request_id limit 1;
 if not found then return false;end if;
 perform 1 from public.access_orders where id=candidate.order_id for update skip locked;
 if not found then return false;end if;
 select * into strict r from access_event_resend.requests where request_id=candidate.request_id for update;
 if r.lease_expires_at>clock_timestamp() or r.lease_token=p_new_fence then return false;end if;
 select * into strict d from public.access_email_delivery_attempts where id=r.attempt_id and order_id=r.order_id and generation=r.generation for update;
 if r.state='claimed' and r.admission_id is null then
   if exists(select from public.access_email_delivery_admissions where delivery_attempt_id=r.attempt_id) then
      raise exception using errcode='55000',message='Resend admission linkage is inconsistent';end if;
   receipt:=public.admit_access_email_delivery(gen_random_uuid(),r.order_id,d.id,1,r.generation,r.lease_token,r.lease_epoch,
        d.request_payload_hash,d.idempotency_key,r.request_id);
   if receipt->>'status' is distinct from 'DENIED_NO_SEND' or receipt->>'decision_code' is distinct from 'lease_expired'
     then raise exception using errcode='55000',message='Expired resend had no conclusive no-send decision';end if;
   update access_event_resend.requests set lease_token=p_new_fence,lease_epoch=lease_epoch+1,
       lease_expires_at=clock_timestamp()+make_interval(secs=>p_seconds) where request_id=r.request_id;
   return true;
 end if;
 if r.state<>'admitted' then return false;end if;
 select * into ad from public.access_email_delivery_admissions where admission_id=r.admission_id and delivery_attempt_id=d.id for update;
 if not found or ad.decision<>'ADMITTED' or ad.observed_outcome is null then return false;end if;
 -- Read back the original AD with the exact historical tuple; M053 verifies its immutable marked activity.
 receipt:=public.record_access_email_admitted_outcome(ad.admission_id,r.order_id,d.id,ad.reconcile_lease_token,ad.reconcile_lease_epoch,
   ad.observed_outcome,ad.observed_provider_message_id,ad.observed_error_code,ad.observed_retry_after_seconds);
 if receipt->>'status' is distinct from 'RECEIPT_RECORDED_PENDING_RECONCILIATION' or receipt->'idempotent' is distinct from 'true'::jsonb
 then raise exception using errcode='55000',message='Late resend receipt could not be correlated';end if;
 update access_event_resend.requests set lease_token=p_new_fence,lease_epoch=lease_epoch+1,
     lease_expires_at=clock_timestamp()+make_interval(secs=>p_seconds) where request_id=r.request_id returning * into r;
 perform access_event_resend.project_receipt(r,p_new_fence,r.lease_epoch);
 return true;
end;$$;

create function public.release_access_fulfillment_lease(p_order_id uuid,p_reconcile_lease_token uuid,p_reconcile_lease_epoch bigint,
 p_retry_after_seconds integer,p_error_code text,p_resend_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r access_event_resend.requests%rowtype;
begin
 r:=access_event_resend.lock_request(p_order_id,p_resend_request_id);
 if p_reconcile_lease_token is null or p_retry_after_seconds is null or p_retry_after_seconds not between 0 and 604800 or r.state<>'leased'
    or row(r.lease_token,r.lease_epoch) is distinct from row(p_reconcile_lease_token,p_reconcile_lease_epoch) or r.lease_expires_at<=clock_timestamp()
 then return access_event_resend.stale(p_order_id);end if;
 update access_event_resend.requests set lease_token=null,lease_expires_at=null,state='requested',
  next_attempt_at=clock_timestamp()+make_interval(secs=>p_retry_after_seconds) where request_id=r.request_id;
 return jsonb_build_object('ok',true,'status','released','order_id',r.order_id,'epoch',r.lease_epoch,'retryable',true);
end;$$;

create function public.record_access_email_preclaim_terminal_failure(p_order_id uuid,p_reconcile_lease_token uuid,
 p_reconcile_lease_epoch bigint,p_email_generation integer,p_error_code text,p_resend_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r access_event_resend.requests%rowtype; replay boolean; s record;
begin
 r:=access_event_resend.lock_request(p_order_id,p_resend_request_id);
 if p_error_code is null or p_error_code not in('order_invalid','order_items_invalid','entries_not_found','entries_invalid','entry_count_mismatch','entry_not_deliverable','source_invalid','invalid_recipient') then raise exception using errcode='22023',message='Invalid preclaim disposition';end if;
 if p_reconcile_lease_token is null or row(r.lease_token,r.lease_epoch,r.generation) is distinct from row(p_reconcile_lease_token,p_reconcile_lease_epoch,p_email_generation)
    or r.attempt_id is not null then return access_event_resend.stale(p_order_id);end if;
 replay:=r.preclaim_code=p_error_code and r.state in('review','denied');
 if replay is not true then
  if r.state<>'leased' or r.lease_expires_at<=clock_timestamp() then return access_event_resend.stale(p_order_id);end if;
  select * into s from access_event_resend.snapshot(r.order_id);
  update access_event_resend.requests set state=case when p_error_code='entry_not_deliverable'
      and row(s.ids,s.fingerprint) is distinct from row(r.entry_ids,r.snapshot_hash) then 'denied' else 'review' end,
    preclaim_code=p_error_code where request_id=r.request_id returning * into r;
 end if;
 if r.state='denied' then
   return jsonb_build_object('ok',true,'status','resend_denied','request_id',r.request_id,'terminal',true,
     'order_id',r.order_id,'generation',r.generation,'epoch',r.lease_epoch,'error_code',p_error_code,'idempotent',coalesce(replay,false));
 end if;
 return jsonb_build_object('ok',true,'status','manual_review','terminal',true,'order_id',r.order_id,'generation',r.generation,'epoch',r.lease_epoch,'error_code',p_error_code,'idempotent',coalesce(replay,false));
end;$$;

revoke all on all functions in schema access_event_resend from public,anon,authenticated,service_role;
do $acl$
declare fn regprocedure;
begin
 foreach fn in array array[
 'public.request_access_event_email_resend(uuid,uuid,uuid,uuid)'::regprocedure,
 'public.read_access_event_resend_message(uuid,uuid,uuid,bigint)'::regprocedure,
 'public.claim_access_fulfillment_batch(uuid,integer,integer,boolean)'::regprocedure,
 'public.claim_access_email_delivery(uuid,uuid,bigint,uuid[],text,text,text,uuid)'::regprocedure,
 'public.admit_access_email_delivery(uuid,uuid,uuid,integer,integer,uuid,bigint,text,text,uuid)'::regprocedure,
 'public.record_access_email_admitted_outcome(uuid,uuid,uuid,uuid,bigint,text,text,text,integer,uuid)'::regprocedure,
 'public.release_access_fulfillment_lease(uuid,uuid,bigint,integer,text,uuid)'::regprocedure,
 'public.record_access_email_preclaim_terminal_failure(uuid,uuid,bigint,integer,text,uuid)'::regprocedure
 ] loop
   execute format('revoke all privileges on function %s from public,anon,authenticated,service_role',fn);
   execute format('grant execute on function %s to service_role',fn);
 end loop;
end;$acl$;
commit;
