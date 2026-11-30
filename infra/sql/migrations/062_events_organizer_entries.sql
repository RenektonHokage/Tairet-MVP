-- Organizer directory and gate. This reader runs with existing service-role SELECTs.
begin;

create function public.read_events_organizer_entries(
  p_event_id uuid, p_actor_auth_user_id uuid, p_expected_role text,
  p_mode text, p_filters jsonb, p_after_created_at timestamptz default null,
  p_after_id uuid default null, p_limit integer default 25, p_entry_id uuid default null
) returns jsonb
language plpgsql stable security invoker set search_path = '' as $function$
declare
  actor_role text;
  needle text;
  name_key text;
  last_key text;
  phone_key text;
  digits text;
  from_day date;
  to_day date;
  type_id uuid;
  sort_key text := coalesce(p_filters->>'sort','created_at_desc');
  n integer := case when p_mode='export' then 10000 else p_limit end;
  output jsonb;
  order_id_for_detail uuid;
  item_id_for_detail uuid;
  unit_price bigint;
  multiplier integer;
  use_operator text;
  voided_on timestamptz;
  grouping_position bigint;
  grouping_size bigint;
begin
  select m.role into actor_role from public.event_panel_users m
   where m.event_id=p_event_id and m.auth_user_id=p_actor_auth_user_id and m.role in ('owner','staff');
  if actor_role is null or actor_role is distinct from p_expected_role or (p_mode='export' and actor_role<>'owner') then
    raise exception using errcode='42501',message='Event panel read forbidden';
  end if;
  if p_mode is null or p_mode not in ('page','export','count','detail','code') or jsonb_typeof(p_filters) is distinct from 'object'
    or p_limit is null or p_limit not between 1 and 100 or (p_after_created_at is null)<>(p_after_id is null)
    or (p_mode<>'page' and p_after_id is not null)
    or (p_mode in ('detail','code'))<>(p_entry_id is not null)
    or (p_mode in ('count','detail','code') and p_filters<>'{}'::jsonb) then
    raise exception using errcode='22023',message='Invalid operational read';
  end if;
  if p_mode='code' then
    select jsonb_build_object('code',e.checkin_token) into output from public.access_entries e
     where e.id=p_entry_id and e.event_id=p_event_id and e.source_type='event' and e.local_id is null and e.status='issued';
    return output;
  end if;
  if p_mode='count' then
    select jsonb_build_object('usedCount',count(*) filter(where e.status='issued' and e.checkin_status='used' and e.used_at is not null)::text,
      'pendingCount',count(*) filter(where e.status='issued' and e.checkin_status='unused')::text,
      'liveCount',count(*) filter(where e.status='issued')::text) into output
      from public.access_entries e where e.event_id=p_event_id and e.source_type='event' and e.local_id is null;
    return output;
  end if;

  if exists(select from jsonb_each(p_filters) f where f.key not in ('q','name','last_name','email','phone','document','public_ref',
    'status','checkin_status','ticket_type_id','product_code','batch_code','access_date_from','access_date_to','sort')
    or jsonb_typeof(f.value)<>'string' or length(btrim(f.value#>>'{}')) not between 1 and 254 or f.value#>>'{}' ~ '[[:cntrl:]]')
    or (p_filters?'q' and length(btrim(p_filters->>'q'))>254)
    or (p_filters?'name' and length(btrim(p_filters->>'name')) not between 2 and 120)
    or (p_filters?'last_name' and length(btrim(p_filters->>'last_name')) not between 2 and 120)
    or length(p_filters->>'document')>80
    or p_filters->>'public_ref' !~ '^acc_[0-9a-f]{32}$'
    or p_filters->>'status' not in ('issued','voided') or p_filters->>'checkin_status' not in ('used','unused')
    or sort_key not in ('created_at_asc','created_at_desc')
    or p_filters->>'access_date_from' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or p_filters->>'access_date_to' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or p_filters->>'phone' !~ '^[[:space:]+()0-9.-]+$' then
    raise exception using errcode='22023',message='Invalid operational filters';
  end if;
  begin
    from_day := (p_filters->>'access_date_from')::date;
    to_day := (p_filters->>'access_date_to')::date;
    type_id := (p_filters->>'ticket_type_id')::uuid;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception using errcode='22023',message='Invalid operational filters';
  end;
  if from_day>to_day then raise exception using errcode='22023',message='Invalid access date interval'; end if;
  needle:=lower(normalize(btrim(p_filters->>'q')) collate pg_catalog.pg_c_utf8);
  name_key:=lower(normalize(btrim(p_filters->>'name')) collate pg_catalog.pg_c_utf8);
  last_key:=lower(normalize(btrim(p_filters->>'last_name')) collate pg_catalog.pg_c_utf8);
  if needle ~ '^[[:space:]+()0-9.-]+$' then digits:=nullif(regexp_replace(needle,'[^0-9]','','g'),''); end if;
  phone_key:=regexp_replace(p_filters->>'phone','[^0-9]','','g');
  if phone_key is not null and length(phone_key) not between 1 and 22 then
    raise exception using errcode='22023',message='Invalid phone filter';end if;

  -- The directory's cards describe the edition. Chips narrow by search/product/date
  -- before selecting a particular use state. The result count includes every filter.
  with edition as materialized (
    select e.id,e.order_id,e.unit_index,e.access_ticket_type_id,e.created_at,e.access_date,e.status,e.checkin_status,
      e.used_at,e.event_checkin_method,e.attendee_name,e.attendee_last_name,e.attendee_document,e.attendee_email,e.attendee_phone,
      o.public_ref,o.buyer_name,o.buyer_last_name,o.buyer_document,o.buyer_email,o.buyer_phone,
      i.name_snapshot,i.event_product_code_snapshot as product,i.commercial_batch_code_snapshot as batch
    from public.access_entries e join public.access_orders o on (o.id,o.event_id)=(e.order_id,e.event_id)
      and o.source_type='event' and o.local_id is null
    join public.access_order_items i on (i.id,i.order_id,i.event_id,i.access_ticket_type_id)=(e.order_item_id,e.order_id,e.event_id,e.access_ticket_type_id)
      and i.source_type='event' and i.local_id is null
    where e.event_id=p_event_id and e.source_type='event' and e.local_id is null
      and (p_entry_id is null or e.id=p_entry_id)
  ), matched as materialized (
    select e.* from edition e
    where (not p_filters?'public_ref' or e.public_ref=p_filters->>'public_ref')
      and (type_id is null or e.access_ticket_type_id=type_id)
      and (not p_filters?'product_code' or e.product=p_filters->>'product_code')
      and (not p_filters?'batch_code' or e.batch=p_filters->>'batch_code')
      and (from_day is null or e.access_date>=from_day) and (to_day is null or e.access_date<=to_day)
      and (
        (needle is null and name_key is null and last_key is null and not p_filters ?| array['email','document','phone'])
        or (needle is not null and e.public_ref=btrim(p_filters->>'q') and name_key is null and last_key is null and not p_filters ?| array['email','document','phone'])
        or exists(
          select from (values (e.buyer_name,e.buyer_last_name,e.buyer_document,e.buyer_email,e.buyer_phone),
                         (e.attendee_name,e.attendee_last_name,e.attendee_document,e.attendee_email,e.attendee_phone)) as p(first_name,last_name,document,email,phone)
          cross join lateral (select lower(normalize(p.first_name||' '||p.last_name) collate pg_catalog.pg_c_utf8) as full_name,
                              lower(normalize(btrim(p.email)) collate pg_catalog.pg_c_utf8) as email_key,
                              regexp_replace(p.phone,'[^0-9]','','g') as tel) k
          where (name_key is null or strpos(k.full_name,name_key)>0)
            and (last_key is null or strpos(k.full_name,last_key)>0)
            and (not p_filters?'document' or p.document=btrim(p_filters->>'document'))
            and (not p_filters?'email' or k.email_key=lower(normalize(btrim(p_filters->>'email')) collate pg_catalog.pg_c_utf8))
            and (phone_key is null or k.tel=phone_key)
            and (needle is null or (length(needle)>=2 and strpos(k.full_name,needle)>0) or p.document=btrim(p_filters->>'q')
                 or k.email_key=needle or (length(digits) between 1 and 22 and k.tel=digits))
        )
      )
  ), selected as materialized (
    select * from matched where (not p_filters?'status' or status=p_filters->>'status')
      and (not p_filters?'checkin_status' or checkin_status=p_filters->>'checkin_status')
  ), limited as (
    select * from selected where p_after_id is null
       or (sort_key='created_at_desc' and (created_at,id)<(p_after_created_at,p_after_id))
       or (sort_key='created_at_asc' and (created_at,id)>(p_after_created_at,p_after_id))
    order by case when sort_key='created_at_desc' then created_at end desc,case when sort_key='created_at_desc' then id end desc,
             case when sort_key='created_at_asc' then created_at end,case when sort_key='created_at_asc' then id end
    limit n+1
  ), page as (
    select l.*,row_number() over(order by case when sort_key='created_at_desc' then created_at end desc,
      case when sort_key='created_at_desc' then id end desc,case when sort_key='created_at_asc' then created_at end,
      case when sort_key='created_at_asc' then id end) as rn from limited l
  ), rows as (
    select rn,jsonb_build_object('eventId',p_event_id,'entryId',id,'orderPublicRef',public_ref,'unitIndex',unit_index,
      'ticketTypeId',access_ticket_type_id,'issuedAt',created_at,'ticketLabel',name_snapshot,'holderDisplayName',btrim(attendee_name||' '||attendee_last_name),
      'issueStatus',status,'checkInStatus',checkin_status,'checkedInAt',used_at,'firstUseMethod',event_checkin_method,
      'accessDate',access_date,'productCode',product,'batchCode',batch,
      'registered',jsonb_build_object('name',attendee_name,'lastName',attendee_last_name) ||
        case when actor_role='owner' then jsonb_build_object('document',attendee_document,'email',attendee_email,'phone',attendee_phone)
             else jsonb_build_object('documentSuffix',case when length(attendee_document)>4 then right(attendee_document,4) end) end,
      'buyer',case when actor_role='owner' then jsonb_build_object('name',buyer_name,'lastName',buyer_last_name,
        'document',buyer_document,'email',buyer_email,'phone',buyer_phone) end) as row_data
      from page where rn<=n
  )
  select jsonb_build_object('items',coalesce((select jsonb_agg(row_data order by rn) from rows),'[]'::jsonb),
    'nextPosition',case when exists(select from page where rn>n)
      then (select jsonb_build_object('createdAt',created_at,'id',id) from page where rn=n) end,
    'editionCounts',(select jsonb_build_object('issued',count(*)::text,'live',count(*) filter(where status='issued')::text,
      'pending',count(*) filter(where status='issued' and checkin_status='unused')::text,
      'used',count(*) filter(where status='issued' and checkin_status='used')::text,'voided',count(*) filter(where status='voided')::text) from edition),
    'filterCounts',(select jsonb_build_object('live',count(*) filter(where status='issued')::text,
      'pending',count(*) filter(where status='issued' and checkin_status='unused')::text,
      'used',count(*) filter(where status='issued' and checkin_status='used')::text,'voided',count(*) filter(where status='voided')::text) from matched),
    'total',(select count(*)::text from selected),
    'options',case when p_mode='page' then coalesce((select jsonb_agg(to_jsonb(x) order by x.label,x."ticketTypeId") from (
      select distinct access_ticket_type_id as "ticketTypeId", name_snapshot as label, product as "productCode", batch as "batchCode" from edition
    ) x),'[]'::jsonb) else '[]'::jsonb end) into output;

  if p_mode='export' and (output->>'total')::bigint>10000 then
    raise exception using errcode='54000',message='Entry export exceeds 10000 rows; narrow the filters';
  end if;
  if p_mode<>'detail' then return output; end if;
  if jsonb_array_length(output->'items')<>1 then return null;end if;

  select e.order_id,e.order_item_id,i.unit_price_gs,i.entries_per_unit,m.display_name,e.voided_at
    into strict order_id_for_detail,item_id_for_detail,unit_price,multiplier,use_operator,voided_on
    from public.access_entries e join public.access_order_items i on i.id=e.order_item_id and i.order_id=e.order_id
    left join public.event_panel_users m on m.event_id=e.event_id and m.auth_user_id=e.used_by
    where e.id=p_entry_id and e.event_id=p_event_id;
  select pos,size into strict grouping_position,grouping_size from (
    select e.id,row_number() over(order by i.created_at,i.id,e.unit_index,e.id) as pos,count(*) over() as size
    from public.access_entries e join public.access_order_items i on i.id=e.order_item_id and i.order_id=e.order_id
    where e.order_id=order_id_for_detail and e.event_id=p_event_id and e.source_type='event' and e.local_id is null
  ) ranked where id=p_entry_id;
  return jsonb_build_object('entry',output->'items'->0,'position',grouping_position::text,'issuedInOrder',grouping_size::text,
    'operatorName',use_operator,'voidedAt',voided_on,'sale',case when actor_role='owner' then
      case when (public.read_events_panel_commercial(p_event_id,p_actor_auth_user_id,'detail',
        '{"paymentClass":"recognized"}',1,null,order_id_for_detail)->'order'->>'orderId')=order_id_for_detail::text
      then jsonb_build_object('orderId',order_id_for_detail,'orderItemId',item_id_for_detail,
        'unitPriceGs',unit_price::text,'entriesPerUnit',multiplier::text) end end);
end;
$function$;

revoke all on function public.read_events_organizer_entries(uuid,uuid,text,text,jsonb,timestamptz,uuid,integer,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.read_events_organizer_entries(uuid,uuid,text,text,jsonb,timestamptz,uuid,integer,uuid) to service_role;
commit;
