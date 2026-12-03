begin;

-- Organizer timeline. All facts stay in their existing sources. No trigger or writer is installed.
create function public.read_events_organizer_activity(
  p_event_id uuid, p_actor_id uuid, p_expected_role text, p_filters jsonb, p_page integer, p_page_size integer
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $activity$
declare
  membership text;
  event_zone text;
  permitted text[];
  base_actions text[] := array['SYSTEM_ISSUANCE_COMPLETED','SYSTEM_REPAIR_COMPLETED','FIRST_CHECKIN'];
  delivery_actions text[] := array['EMAIL_RESEND_REQUESTED','SYSTEM_EMAIL_ADMITTED','SYSTEM_EMAIL_DENIED',
    'SYSTEM_EMAIL_RECEIPT_RECORDED','SYSTEM_EMAIL_SETTLED','SYSTEM_EMAIL_PRECLAIM_FAILED','SYSTEM_EMAIL_LEGACY_OUTCOME_RECORDED'];
  categories text[];
  sources text[];
  first_instant timestamptz;
  end_exclusive timestamptz;
  q text;
  ascending boolean;
  result jsonb;
begin
  select m.role,e.timezone into membership,event_zone from public.event_panel_users m
    join public.events e on e.id=m.event_id where m.event_id=p_event_id and m.auth_user_id=p_actor_id;
  if membership is null or membership not in ('owner','staff') or membership is distinct from p_expected_role then
    raise exception using errcode='42501',message='Event membership required';
  end if;
  categories:=case when membership='owner' then array['sale','issuance','delivery','gate'] else array['issuance','gate'] end;
  permitted:=case when membership='owner' then base_actions || array['SYSTEM_PAYMENT_APPROVED'] || delivery_actions else base_actions end;
  sources:=case when membership='owner' then array['ACCESS_ORDER','M053_CORE','EVENTS_PANEL_RESEND','ACCESS_ENTRY']
    else array['M053_CORE','ACCESS_ENTRY'] end;
  if jsonb_typeof(p_filters) is distinct from 'object' or p_page is null or p_page not between 1 and 10000
     or p_page_size is null or p_page_size not between 1 and 100
     or exists(select from jsonb_each(p_filters) f(k,v) where k not in ('category','from','to','search','action','source','sort')
       or jsonb_typeof(v)<>'string' or length(btrim(v#>>'{}')) not between 1 and 160)
     or coalesce(p_filters->>'sort','created_at_desc') not in ('created_at_desc','created_at_asc')
  then raise exception using errcode='22023',message='Invalid activity filters';end if;
  if (p_filters?'category' and not (p_filters->>'category'=any(categories)))
    or (p_filters?'action' and not (p_filters->>'action'=any(permitted)))
    or (p_filters?'source' and not (p_filters->>'source'=any(sources)))
  then raise exception using errcode='42501',message='Activity filter unavailable';end if;
  if coalesce(p_filters->>'from','2000-01-01') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or coalesce(p_filters->>'to','2000-01-01') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception using errcode='22023',message='Invalid activity dates';
  end if;
  begin
    first_instant:=((p_filters->>'from')::date)::timestamp at time zone event_zone;
    end_exclusive:=((p_filters->>'to')::date+1)::timestamp at time zone event_zone;
  exception when datetime_field_overflow or invalid_datetime_format then
    raise exception using errcode='22023',message='Invalid activity dates';
  end;
  if first_instant>=end_exclusive then raise exception using errcode='22023',message='Invalid activity dates';end if;
  q:=lower(normalize(btrim(p_filters->>'search'),NFC) collate pg_catalog."pg_c_utf8");
  ascending:=coalesce(p_filters->>'sort','created_at_desc')='created_at_asc';

  with orders as (
    select o.id,o.public_ref from public.access_orders o
    where o.event_id=p_event_id and o.source_type='event' and o.local_id is null
  ), facts as (
    -- One recognized sale per order, including recognized history with no activity marker.
    select r.id,'sale'::text category,'SYSTEM_PAYMENT_APPROVED'::text action,'ACCESS_ORDER'::text source,
      'ORDER'::text entity_type,r.paid_at happened,o.public_ref,null::uuid entry_id,null::text method,
      null::uuid operator_id,'Sistema de pagos'::text system_label,'Venta reconocida'::text label
    from events_organizer.recognized_orders r join orders o on o.id=r.id
    where membership='owner' and r.event_id=p_event_id
    union all
    select a.id,case when a.action=any(base_actions) then 'issuance' else 'delivery' end,
      a.action,a.source,a.entity_type,a.created_at,o.public_ref,null::uuid,null::text,a.actor_id,
      case a.actor_kind when 'SYSTEM_FULFILLMENT' then 'Sistema de emisión' when 'SYSTEM_DELIVERY' then 'Sistema de correo' end,
      case a.action when 'SYSTEM_ISSUANCE_COMPLETED' then 'Emisión completada'
        when 'SYSTEM_REPAIR_COMPLETED' then 'Emisión recuperada'
        when 'EMAIL_RESEND_REQUESTED' then 'Reenvío solicitado'
        when 'SYSTEM_EMAIL_ADMITTED' then 'Envío admitido'
        when 'SYSTEM_EMAIL_DENIED' then 'Envío denegado antes del proveedor'
        when 'SYSTEM_EMAIL_RECEIPT_RECORDED' then case ad.observed_outcome when 'accepted' then 'Envío aceptado por el proveedor'
            when 'failed' then 'Fallo registrado por el proveedor' when 'ambiguous' then 'Resultado de envío incierto' else 'Respuesta de envío registrada' end
        when 'SYSTEM_EMAIL_SETTLED' then 'Resultado de entrega asentado'
        when 'SYSTEM_EMAIL_PRECLAIM_FAILED' then 'Preparación del correo detenida'
        when 'SYSTEM_EMAIL_LEGACY_OUTCOME_RECORDED' then 'Resultado histórico de correo registrado' end
    from public.access_activity_events a join orders o on o.id=a.order_id
    left join public.access_email_delivery_admissions ad on ad.admission_id=a.delivery_admission_id
      and ad.order_id=a.order_id and ad.delivery_attempt_id=a.delivery_attempt_id and ad.provider_call_ordinal=a.provider_call_ordinal
    where a.event_id=p_event_id and (
      (a.source='M053_CORE' and a.action in ('SYSTEM_ISSUANCE_COMPLETED','SYSTEM_REPAIR_COMPLETED') and a.actor_kind='SYSTEM_FULFILLMENT')
      or (membership='owner' and a.source='M053_CORE' and a.action=any(delivery_actions)
          and a.actor_kind='SYSTEM_DELIVERY')
      or (membership='owner' and a.source='EVENTS_PANEL_RESEND' and a.action='EMAIL_RESEND_REQUESTED'
          and a.entity_type='EMAIL_RESEND' and a.actor_kind='EVENT_OWNER'))
    union all
    -- The immutable first-use tuple is the only door fact; later scans add no row.
    select e.id,'gate','FIRST_CHECKIN','ACCESS_ENTRY','ENTRY',e.used_at,o.public_ref,e.id,e.event_checkin_method,
      e.used_by,null::text,'Ingreso confirmado'
    from public.access_entries e join orders o on o.id=e.order_id
    where e.event_id=p_event_id and e.source_type='event' and e.local_id is null
      and e.checkin_status='used' and e.used_at is not null and e.event_checkin_method in ('qr','manual')
  ), attributed as (
    select f.*,case when f.operator_id is null then f.system_label
      else coalesce(nullif(btrim(u.display_name),''),'Operador del evento') end actor_label,
      case when f.operator_id is null then 'system' when nullif(btrim(u.display_name),'') is null then 'unavailable'
        else 'current_membership' end name_source, u.role actor_role
    from facts f left join public.event_panel_users u on u.event_id=p_event_id and u.auth_user_id=f.operator_id
    where (first_instant is null or f.happened>=first_instant) and (end_exclusive is null or f.happened<end_exclusive)
      and (not p_filters?'category' or f.category=p_filters->>'category')
      and (not p_filters?'action' or f.action=p_filters->>'action')
      and (not p_filters?'source' or f.source=p_filters->>'source')
  ), filtered as (
    select * from attributed a where q is null or strpos(lower(normalize(concat_ws(' ',a.label,a.actor_label,a.public_ref,a.method),NFC)
      collate pg_catalog."pg_c_utf8"),q)>0
  ), ordered as (
    select f.*,row_number() over(order by case when ascending then f.happened end,
      case when not ascending then f.happened end desc, f.source collate "C",f.id) pos from filtered f
  ), slice as (
    select * from ordered where pos>(p_page-1)::bigint*p_page_size and pos<=p_page::bigint*p_page_size
  ), total as (select count(*) n from filtered)
  select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object(
    'id',s.id,'eventId',p_event_id,'created_at',s.happened,'category',s.category,'action',s.action,'source',s.source,
    'entity_type',s.entity_type,'message',s.label,'publicRef',s.public_ref,'entryId',s.entry_id,'method',s.method,
    'actor',jsonb_build_object('type',case when s.operator_id is null then 'system' else 'event_panel_user' end,
      'role',s.actor_role,'label',s.actor_label,'nameSource',s.name_source),'metadata','{}'::jsonb) order by s.pos) from slice s),'[]'::jsonb),
    'pagination',jsonb_build_object('page',p_page,'page_size',p_page_size,'total',n,'total_pages',ceil(n::numeric/p_page_size)),
    'filters',jsonb_build_object('categories',to_jsonb(categories),'actions',to_jsonb(permitted),'sources',to_jsonb(sources)))
    into result from total;
  return result;
end;
$activity$;

revoke all on function public.read_events_organizer_activity(uuid,uuid,text,jsonb,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.read_events_organizer_activity(uuid,uuid,text,jsonb,integer,integer) to service_role;
commit;
