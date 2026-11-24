-- These two C50 tables keep CRUD. The four extra table rights were measured in v1.4.
-- Execute after the original 050 application locks, before its application DDL.
REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.access_ticket_types, public.access_entries FROM service_role;
