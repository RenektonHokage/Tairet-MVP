begin;

-- Restricted read model of the organizer. Service clients have no privileges on either private schema.
create schema events_organizer authorization postgres;
revoke all on schema events_organizer from public, anon, authenticated, service_role;

-- The positive conjunction and the correlated subjects are those of 057's "recognized".
-- Sharing the relation also keeps activity and direct order lookup on the same cohort.
create view events_organizer.recognized_orders as
select o.id, o.event_id, o.paid_at, o.amount_gs
from public.access_orders o
join public.access_order_fulfillment_authorizations a on a.order_id=o.id and a.authorization_id=o.fulfillment_authorization_id
  and a.authorized_item_set_revision=o.authorized_item_set_revision and a.event_id=o.event_id and a.local_id is null and a.source_type='event'
join public.payment_attempts pay on pay.order_id=o.id and pay.id=a.payment_attempt_id and pay.event_id=o.event_id
  and pay.source_type='event' and pay.local_id is null
cross join lateral (select count(*) filter (where p.status='approved' or (p.provider_status='S' and p.provider_response_code='00')) as approving
  from public.payment_attempts p where p.order_id=o.id and p.event_id=o.event_id and p.local_id is null and p.source_type='event'
  and p.provider='bancard' and p.provider_operation='single_buy') evidence
where o.source_type='event' and o.local_id is null and o.event_id is not null
  and o.order_source='electronic_checkout' and o.status='paid' and o.payment_required and o.paid_at is not null
  and a.fulfillment_authorization_kind='APPROVED_PAYMENT' and a.authorized_item_set_revision=o.item_set_revision
  and a.authorized_total_amount_minor=o.amount_gs and a.authorized_currency=o.currency
  and evidence.approving=1 and pay.status='approved' and pay.confirmed_at=a.approved_payment_confirmed_at
  and pay.provider=a.approved_payment_provider and pay.provider_operation=a.approved_payment_provider_operation
  and pay.provider_status='S' and pay.provider_response_code=a.approved_payment_response_code
  and pay.provider_response_code='00' and pay.amount_gs=a.authorized_total_amount_minor and pay.currency=a.authorized_currency
  and pay.provider_attempt_ref=a.approved_payment_provider_attempt_ref
  and pay.provider_transaction_id is not distinct from a.approved_payment_provider_transaction_id
  and pay.provider_amount_text=a.approved_payment_provider_amount_text
  and pay.manual_review_reason is null and pay.last_error is null and o.manual_review_reason is null;
revoke all on events_organizer.recognized_orders from public,anon,authenticated,service_role;

-- A durable refusal in decisions is not an obligation. The generation orders actual requests.
create view events_organizer.resend_delivery as
select r.request_id,r.order_id,r.event_id,r.state,r.created_at,r.generation,
       a.observed_outcome,a.outcome_observed_at,
       coalesce(a.observed_outcome,case r.state when 'requested' then 'pending'
         when 'leased' then 'processing' when 'claimed' then 'processing' when 'admitted' then 'processing' else r.state end) as delivery
from access_event_resend.requests r left join public.access_email_delivery_admissions a
  on a.admission_id=r.admission_id and a.delivery_attempt_id=r.attempt_id and a.order_id=r.order_id
  and a.authorization_id=r.authorization_id and a.generation=r.generation and a.decision='ADMITTED';
revoke all on events_organizer.resend_delivery from public,anon,authenticated,service_role;

