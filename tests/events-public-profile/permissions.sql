-- Local synthetic PostgreSQL only; rollback removes every fixture change in this test.
begin;

do $$
declare
  allowed regprocedure := 'public.read_event_public_profile(uuid,text)'::regprocedure;
  role_name text;
begin
  foreach role_name in array array['anon','authenticated','service_role'] loop
    if has_function_privilege(role_name, allowed, 'EXECUTE') <> (role_name = 'service_role') then
      raise exception 'Wrong function permission for %',role_name;
    end if;
    if has_column_privilege(role_name, 'public.events', 'metadata', 'SELECT') then
      raise exception 'Unexpected metadata SELECT for %',role_name;
    end if;
  end loop;
end;
$$;

-- Unique test-only subjects with the same editable fields as the administrative procedure.
insert into public.events(id,slug,title,status,organizer_name,location_name,starts_at,ends_at,checkin_valid_from,checkin_valid_to,metadata)
values
 ('809f31bb-0c8e-47de-bb4b-88e1e231ac71','perfil-prueba-acl-064','Edición sintética ACL','published','Prueba','Prueba',
  '2030-01-01 20:00Z','2030-01-02 03:00Z','2030-01-01 19:00Z','2030-01-02 03:00Z',
  '{"privateSentinel":"outside","publicProfileV1":{"tags":["House"],"hidden":"inside"}}'),
 ('8c494a73-4667-48cc-9ca3-af99d7d25269','perfil-borrador-acl-064','Borrador de prueba','draft','Prueba','Prueba',
  '2030-01-01 20:00Z',null,'2030-01-01 19:00Z','2030-01-02 03:00Z','{}');

set local role service_role;
do $$
declare
  ev constant uuid := '809f31bb-0c8e-47de-bb4b-88e1e231ac71';
  slug constant text := 'perfil-prueba-acl-064';
  r jsonb;
begin
  r := public.read_event_public_profile(ev,slug);
  if r->'editorial' is distinct from '{"tags":["House"]}'::jsonb
    or (r->>'endAt')::timestamptz is distinct from '2030-01-02 03:00Z'::timestamptz then
    raise exception 'Unexpected service projection';
  end if;
  if public.read_event_public_profile(ev,'other-event') is not null
    or public.read_event_public_profile('8c494a73-4667-48cc-9ca3-af99d7d25269','perfil-borrador-acl-064') is not null then
    raise exception 'Publication or scope mismatch';
  end if;
  begin
    perform e.metadata from public.events e where e.id = ev;
    raise exception 'Direct private metadata read allowed';
  exception when insufficient_privilege then null; end;
end;
$$;

set local role anon;
do $$ begin
  begin
    perform public.read_event_public_profile('809f31bb-0c8e-47de-bb4b-88e1e231ac71','perfil-prueba-acl-064');
    raise exception 'Anonymous execution allowed';
  exception when insufficient_privilege then null; end;
end $$;

set local role authenticated;
do $$ begin
  begin
    perform public.read_event_public_profile('809f31bb-0c8e-47de-bb4b-88e1e231ac71','perfil-prueba-acl-064');
    raise exception 'Authenticated execution allowed';
  exception when insufficient_privilege then null; end;
end $$;

rollback;
