-- Explicit predecessor grants from the v1.5 cut; an unexpected grantee or grant option stops the transaction.
LOCK TABLE public.locals, public.events, public.event_panel_users IN SHARE ROW EXCLUSIVE MODE;
CREATE TEMP TABLE events_shared_rights(rel name, priv text, col name, PRIMARY KEY(rel,priv,col)) ON COMMIT DROP;
INSERT INTO pg_temp.events_shared_rights VALUES __COLUMN_MATRIX__;
CREATE FUNCTION pg_temp.events_assert_acl(after_cut boolean) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $acl$
DECLARE t record; a record; who text; v_priv text; allowed boolean; column_allowed boolean;
BEGIN
  FOR t IN SELECT oid,relname,relowner,relrowsecurity,relacl FROM pg_class
    WHERE relnamespace='public'::regnamespace AND relname IN ('locals','events','event_panel_users')
  LOOP
    IF NOT t.relrowsecurity OR t.relowner<>'postgres'::regrole OR EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=t.oid)
       OR EXISTS(SELECT FROM aclexplode(t.relacl) x WHERE x.grantor<>t.relowner OR x.grantee NOT IN(t.relowner,'service_role'::regrole) OR x.is_grantable)
       OR EXISTS(SELECT FROM pg_attribute c CROSS JOIN LATERAL aclexplode(c.attacl) x
          WHERE c.attrelid=t.oid AND c.attnum>0 AND NOT c.attisdropped AND
          (NOT after_cut OR x.grantee<>'service_role'::regrole OR x.grantor<>t.relowner OR x.is_grantable
           OR NOT EXISTS(SELECT FROM pg_temp.events_shared_rights r WHERE r.rel=t.relname AND r.col=c.attname AND lower(x.privilege_type)=r.priv))) THEN
       RAISE EXCEPTION 'Unexpected shared ACL or policy on %',t.relname;
    END IF;
    FOREACH who IN ARRAY ARRAY['anon','authenticated','service_role','postgres'] LOOP
      FOREACH v_priv IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'] LOOP
        allowed := who='postgres' OR (NOT after_cut AND who='service_role');
        IF has_table_privilege(who,t.oid,v_priv) IS DISTINCT FROM allowed THEN
          RAISE EXCEPTION 'Effective shared table privilege mismatch: % / % / %',t.relname,who,v_priv;
        END IF;
      END LOOP;
      FOR a IN SELECT attnum,attname FROM pg_attribute WHERE attrelid=t.oid AND attnum>0 AND NOT attisdropped LOOP
        FOREACH v_priv IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
          column_allowed:=who='postgres' OR (who='service_role' AND (NOT after_cut OR EXISTS(
            SELECT FROM pg_temp.events_shared_rights r WHERE r.rel=t.relname AND r.col=a.attname AND r.priv=lower(v_priv))));
          IF has_column_privilege(who,t.oid,a.attnum,v_priv) IS DISTINCT FROM column_allowed THEN
            RAISE EXCEPTION 'Effective shared column privilege mismatch: %.% / % / %',t.relname,a.attname,who,v_priv;
          END IF;
        END LOOP;
      END LOOP;
    END LOOP;
  END LOOP;
  IF EXISTS(SELECT FROM pg_temp.events_shared_rights r WHERE NOT EXISTS(
      SELECT FROM pg_attribute pa WHERE pa.attrelid=to_regclass('public.'||r.rel) AND pa.attname=r.col AND pa.attnum>0 AND NOT pa.attisdropped)) THEN
    RAISE EXCEPTION 'Shared column in the nominal contract is absent';
  END IF;
END;$acl$;

SELECT pg_temp.events_assert_acl(false);
REVOKE ALL ON TABLE public.locals, public.events, public.event_panel_users FROM service_role;
__COLUMN_GRANTS__
SELECT pg_temp.events_assert_acl(true);

REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.access_checkout_idempotency_keys,
  public.access_orders, public.access_stock_limits, public.access_stock_reservations, public.payment_attempts FROM service_role;
REVOKE UPDATE ON SEQUENCE public.bancard_shop_process_id_seq FROM service_role;