create function public.read_events_organizer_commercial(
 p_event_id uuid, p_actor_id uuid, p_view text, p_filters jsonb default '{}',
 p_limit integer default 25, p_cursor jsonb default null, p_order_id uuid default null
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $read$
declare
 zone_name text; lower_bound timestamptz; upper_bound timestamptz; before_ts timestamptz; before_id uuid;
 fingerprint text; ticket uuid; product text:=p_filters->>'productCode'; batch text:=p_filters->>'batchCode';
 needle text:=btrim(p_filters->>'search'); name_needle text:=lower(normalize(needle) collate pg_catalog.pg_c_utf8);
 by_item boolean; edition jsonb; stock jsonb; result jsonb;
begin
 if not exists(select 1 from public.event_panel_users m where m.event_id=p_event_id and m.auth_user_id=p_actor_id and m.role='owner') then
   raise exception using errcode='42501',message='Event owner required'; end if;
 if p_view is null or p_view not in ('summary','sales','detail','export') or (p_view='detail')<>(p_order_id is not null)
    or p_limit is null or p_limit not between 1 and 100 or (p_view<>'sales' and p_cursor is not null)
    or jsonb_typeof(p_filters) is distinct from 'object' then
   raise exception using errcode='22023',message='Invalid organizer request'; end if;
 if exists(select from jsonb_each(p_filters) x(k,v) where k not in
      ('dateFrom','dateTo','dateField','productCode','batchCode','ticketTypeId','search','issuanceStatus','deliveryStatus','paymentClass')
      or jsonb_typeof(v)<>'string' or length(btrim(v#>>'{}')) not between 1 and 200)
    or p_filters->>'dateField' not in ('paidAt') or p_filters->>'paymentClass' not in ('recognized')
    or p_filters->>'issuanceStatus' not in ('not_started','pending','partial','complete','manual_review')
    or p_filters->>'deliveryStatus' not in ('not_started','pending','processing','accepted','denied','failed','ambiguous','review')
 then raise exception using errcode='22023',message='Invalid organizer filters'; end if;
 select timezone into strict zone_name from public.events where id=p_event_id;
 fingerprint:=encode(sha256(convert_to(jsonb_build_array('organizer-paid-v1',p_actor_id,p_event_id,p_filters)::text,'UTF8')),'hex');
 begin
   if p_filters->>'dateFrom' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or p_filters->>'dateTo' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
   then raise exception using errcode='22023',message='Invalid day'; end if;
   lower_bound:=(p_filters->>'dateFrom')::date::timestamp at time zone zone_name;
   upper_bound:=((p_filters->>'dateTo')::date+1)::timestamp at time zone zone_name;
   ticket:=(p_filters->>'ticketTypeId')::uuid;
   if lower_bound>=upper_bound then raise exception using errcode='22023',message='Invalid interval'; end if;
   if p_cursor is not null then
     if jsonb_typeof(p_cursor)<>'object' or p_cursor->>'scope' is distinct from fingerprint
       or not (p_cursor ?& array['orderId','paidAt']) or (p_cursor - array['scope','orderId','paidAt']) <> '{}'::jsonb
     then raise exception using errcode='22023',message='Invalid cursor scope';end if;
     before_ts:=(p_cursor->>'paidAt')::timestamptz; before_id:=(p_cursor->>'orderId')::uuid;
     if not coalesce(isfinite(before_ts),false) or before_id is null then raise exception using errcode='22023',message='Invalid cursor';end if;
   end if;
 exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format then
   raise exception using errcode='22023',message='Invalid filter or cursor';
 end;
 by_item:=ticket is not null or product is not null or batch is not null;
 if p_view='summary' then
   -- V2 over the entire edition, outside the payment interval, including legitimate non-sale access.
   edition:=public.read_events_panel_commercial(p_event_id,p_actor_id,'summary',jsonb_strip_nulls(jsonb_build_object(
      'ticketTypeId',ticket,'productCode',product,'batchCode',batch)));
   select coalesce(jsonb_agg(s.row || jsonb_build_object('currentPriceGs',t.price_gs::text,'entriesPerUnit',t.entries_per_unit::text,
        'consumedUnits',occupancy.consumed::text,'committedUnits',occupancy.committed::text,
        'editionUnits',sold.units::text,'editionAccesses',sold.rights::text,'editionGrossGs',sold.gross::text) order by s.n),'[]'::jsonb) into stock
   from jsonb_array_elements(edition->'availability') with ordinality s(row,n)
   join public.access_ticket_types t on t.id=(s.row->>'ticketTypeId')::uuid and t.event_id=p_event_id and t.source_type='event'
   cross join lateral (select coalesce(sum(r.quantity) filter(where r.status='consumed'),0) consumed,
        coalesce(sum(r.quantity) filter(where r.status='manual_hold' or (r.status='reserved' and r.expires_at>statement_timestamp())),0) committed
        from public.access_stock_reservations r where r.event_id=p_event_id and r.local_id is null and r.source_type='event'
          and r.access_ticket_type_id=t.id and r.access_date=(s.row->>'accessDate')::date) occupancy
   cross join lateral(select coalesce(sum((h->>'units')::numeric),0) units,coalesce(sum((h->>'accesses')::numeric),0) rights,
        coalesce(sum((h->>'subtotalGs')::numeric),0) gross from jsonb_array_elements(edition->'batches') h
        where (h->>'ticketTypeId')::uuid=t.id and h->>'productCode' is not distinct from t.event_product_code
          and h->>'batchCode' is not distinct from t.commercial_batch_code) sold;
 end if;
 with sales as (
   select o.id,o.public_ref,o.created_at,r.paid_at,r.amount_gs,o.currency,o.buyer_name,o.buyer_last_name,o.buyer_document,o.buyer_email,o.buyer_phone,
      coalesce(f.issuance_status,'not_started') issuance_status,f.email_status first_email,
      case when latest.request_id is not null then 'resend' else 'first' end mail_origin,
      coalesce(latest.delivery,case f.email_status when 'sent' then 'accepted' when 'manual_review' then 'review' else coalesce(f.email_status,'not_started') end) delivery
   from events_organizer.recognized_orders r join public.access_orders o on o.id=r.id
   left join public.access_order_fulfillments f on f.order_id=o.id
   left join lateral(select rr.request_id,rr.delivery from events_organizer.resend_delivery rr where rr.order_id=o.id and rr.event_id=p_event_id
      order by rr.generation desc limit 1) latest on true
   where r.event_id=p_event_id and (p_order_id is null or r.id=p_order_id)
     and (lower_bound is null or r.paid_at>=lower_bound) and (upper_bound is null or r.paid_at<upper_bound)
     and (needle is null or o.public_ref=needle or o.buyer_document=needle or
          strpos(lower(normalize(o.buyer_name||' '||o.buyer_last_name) collate pg_catalog.pg_c_utf8),name_needle)>0 or
          strpos(lower(normalize(o.buyer_last_name||' '||o.buyer_name) collate pg_catalog.pg_c_utf8),name_needle)>0)
 ), all_items as (
   select i.*,i.quantity::bigint*i.entries_per_unit rights,
      ((ticket is null or i.access_ticket_type_id=ticket) and (product is null or i.event_product_code_snapshot=product)
       and (batch is null or i.commercial_batch_code_snapshot=batch)) matched
   from sales s join public.access_order_items i on i.order_id=s.id and i.event_id=p_event_id and i.local_id is null and i.source_type='event'
 ), item_amounts as (
   select order_id,sum(quantity) units,sum(rights) rights,sum(subtotal_gs) subtotal from all_items where matched group by order_id
 ), cohort as (
   select s.*,a.units,a.rights,a.subtotal,case when by_item then a.subtotal else s.amount_gs end attributed
   from sales s join item_amounts a on a.order_id=s.id
   where (p_filters->>'issuanceStatus' is null or s.issuance_status=p_filters->>'issuanceStatus')
     and (p_filters->>'deliveryStatus' is null or s.delivery=p_filters->>'deliveryStatus')
 ), totals as (
   select jsonb_build_object('paidOrders',count(*)::text,'grossGs',coalesce(sum(attributed),0)::text,
         'filteredItemSubtotalGs',coalesce(sum(subtotal),0)::text,'soldUnits',coalesce(sum(units),0)::text,
         'soldAccesses',coalesce(sum(rights),0)::text) v from cohort
 ), filtered_items as (
   select i.*,c.paid_at from all_items i join cohort c on c.id=i.order_id where i.matched
 ), day_stats as (
   select (paid_at at time zone zone_name)::date as day,count(*) orders,sum(units) units,sum(rights) rights,sum(attributed) gross from cohort group by 1
 ), by_product_day as (
   select (paid_at at time zone zone_name)::date as day,event_product_code_snapshot product_id,min(name_snapshot) label,
          sum(quantity) units,sum(rights) rights,sum(subtotal_gs) gross from filtered_items group by 1,2
 ), distribution as (
   select event_product_code_snapshot product_id,commercial_batch_code_snapshot batch_id,access_ticket_type_id type_id,
       min(name_snapshot) label,sum(quantity) units,sum(rights) rights,sum(subtotal_gs) gross from filtered_items group by 1,2,3
 ), selected as (
   select * from cohort where before_ts is null or (paid_at,id)<(before_ts,before_id) order by paid_at desc,id desc
     limit case p_view when 'sales' then p_limit+1 when 'detail' then 1 else 5001 end
 ), page as (
   select * from selected order by paid_at desc,id desc limit case p_view when 'sales' then p_limit when 'detail' then 1 else 5000 end
 ), formatted as (
   select o.id,o.paid_at,jsonb_build_object('orderId',o.id,'publicRef',o.public_ref,'orderSource','electronic_checkout','createdAt',o.created_at,'paidAt',o.paid_at,
      'buyer',jsonb_build_object('firstName',o.buyer_name,'lastName',o.buyer_last_name,'document',o.buyer_document,'email',o.buyer_email,'phone',o.buyer_phone),
      'orderStatus','paid','paymentClass','recognized','issuanceStatus',o.issuance_status,'emailStatus',o.first_email,
      'latestDeliveryStatus',o.delivery,'latestDeliveryOrigin',o.mail_origin,'currency',o.currency,'orderTotalGs',o.amount_gs::text,
      'filteredSubtotalGs',o.subtotal::text,'recognizedGrossGs',o.attributed::text,'units',o.units::text,'expectedEntries',o.rights::text,
      'issuedEntries',ef.issued::text,'usedEntries',ef.used::text,'voidedEntries',ef.voided::text,'items',ii.items) v
   from page o cross join lateral(select count(*) issued,count(*) filter(where x.checkin_status='used' and x.used_at is not null) used,
      count(*) filter(where x.status='voided') voided from public.access_entries x join all_items i on i.id=x.order_item_id and i.order_id=x.order_id
      where x.order_id=o.id and x.event_id=p_event_id and x.source_type='event' and x.local_id is null and i.matched) ef
   cross join lateral(select jsonb_agg(jsonb_build_object('orderItemId',i.id,'ticketTypeId',i.access_ticket_type_id,'productCode',i.event_product_code_snapshot,
      'batchCode',i.commercial_batch_code_snapshot,'name',i.name_snapshot,'quantity',i.quantity::text,'unitPriceGs',i.unit_price_gs::text,
      'entriesPerUnit',i.entries_per_unit::text,'subtotalGs',i.subtotal_gs::text,'expectedEntries',i.rights::text,'matchesFilter',i.matched)
      order by i.id) items from all_items i where i.order_id=o.id and (p_view='detail' or i.matched)) ii
 )
 select case p_view when 'summary' then jsonb_build_object('dateField','paidAt','asOf',statement_timestamp(),'event',edition->'event','metrics',(select v from totals),
    'scope',jsonb_build_object('commercial','payment_period','availability','edition','attendance','edition'),
    'availability',stock,'attendance',jsonb_build_object('issued',edition#>>'{metrics,issuedAccesses}','used',edition#>>'{metrics,usedAccesses}',
       'voided',edition#>>'{metrics,voidedAccesses}','live',edition#>>'{metrics,liveIssuedAccesses}','percent',edition#>>'{metrics,attendancePercent}'),
    'distribution',coalesce((select jsonb_agg(jsonb_build_object('productCode',product_id,'batchCode',batch_id,'ticketTypeId',type_id,
       'name',label,'units',units::text,'accesses',rights::text,'grossGs',gross::text) order by product_id,batch_id,type_id) from distribution),'[]'::jsonb),
    'daily',coalesce((select jsonb_agg(jsonb_build_object('date',day,'orders',orders::text,'units',units::text,'accesses',rights::text,'grossGs',gross::text) order by day)
       from day_stats),'[]'::jsonb),
    'productDaily',coalesce((select jsonb_agg(jsonb_build_object('date',day,'productCode',product_id,'name',label,'units',units::text,
       'accesses',rights::text,'grossGs',gross::text) order by day,product_id) from by_product_day),'[]'::jsonb))
 when 'detail' then jsonb_build_object('order',(select v from formatted))
 when 'export' then case when (select count(*) from selected)>5000 or
      (select count(*) from (select 1 from filtered_items limit 20001) overflow_items)>20000 then jsonb_build_object('oversize',true)
      else jsonb_build_object('totals',(select v from totals),'orders',coalesce((select jsonb_agg(v order by paid_at desc,id desc) from formatted),'[]'::jsonb)) end
 else jsonb_build_object('totals',(select v from totals),'orders',coalesce((select jsonb_agg(v order by paid_at desc,id desc) from formatted),'[]'::jsonb),
      'nextCursor',case when (select count(*) from selected)>p_limit then (select jsonb_build_object('scope',fingerprint,'paidAt',paid_at,'orderId',id)
       from page order by paid_at,id limit 1) end) end into result;
 if result?'oversize' then raise exception using errcode='54000',message='Organizer workbook limit exceeded'; end if;
 return result;
end;$read$;
revoke all on function public.read_events_organizer_commercial(uuid,uuid,text,jsonb,integer,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_events_organizer_commercial(uuid,uuid,text,jsonb,integer,jsonb,uuid) to service_role;

-- Preview is a read-only observation. The 059 command rechecks these facts under its locks.
create function public.read_event_organizer_resend(p_event_id uuid,p_actor_id uuid,p_order_id uuid,p_request_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $read$
declare o public.access_orders%rowtype; f public.access_order_fulfillments%rowtype; latest access_event_resend.requests%rowtype;
 previous access_event_resend.decisions%rowtype; used_quota integer; all_entries jsonb; entry_count integer; eligible_count integer;
 observed text; observed_at timestamptz; reason text; held boolean:=false;
begin
 if not exists(select from public.event_panel_users where event_id=p_event_id and auth_user_id=p_actor_id and role='owner') then
   raise exception using errcode='42501',message='Event owner required';end if;
 select item.* into o from public.access_orders item join events_organizer.recognized_orders sale on sale.id=item.id and sale.event_id=p_event_id
   where item.id=p_order_id;
 if not found then return null;end if;
 select * into f from public.access_order_fulfillments where order_id=o.id;
 select * into latest from access_event_resend.requests where order_id=o.id and event_id=p_event_id order by generation desc limit 1;
 select d.observed_outcome,d.outcome_observed_at into observed,observed_at from events_organizer.resend_delivery d where d.request_id=latest.request_id;
 if p_request_id is not null then
   select * into previous from access_event_resend.decisions where request_id=p_request_id and order_id=o.id and event_id=p_event_id and actor_id=p_actor_id;
 end if;
 select count(*) into used_quota from access_event_resend.requests where order_id=o.id and actor_id=p_actor_id and created_at>statement_timestamp()-interval '24 hours';
 with scoped as (
   select x.id,x.order_item_id,x.unit_index,x.status,x.checkin_status,i.name_snapshot from public.access_entries x
   join public.access_order_items i on i.order_id=x.order_id and i.id=x.order_item_id
   where x.order_id=o.id and x.event_id=p_event_id and x.local_id is null and x.source_type='event'
 ), preview as (select * from scoped order by order_item_id,unit_index,id limit 100)
 select coalesce((select jsonb_agg(jsonb_build_object('entryId',x.id,'ticketName',x.name_snapshot,'position',x.unit_index,
       'status',x.status,'checkInStatus',x.checkin_status) order by x.order_item_id,x.unit_index,x.id) from preview x),'[]'::jsonb),
       count(*),count(*) filter(where status='issued' and checkin_status='unused')
 into all_entries,entry_count,eligible_count from scoped;
 if to_regprocedure('access_transition_history.delivery_closed(uuid)') is not null then
   execute 'select access_transition_history.delivery_closed($1)' into held using o.id;
 end if;
 if latest.state is not null and latest.state not in ('accepted','denied') then reason:='previous_resend_unresolved';
 elsif held then reason:='held';
 elsif f.email_status is distinct from 'sent' or f.email_sent_at is null or f.issuance_status is distinct from 'complete'
    or f.issuance_review_status is distinct from 'none' or f.authorization_id is distinct from o.fulfillment_authorization_id
    or f.issued_entries<>f.expected_entries or f.issued_entries<1 or (f.reconcile_lease_token is not null and f.reconcile_lease_expires_at>statement_timestamp())
    or not exists(select from public.access_order_fulfillment_authorizations a where a.authorization_id=f.authorization_id and a.order_id=o.id
           and a.payment_attempt_id=f.approved_payment_attempt_id and a.fulfillment_authorization_kind='APPROVED_PAYMENT')
    or exists(select from public.access_reconciliation_cases where order_id=o.id and status<>'resolved')
    or exists(select from public.access_email_delivery_attempts where order_id=o.id and generation=f.email_generation and status in ('processing','ambiguous'))
    or exists(select from public.access_email_delivery_admissions where order_id=o.id and generation=f.email_generation and decision='ADMITTED' and observed_outcome is null)
    or exists(select from public.access_entries where order_id=o.id and (email_status<>'sent' or email_sent_at is null))
    or (public.access_order_current_eligibility(o.id,'ADMIT_EMAIL')->'eligible') is distinct from 'true'::jsonb
 then reason:='first_delivery_unavailable';
 elsif eligible_count=0 then reason:='no_eligible_entries';
 elsif used_quota>=3 then reason:='rate_limited';
 end if;
 return jsonb_build_object('orderId',o.id,'publicRef',o.public_ref,'recipient',o.buyer_email,'firstDeliveryStatus',f.email_status,
   'firstRecordedAt',f.email_sent_at,'entries',all_entries,'entryCount',entry_count,'eligibleCount',eligible_count,'allowed',reason is null,'blockingReason',reason,
   'latest',case when latest.request_id is not null then jsonb_build_object('requestId',latest.request_id,'state',latest.state,'createdAt',latest.created_at,
        'entryIds',latest.entry_ids[1:100],'entryCount',cardinality(latest.entry_ids),'generation',latest.generation,
        'providerOutcome',observed,'observedAt',observed_at) end,
   'decision',case when previous.request_id is not null then jsonb_build_object('requestId',previous.request_id,'status',previous.status,
        'eligibleCount',previous.eligible_count) end,'remainingQuota',greatest(3-used_quota,0));
end;$read$;
revoke all on function public.read_event_organizer_resend(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_event_organizer_resend(uuid,uuid,uuid,uuid) to service_role;
commit;
