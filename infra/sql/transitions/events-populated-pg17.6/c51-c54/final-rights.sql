-- Default privileges from the host may include additional grantees. Fail atomically on any difference.
DO $final_rights$
DECLARE ns oid:='access_transition_history'::regnamespace; own oid:='postgres'::regrole;
        service oid:='service_role'::regrole; proc_count integer;
BEGIN
 IF EXISTS(SELECT FROM pg_namespace n WHERE n.oid=ns AND
       (n.nspowner<>own OR EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a WHERE a.grantee<>own)))
    OR EXISTS(SELECT FROM pg_class c WHERE c.relnamespace=ns AND (c.relowner<>own OR
       EXISTS(SELECT FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE a.grantee<>own)))
    OR EXISTS(SELECT FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid
       CROSS JOIN LATERAL aclexplode(a.attacl) g WHERE c.relnamespace=ns AND g.grantee<>own)
    OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace=ns AND (p.proowner<>own OR
       EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee<>own)))
    OR (SELECT count(*) FROM pg_class c WHERE c.relnamespace=ns AND c.relkind='r' AND c.relrowsecurity)<>2 THEN
   RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Unexpected final historical disposition privileges';
 END IF;
 SELECT count(*) INTO proc_count FROM pg_proc p WHERE p.oid IN(
   'public.process_bound_access_bancard_callback(text,text,jsonb,boolean)'::regprocedure,
   'public.access_bancard_dispatch_matches(uuid,uuid,text,text,text)'::regprocedure)
   AND p.proowner=own AND NOT p.prosecdef AND has_function_privilege(service,p.oid,'EXECUTE')
   AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      WHERE a.grantee NOT IN(own,service) OR (a.grantee=service AND a.is_grantable));
 IF proc_count<>2 THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Unexpected profile adapter privileges'; END IF;
 PERFORM pg_temp.events_assert_acl(true);
END;$final_rights$;
