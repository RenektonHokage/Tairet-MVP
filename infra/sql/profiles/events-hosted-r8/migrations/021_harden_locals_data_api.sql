begin;

alter table public.locals enable row level security;

drop policy if exists locals_select_public on public.locals;

revoke all privileges on table public.locals from anon;
REVOKE SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
ON TABLE public.locals
FROM service_role RESTRICT;

revoke all privileges on table public.locals from authenticated;

commit;
