begin;

alter table public.panel_users enable row level security;
alter table public.payment_events enable row level security;

revoke all privileges on table public.panel_users from anon;
REVOKE SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
ON TABLE public.panel_users
FROM service_role RESTRICT;

revoke all privileges on table public.panel_users from authenticated;

revoke all privileges on table public.payment_events from anon;
REVOKE SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
ON TABLE public.payment_events
FROM service_role RESTRICT;

revoke all privileges on table public.payment_events from authenticated;

commit;
