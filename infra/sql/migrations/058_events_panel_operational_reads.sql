-- Read-only Events panel search. Financial, issuance and first-use authorities remain on Access.
begin;

create function public.read_events_panel_operational_entries(
  p_event_id uuid, p_actor_auth_user_id uuid, p_expected_role text,
  p_mode text, p_filters jsonb, p_after_created_at timestamptz default null,
  p_after_id uuid default null, p_limit integer default 25
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $function$
declare
  v_role text;
  v_name text := p_filters->>'name';
  v_document text := p_filters->>'document';
  v_public_ref text := p_filters->>'public_ref';
  v_status text := p_filters->>'status';
  v_checkin text := p_filters->>'checkin_status';
  v_product text := p_filters->>'product_code';
  v_batch text := p_filters->>'batch_code';
  v_ticket uuid;
  v_from date;
  v_to date;
  v_sort text := coalesce(p_filters->>'sort', 'created_at_desc');
  v_take integer;
  v_count bigint;
  v_rows jsonb;
  v_position jsonb;
begin
  select m.role into v_role from public.event_panel_users m
   where m.event_id = p_event_id and m.auth_user_id = p_actor_auth_user_id
     and m.role in ('owner', 'staff');
  if v_role is null or v_role is distinct from p_expected_role
     or (p_mode = 'export' and v_role <> 'owner') then
    raise exception using errcode = '42501', message = 'Event panel read forbidden';
  end if;
  if p_mode is null or p_mode not in ('page', 'export', 'count')
     or p_filters is null or jsonb_typeof(p_filters) <> 'object'
     or p_limit is null or p_limit not between 1 and 100
     or (p_after_created_at is null) <> (p_after_id is null)
     or (p_mode <> 'page' and p_after_id is not null) then
    raise exception using errcode = '22023', message = 'Invalid entry query';
  end if;
  if p_mode = 'count' then
    if p_filters <> '{}'::jsonb then
      raise exception using errcode = '22023', message = 'Invalid count filters';
    end if;
    select count(*) into v_count from public.access_entries e
     where e.source_type = 'event' and e.event_id = p_event_id and e.local_id is null
       and e.checkin_status = 'used' and e.used_at is not null;
    return jsonb_build_object('usedCount', v_count::text);
  end if;

  if exists (
    select 1 from jsonb_each(p_filters) f
     where f.key not in ('name', 'document', 'public_ref', 'status', 'checkin_status',
                         'ticket_type_id', 'product_code', 'batch_code', 'access_date_from',
                         'access_date_to', 'sort') or jsonb_typeof(f.value) <> 'string'
  ) or (v_name is not null and (length(btrim(v_name)) not between 2 and 120 or v_name ~ '[[:cntrl:]]'))
    or (v_document is not null and (length(btrim(v_document)) not between 1 and 80 or v_document ~ '[[:cntrl:]]'))
    or (v_public_ref is not null and v_public_ref !~ '^acc_[0-9a-f]{32}$')
    or (v_status is not null and v_status not in ('issued','voided'))
    or (v_checkin is not null and v_checkin not in ('used','unused'))
    or (v_product is not null and (length(v_product) > 64 or v_product !~ '^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$'))
    or (v_batch is not null and (length(v_batch) > 64 or v_batch !~ '^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$'))
    or v_sort not in ('created_at_desc','created_at_asc')
    or ((p_filters ? 'access_date_from') and (p_filters->>'access_date_from') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
    or ((p_filters ? 'access_date_to') and (p_filters->>'access_date_to') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
    raise exception using errcode = '22023', message = 'Invalid entry filters';
  end if;
  begin
    v_ticket := (p_filters->>'ticket_type_id')::uuid;
    v_from := (p_filters->>'access_date_from')::date;
    v_to := (p_filters->>'access_date_to')::date;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception using errcode = '22023', message = 'Invalid entry filters';
  end;
  if v_from > v_to then
    raise exception using errcode = '22023', message = 'Invalid access date range';
  end if;
  -- PG17's built-in Unicode mapping also handles accented names in a C-locale database.
  v_name := lower(normalize(btrim(v_name)) collate pg_catalog.pg_c_utf8);
  v_document := btrim(v_document);
  v_take := case when p_mode = 'export' then 10000 else p_limit end;

  -- The service role already has the required read grants. Both modes use one
  -- MVCC snapshot with the same scoped joins and predicates. Search text is data.
  with matches as materialized (
    select e.id, e.created_at, e.unit_index, e.access_date, e.attendee_name, e.attendee_last_name,
           e.attendee_document, e.status, e.checkin_status, e.used_at, e.event_checkin_method,
           o.public_ref, o.buyer_name, o.buyer_last_name, o.buyer_document,
           i.name_snapshot, i.event_product_code_snapshot, i.commercial_batch_code_snapshot
      from public.access_entries e
      join public.access_orders o on o.id=e.order_id and o.event_id=e.event_id
        and o.source_type='event' and o.local_id is null
      join public.access_order_items i on i.id=e.order_item_id and i.order_id=e.order_id
        and i.access_ticket_type_id=e.access_ticket_type_id and i.event_id=e.event_id
        and i.source_type='event' and i.local_id is null
     where e.source_type='event' and e.event_id=p_event_id and e.local_id is null
       and (
         ((v_document is null or o.buyer_document=v_document) and
          (v_name is null or strpos(lower(normalize(o.buyer_name || ' ' || o.buyer_last_name) collate pg_catalog.pg_c_utf8), v_name)>0))
         or
         ((v_document is null or e.attendee_document=v_document) and
          (v_name is null or strpos(lower(normalize(e.attendee_name || ' ' || e.attendee_last_name) collate pg_catalog.pg_c_utf8), v_name)>0))
       )
       and (v_public_ref is null or o.public_ref=v_public_ref)
       and (v_status is null or e.status=v_status)
       and (v_checkin is null or e.checkin_status=v_checkin)
       and (v_ticket is null or e.access_ticket_type_id=v_ticket)
       and (v_product is null or i.event_product_code_snapshot=v_product)
       and (v_batch is null or i.commercial_batch_code_snapshot=v_batch)
       and (v_from is null or e.access_date>=v_from)
       and (v_to is null or e.access_date<=v_to)
       and (p_after_id is null or
            (v_sort='created_at_desc' and (e.created_at,e.id)<(p_after_created_at,p_after_id)) or
            (v_sort='created_at_asc' and (e.created_at,e.id)>(p_after_created_at,p_after_id)))
     order by case when v_sort='created_at_desc' then e.created_at end desc,
              case when v_sort='created_at_desc' then e.id end desc,
              case when v_sort='created_at_asc' then e.created_at end,
              case when v_sort='created_at_asc' then e.id end
     limit v_take+1
  ), page_rows as (
    select m.*, row_number() over (
      order by case when v_sort='created_at_desc' then m.created_at end desc,
               case when v_sort='created_at_desc' then m.id end desc,
               case when v_sort='created_at_asc' then m.created_at end,
               case when v_sort='created_at_asc' then m.id end
    ) as ordinal from matches m
  )
  select count(*), coalesce(jsonb_agg(jsonb_build_object(
      'eventId',p_event_id, 'entryId',id, 'orderPublicRef',public_ref, 'unitIndex',unit_index,
      'ticketLabel',name_snapshot, 'holderDisplayName',btrim(attendee_name || ' ' || attendee_last_name),
      'issueStatus',status, 'checkInStatus',checkin_status, 'checkedInAt',used_at,
      'firstUseMethod',event_checkin_method, 'accessDate',access_date,
      'productCode',event_product_code_snapshot,'batchCode',commercial_batch_code_snapshot,
      'registered',jsonb_build_object('name',attendee_name,'lastName',attendee_last_name) ||
        case when v_role='owner' then jsonb_build_object('document',attendee_document)
             else jsonb_build_object('documentSuffix',case when length(attendee_document)>4 then right(attendee_document,4) end) end,
      'buyer',case when v_role='owner' then jsonb_build_object('name',buyer_name,'lastName',buyer_last_name,'document',buyer_document) end
    ) order by ordinal) filter (where ordinal<=v_take),'[]'::jsonb),
    (jsonb_agg(jsonb_build_object('createdAt',created_at,'id',id)) filter (where ordinal=v_take))->0
    into v_count,v_rows,v_position from page_rows;
  if p_mode='export' and v_count>v_take then
    raise exception using errcode='54000',message='Entry export exceeds 10000 rows; narrow the filters';
  end if;
  return jsonb_build_object('items',v_rows,'nextPosition',case when v_count>v_take then v_position end);
end
$function$;

revoke all on function public.read_events_panel_operational_entries(uuid,uuid,text,text,jsonb,timestamptz,uuid,integer)
  from public, anon, authenticated;
grant execute on function public.read_events_panel_operational_entries(uuid,uuid,text,text,jsonb,timestamptz,uuid,integer)
  to service_role;

commit;
