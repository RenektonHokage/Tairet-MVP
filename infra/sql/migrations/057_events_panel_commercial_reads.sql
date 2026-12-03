begin;

-- The authenticated API supplies the actor, never the browser. All reads use
-- service_role's existing SELECT privileges; no customer tables or grants change.
create function public.read_events_panel_commercial(
  p_event_id uuid, p_actor_id uuid, p_view text, p_filters jsonb default '{}',
  p_limit integer default 25, p_cursor jsonb default null, p_order_id uuid default null
) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog as $body$
declare
  v_event jsonb;
  v_zone text;
  v_access_date date;
  v_from date;
  v_to date;
  v_start timestamptz;
  v_end timestamptz;
  v_date_field text := coalesce(p_filters->>'dateField','createdAt');
  v_ticket uuid;
  v_product text := p_filters->>'productCode';
  v_batch text := p_filters->>'batchCode';
  v_match_items boolean;
  v_search text := btrim(p_filters->>'search');
  v_name text := lower(normalize(v_search) collate pg_catalog.pg_c_utf8);
  v_scope text;
  v_before timestamptz;
  v_before_id uuid;
  v_result jsonb;
begin
  if not exists (select 1 from public.event_panel_users m
    where m.event_id=p_event_id and m.auth_user_id=p_actor_id and m.role='owner') then
    raise exception using errcode='42501',message='Event Owner required';
  end if;
  if p_view is null or p_view not in ('summary','sales','detail','export')
     or (p_view='detail')<>(p_order_id is not null) or (p_view<>'sales' and p_cursor is not null)
     or p_limit is null or p_limit not between 1 and 100 or jsonb_typeof(p_filters) is distinct from 'object' then
    raise exception using errcode='22023',message='Invalid commercial read';
  end if;
  if exists (select 1 from jsonb_each(p_filters) x(k,v)
    where k not in ('dateFrom','dateTo','dateField','ticketTypeId','productCode','batchCode','status','paymentClass','search')
       or jsonb_typeof(v)<>'string' or length(btrim(v#>>'{}')) not between 1 and 200)
     or v_date_field not in ('createdAt','paidAt')
     or p_filters->>'status' not in ('pending_payment','paid','authorized','cancelled','expired','manual_review')
     or p_filters->>'paymentClass' not in ('recognized','approved_review','other') then
    raise exception using errcode='22023',message='Invalid commercial filters';
  end if;
  select e.timezone,(e.starts_at at time zone e.timezone)::date,
    jsonb_build_object('id',e.id,'slug',e.slug,'title',e.title,'status',e.status,
      'startsAt',e.starts_at,'endsAt',e.ends_at,'timezone',e.timezone,'locationName',e.location_name,
      'address',e.address,'organizerName',e.organizer_name)
    into strict v_zone,v_access_date,v_event from public.events e where e.id=p_event_id;
  v_scope:=encode(sha256(convert_to(jsonb_build_array(1,p_actor_id,p_event_id,p_filters)::text,'UTF8')),'hex');
  begin
    if p_filters->>'dateFrom' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or p_filters->>'dateTo' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception using errcode='22023',message='Invalid date';
    end if;
    v_from:=(p_filters->>'dateFrom')::date;
    v_to:=(p_filters->>'dateTo')::date;
    if v_from>v_to then raise exception using errcode='22023',message='Inverted date range'; end if;
    v_start:=v_from::timestamp at time zone v_zone;
    v_end:=(v_to+1)::timestamp at time zone v_zone;
    v_ticket:=(p_filters->>'ticketTypeId')::uuid;
    if p_cursor is not null then
      if jsonb_typeof(p_cursor)<>'object' or (p_cursor - array['scope','createdAt','orderId'])<>'{}'::jsonb
         or p_cursor->>'scope' is distinct from v_scope or not (p_cursor ?& array['createdAt','orderId']) then
        raise exception using errcode='22023',message='Commercial cursor does not match this scope';
      end if;
      v_before:=(p_cursor->>'createdAt')::timestamptz;
      v_before_id:=(p_cursor->>'orderId')::uuid;
      if v_before is null or not isfinite(v_before) or v_before_id is null then
        raise exception using errcode='22023',message='Invalid commercial cursor';
      end if;
    end if;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception using errcode='22023',message='Invalid commercial filter or cursor';
  end;
  v_match_items:=v_ticket is not null or v_product is not null or v_batch is not null;

  with
  subjects as (
    select o.id,o.public_ref,o.order_source,o.status,o.created_at,o.paid_at,o.access_date,o.amount_gs,
      o.currency,o.buyer_name,o.buyer_last_name,o.buyer_document,o.buyer_email,o.buyer_phone,
      o.manual_review_reason,o.payment_required,o.fulfillment_authorization_id,o.authorized_item_set_revision,o.item_set_revision
    from public.access_orders o
    where o.event_id=p_event_id and o.local_id is null and o.source_type='event'
      and (p_order_id is null or o.id=p_order_id)
      and (p_view='summary' or o.order_source='electronic_checkout')
      and (not (p_filters ? 'status') or o.status=p_filters->>'status')
      and (v_search is null or o.public_ref=v_search or o.buyer_document=v_search
        or strpos(lower(normalize(o.buyer_name||' '||o.buyer_last_name) collate pg_catalog.pg_c_utf8),v_name)>0
        or strpos(lower(normalize(o.buyer_last_name||' '||o.buyer_name) collate pg_catalog.pg_c_utf8),v_name)>0)
  ), items as (
    select i.order_id,i.id,i.access_ticket_type_id,i.name_snapshot,i.event_product_code_snapshot,
      i.commercial_batch_code_snapshot,i.quantity,i.entries_per_unit,i.unit_price_gs,i.subtotal_gs,
      i.quantity::bigint*i.entries_per_unit as accesses
    from subjects o join public.access_order_items i on i.order_id=o.id
    where i.event_id=p_event_id and i.local_id is null and i.source_type='event'
      and (v_ticket is null or i.access_ticket_type_id=v_ticket)
      and (v_product is null or i.event_product_code_snapshot=v_product)
      and (v_batch is null or i.commercial_batch_code_snapshot=v_batch)
  ), item_totals as (
    select i.order_id,sum(i.subtotal_gs) as subtotal,sum(i.quantity) as units,sum(i.accesses) as accesses
    from items i group by i.order_id
  ), attempts as (
    select p.order_id,
      count(*) filter (where p.status='approved' or (p.provider_status='S' and p.provider_response_code='00')) as approving
    from subjects o join public.payment_attempts p on p.order_id=o.id
    where p.event_id=p_event_id and p.local_id is null and p.source_type='event'
      and p.provider='bancard' and p.provider_operation='single_buy'
    group by p.order_id
  ), classified as (
    select o.*,f.issuance_status,f.email_status,
      coalesce(t.subtotal,0) as subtotal,coalesce(t.units,0) as units,coalesce(t.accesses,0) as accesses,
      case when o.order_source='electronic_checkout' and o.status='paid' and o.payment_required and o.paid_at is not null
          and a.fulfillment_authorization_kind='APPROVED_PAYMENT' and a.authorized_item_set_revision=o.item_set_revision
          and a.authorized_total_amount_minor=o.amount_gs and a.authorized_currency=o.currency
          and evidence.approving=1 and pay.status='approved' and pay.confirmed_at=a.approved_payment_confirmed_at
          and pay.provider=a.approved_payment_provider and pay.provider_operation=a.approved_payment_provider_operation
          and pay.provider_status='S' and pay.provider_response_code=a.approved_payment_response_code
          and pay.provider_response_code='00' and pay.amount_gs=a.authorized_total_amount_minor and pay.currency=a.authorized_currency
          and pay.provider_attempt_ref=a.approved_payment_provider_attempt_ref
          and pay.provider_transaction_id is not distinct from a.approved_payment_provider_transaction_id
          and pay.provider_amount_text=a.approved_payment_provider_amount_text
          and pay.manual_review_reason is null and pay.last_error is null and o.manual_review_reason is null
        then 'recognized'
        when o.order_source='electronic_checkout' and (coalesce(evidence.approving,0)>0 or a.fulfillment_authorization_kind='APPROVED_PAYMENT')
        then 'approved_review' else 'other' end as payment_class
    from subjects o
    left join item_totals t on t.order_id=o.id
    left join public.access_order_fulfillment_authorizations a on a.order_id=o.id and a.authorization_id=o.fulfillment_authorization_id
      and a.authorized_item_set_revision=o.authorized_item_set_revision and a.event_id=p_event_id and a.local_id is null and a.source_type='event'
    left join public.payment_attempts pay on pay.order_id=o.id and pay.id=a.payment_attempt_id and pay.event_id=p_event_id
      and pay.source_type='event' and pay.local_id is null
    left join attempts evidence on evidence.order_id=o.id
    left join public.access_order_fulfillments f on f.order_id=o.id
    where not v_match_items or t.order_id is not null
  ), dimensions as (
    select c.* from classified c where not (p_filters ? 'paymentClass') or c.payment_class=p_filters->>'paymentClass'
  ), cohort as (
    select d.* from dimensions d
    where (v_start is null or (case v_date_field when 'createdAt' then d.created_at else d.paid_at end)>=v_start)
      and (v_end is null or (case v_date_field when 'createdAt' then d.created_at else d.paid_at end)<v_end)
  ), sale_items as (
    select i.*,o.access_date from items i join cohort o on o.id=i.order_id where o.payment_class='recognized'
  ), totals as (
    select count(*) filter (where payment_class='recognized') as orders,
      coalesce(sum(case when v_match_items then subtotal else amount_gs end) filter (where payment_class='recognized'),0) as gross,
      coalesce(sum(subtotal) filter (where payment_class='recognized'),0) as subtotal,
      coalesce(sum(units) filter (where payment_class='recognized'),0) as units,
      coalesce(sum(accesses) filter (where payment_class='recognized'),0) as accesses,
      count(*) filter (where payment_class='approved_review') as review
    from cohort
  ), total_fields as (
    select jsonb_build_object('paidOrders',orders::text,'grossGs',gross::text,'filteredItemSubtotalGs',subtotal::text,
      'soldUnits',units::text,'soldAccesses',accesses::text,'approvedReviewOrders',review::text) as value
    from totals
  ), entry_facts as (
    select e.order_id,e.status,e.checkin_status,e.used_at from public.access_entries e
    join items i on i.order_id=e.order_id and i.id=e.order_item_id and i.access_ticket_type_id=e.access_ticket_type_id
    where e.source_type='event' and e.event_id=p_event_id and e.local_id is null
  ), attendance as (
    select count(*) as issued,count(*) filter (where e.status='issued') as live,
      count(*) filter (where e.checkin_status='used' and e.used_at is not null) as used,
      count(*) filter (where e.status='issued' and e.checkin_status='used' and e.used_at is not null) as live_used,
      count(*) filter (where e.status='voided') as voided,
      count(*) filter (where o.order_source in ('courtesy','organizer_allocation','support_replacement')) as non_sale,
      count(*) filter (where o.payment_class<>'recognized'
          and o.order_source not in ('courtesy','organizer_allocation','support_replacement')) as unclassified
    from entry_facts e join cohort o on o.id=e.order_id
  ), catalog as (
    select t.id,t.event_product_code,t.commercial_batch_code,t.display_name,t.entries_per_unit,t.active,
      t.sales_start_at,t.sales_end_at,s.stock_mode,s.capacity
    from public.access_ticket_types t left join public.access_stock_limits s
      on s.access_ticket_type_id=t.id and s.access_date=v_access_date and s.event_id=p_event_id
      and s.source_type='event' and s.local_id is null
    where t.event_id=p_event_id and t.source_type='event' and t.local_id is null and t.payment_kind='paid'
      and (v_ticket is null or t.id=v_ticket) and (v_product is null or t.event_product_code=v_product)
      and (v_batch is null or t.commercial_batch_code=v_batch)
  ), blocked as (
    select r.access_ticket_type_id,sum(r.quantity) as units
    from public.access_stock_reservations r join catalog c on c.id=r.access_ticket_type_id
    where r.event_id=p_event_id and r.local_id is null and r.source_type='event' and r.access_date=v_access_date
      and (r.status in ('consumed','manual_hold') or (r.status='reserved' and r.expires_at>statement_timestamp()))
    group by r.access_ticket_type_id
  ), sales_by_stock as (
    select i.access_ticket_type_id,sum(i.quantity) as units from sale_items i
    join catalog c on c.id=i.access_ticket_type_id and c.event_product_code=i.event_product_code_snapshot
      and c.commercial_batch_code=i.commercial_batch_code_snapshot
    where i.access_date=v_access_date group by i.access_ticket_type_id
  ), stocks as (
    select c.*,coalesce(b.units,0) as blocked,coalesce(sale.units,0) as sold,
      case when c.stock_mode='limited' then greatest(c.capacity-coalesce(b.units,0),0) end as remaining,
      case when v_event->>'status'<>'published' then 'event_closed'
        when not c.active then 'inactive'
        when c.stock_mode is null or c.sales_start_at is null or c.sales_end_at is null or c.sales_start_at>=c.sales_end_at then 'unavailable'
        when statement_timestamp()<c.sales_start_at then 'not_started' when statement_timestamp()>=c.sales_end_at then 'ended'
        when c.stock_mode='limited' and c.capacity<=coalesce(b.units,0) then 'sold_out' else 'available' end as state
    from catalog c left join blocked b on b.access_ticket_type_id=c.id left join sales_by_stock sale on sale.access_ticket_type_id=c.id
  ), stock_totals as (
    select case when count(*)>0 and bool_and(stock_mode is not null and stock_mode='limited')
        and coalesce(sum(sold),0)=(select units from totals) then sum(capacity) end as denominator
    from stocks
  ), product_capacity as (
    select event_product_code as code,sum(sold) as comparable_sold,
      case when bool_and(stock_mode is not null and stock_mode='limited') then sum(capacity) end as capacity
    from stocks group by event_product_code
  ), product_groups as (
    select i.event_product_code_snapshot as code,array_agg(distinct i.name_snapshot order by i.name_snapshot) as names,
      count(distinct i.order_id) as orders,sum(i.quantity) as units,sum(i.accesses) as accesses,sum(i.subtotal_gs) as subtotal
    from sale_items i group by i.event_product_code_snapshot
  ), batch_groups as (
    select i.access_ticket_type_id as id,i.event_product_code_snapshot as product,i.commercial_batch_code_snapshot as batch,
      min(i.name_snapshot) as name,array_agg(distinct i.name_snapshot order by i.name_snapshot) as names,
      count(distinct i.order_id) as orders,sum(i.quantity) as units,sum(i.accesses) as accesses,sum(i.subtotal_gs) as subtotal
    from sale_items i group by 1,2,3
  ), sales_days as (
    select (d.paid_at at time zone v_zone)::date as day,count(*) as orders,sum(d.units) as units,sum(d.accesses) as accesses,
      sum(case when v_match_items then d.subtotal else d.amount_gs end) as gross
    from dimensions d where d.payment_class='recognized'
      and (v_start is null or d.paid_at>=v_start) and (v_end is null or d.paid_at<v_end)
    group by 1
  ), gate_days as (
    select (e.used_at at time zone v_zone)::date as day,count(*) as used
    from entry_facts e join dimensions d on d.id=e.order_id
    where e.checkin_status='used' and e.used_at is not null
      and (v_start is null or e.used_at>=v_start) and (v_end is null or e.used_at<v_end) group by 1
  ), selected as (
    select o.* from cohort o where v_before is null or (o.created_at,o.id)<(v_before,v_before_id)
    order by o.created_at desc,o.id desc limit (case p_view when 'sales' then p_limit+1 when 'detail' then 1 else 5001 end)
  ), page as (
    select * from selected order by created_at desc,id desc limit (case p_view when 'sales' then p_limit when 'detail' then 1 else 5000 end)
  ), page_entries as (
    select e.order_id,count(*) as issued,count(*) filter (where e.status='voided') as voided,
      count(*) filter (where e.checkin_status='used' and e.used_at is not null) as used
    from entry_facts e join page o on o.id=e.order_id group by e.order_id
  ), formatted as (
    select o.id,o.created_at,jsonb_build_object(
      'orderId',o.id,'publicRef',o.public_ref,'orderSource',o.order_source,'createdAt',o.created_at,'paidAt',o.paid_at,
      'buyer',jsonb_build_object('firstName',o.buyer_name,'lastName',o.buyer_last_name,'document',o.buyer_document,
        'email',o.buyer_email,'phone',o.buyer_phone),
      'orderStatus',o.status,'paymentClass',o.payment_class,'issuanceStatus',o.issuance_status,'emailStatus',o.email_status,
      'latestAttemptStatus',(select p.status from public.payment_attempts p
        where p.order_id=o.id and p.event_id=p_event_id and p.source_type='event' and p.local_id is null
        order by p.attempt_number desc,p.id desc limit 1),
      'currency',o.currency,'orderTotalGs',o.amount_gs::text,'filteredSubtotalGs',o.subtotal::text,
      'recognizedGrossGs',(case when o.payment_class<>'recognized' then 0 when v_match_items then o.subtotal else o.amount_gs end)::text,
      'units',o.units::text,'expectedEntries',o.accesses::text,
      'issuedEntries',coalesce(e.issued,0)::text,'usedEntries',coalesce(e.used,0)::text,'voidedEntries',coalesce(e.voided,0)::text,
      'refundStatuses',coalesce((select jsonb_agg(distinct r.status order by r.status)
        from public.access_refund_cases r where r.order_id=o.id and r.event_id=p_event_id),'[]'::jsonb),
      'items',coalesce((select jsonb_agg(jsonb_build_object('orderItemId',i.id,'ticketTypeId',i.access_ticket_type_id,
        'productCode',i.event_product_code_snapshot,'batchCode',i.commercial_batch_code_snapshot,'name',i.name_snapshot,
        'quantity',i.quantity::text,'unitPriceGs',i.unit_price_gs::text,'entriesPerUnit',i.entries_per_unit::text,
        'subtotalGs',i.subtotal_gs::text,'expectedEntries',i.accesses::text) order by i.id)
        from items i where i.order_id=o.id),'[]'::jsonb)
    ) as value from page o left join page_entries e on e.order_id=o.id
  )
  select case p_view when 'summary' then
    (select jsonb_build_object('event',v_event,'dateField',v_date_field,'metrics',tf.value || jsonb_build_object(
      'issuedAccesses',a.issued::text,'usedAccesses',a.used::text,'voidedAccesses',a.voided::text,
      'liveIssuedAccesses',a.live::text,'nonSaleIssuedAccesses',a.non_sale::text,'unclassifiedIssuedAccesses',a.unclassified::text,
      'attendanceNumerator',a.live_used::text,'attendanceDenominator',a.live::text,
      'attendancePercent',round(100.0*a.live_used/nullif(a.live,0),2)::text,'salesNumeratorUnits',t.units::text,
      'salesDenominatorUnits',st.denominator::text,'salesPercent',round(100.0*t.units/nullif(st.denominator,0),2)::text),
      'products',coalesce((select jsonb_agg(jsonb_build_object('productCode',p.code,'names',p.names,
        'orders',p.orders::text,'units',p.units::text,'accesses',p.accesses::text,'subtotalGs',p.subtotal::text,
        'salesDenominatorUnits',pc.capacity::text,'salesPercent',round(100.0*p.units/nullif(pc.capacity,0),2)::text) order by p.code)
        from product_groups p left join product_capacity pc on pc.code=p.code and pc.comparable_sold=p.units),'[]'::jsonb),
      'batches',coalesce((select jsonb_agg(jsonb_build_object('ticketTypeId',b.id,'productCode',b.product,'batchCode',b.batch,'name',b.name,
        'names',b.names,'orders',b.orders::text,'units',b.units::text,'accesses',b.accesses::text,'subtotalGs',b.subtotal::text,
        'salesDenominatorUnits',s.capacity::text,'salesPercent',round(100.0*b.units/nullif(s.capacity,0),2)::text) order by b.product,b.batch,b.id)
        from batch_groups b left join stocks s on s.id=b.id and s.event_product_code=b.product and s.commercial_batch_code=b.batch
          and s.sold=b.units and s.stock_mode='limited'),'[]'::jsonb),
      'availability',coalesce((select jsonb_agg(jsonb_build_object('ticketTypeId',s.id,'productCode',s.event_product_code,
        'batchCode',s.commercial_batch_code,'name',s.display_name,'accessDate',v_access_date,'stockMode',s.stock_mode,
        'capacityUnits',s.capacity::text,'occupiedUnits',s.blocked::text,'remainingUnits',s.remaining::text,
        'availableUnits',(case when s.state='available' then s.remaining when s.state<>'unavailable' then 0 end)::text,
        'availableAccesses',(case when s.state='available' then s.remaining::numeric*s.entries_per_unit when s.state<>'unavailable' then 0 end)::text,
        'state',s.state,'soldUnits',s.sold::text,'salesPercent',round(100.0*s.sold/nullif(s.capacity,0),2)::text) order by s.id)
        from stocks s),'[]'::jsonb),
      'evolution',jsonb_build_object(
        'sales',coalesce((select jsonb_agg(jsonb_build_object('date',day,'orders',orders::text,'units',units::text,
          'accesses',accesses::text,'grossGs',gross::text) order by day) from sales_days),'[]'::jsonb),
        'checkins',coalesce((select jsonb_agg(jsonb_build_object('date',day,'usedAccesses',used::text) order by day)
          from gate_days),'[]'::jsonb)))
      from totals t cross join total_fields tf cross join attendance a cross join stock_totals st)
    when 'detail' then jsonb_build_object('order',(select value from formatted))
    when 'export' then case when (select count(*) from selected)>5000 or
      (select count(*) from (select 1 from items i join selected o on o.id=i.order_id limit 20001) bounded)>20000
      then jsonb_build_object('oversize',true)
      else jsonb_build_object('totals',(select value from total_fields),
        'orders',coalesce((select jsonb_agg(value order by created_at desc,id desc) from formatted),'[]'::jsonb)) end
    else jsonb_build_object('totals',(select value from total_fields),
      'orders',coalesce((select jsonb_agg(value order by created_at desc,id desc) from formatted),'[]'::jsonb),
      'nextCursor',case when (select count(*) from selected)>p_limit then
        (select jsonb_build_object('scope',v_scope,'createdAt',created_at,'orderId',id) from page order by created_at,id limit 1) end)
    end into v_result;
  if v_result ? 'oversize' then
    raise exception using errcode='54000',message='Export exceeds 5000 orders or 20000 matching items; narrow the filters';
  end if;
  return v_result;
end;
$body$;

revoke all on function public.read_events_panel_commercial(uuid,uuid,text,jsonb,integer,jsonb,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.read_events_panel_commercial(uuid,uuid,text,jsonb,integer,jsonb,uuid) to service_role;

commit;
