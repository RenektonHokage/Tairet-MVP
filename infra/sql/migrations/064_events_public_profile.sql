-- Opt-in B2C event profile. No new table or column privilege is required.
begin;

create function public.read_event_public_profile(p_event_id uuid, p_slug text)
returns jsonb
language sql stable security definer set search_path = ''
as $profile$
  select pg_catalog.jsonb_build_object(
    'endAt', e.ends_at,
    'editorial', case
      when not (e.metadata ? 'publicProfileV1') then null
      when pg_catalog.jsonb_typeof(e.metadata->'publicProfileV1') <> 'object' then 'false'::jsonb
      else (
        select coalesce(pg_catalog.jsonb_object_agg(f.key, f.value), '{}'::jsonb)
        from pg_catalog.jsonb_each(e.metadata->'publicProfileV1') f
        where f.key in ('coordinates','contactWhatsapp','agePolicyLabel','tags','conditions','tables')
      )
    end)
  from public.events e
  where e.id = p_event_id and e.slug = p_slug and e.status = 'published'
$profile$;

revoke all on function public.read_event_public_profile(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.read_event_public_profile(uuid,text) to service_role;

commit;
