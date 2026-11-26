-- Qualify the hosted 17.6 role and dependency boundary observed in v1.5.
DO $platform$
BEGIN
  IF current_setting('server_encoding')<>'UTF8' OR current_setting('server_version_num')<>'170006' OR
     session_user<>'postgres' OR current_user<>'postgres' OR EXISTS(
      SELECT FROM (VALUES ('postgres',true,true,true,true,true),('anon',false,false,false,false,false),
        ('authenticated',false,false,false,false,false),('service_role',false,false,false,false,true))
        e(n,login,db,cr,rep,bypass) LEFT JOIN pg_roles r ON r.rolname=e.n
      WHERE r.oid IS NULL OR r.rolsuper OR NOT r.rolinherit OR
        (r.rolcanlogin,r.rolcreatedb,r.rolcreaterole,r.rolreplication,r.rolbypassrls)
        IS DISTINCT FROM (e.login,e.db,e.cr,e.rep,e.bypass))
    OR pg_has_role('service_role','postgres','SET') OR pg_has_role('service_role','postgres','USAGE')
    OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated')) c(n)
        CROSS JOIN (VALUES('postgres'),('service_role')) t(n)
        WHERE pg_has_role(c.n::name,t.n::name,'USAGE') OR pg_has_role(c.n::name,t.n::name,'SET')) THEN
    RAISE EXCEPTION 'Unexpected hosted role or server contract';
  END IF;
  IF NOT EXISTS(SELECT FROM pg_proc p JOIN pg_language l ON l.oid=p.prolang
       WHERE p.oid=to_regprocedure('pg_catalog.gen_random_uuid()') AND p.proowner='supabase_admin'::regrole
        AND l.lanname='internal' AND p.prorettype='uuid'::regtype AND p.pronargs=0
        AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e'))
     OR (SELECT count(*) FROM (VALUES ('extensions.gen_random_bytes(integer)','pgcrypto','1.3'),
          ('extensions.uuid_generate_v4()','uuid-ossp','1.1')) v(sig,ext,version)
        JOIN pg_proc p ON p.oid=to_regprocedure(v.sig) AND p.proowner='postgres'::regrole JOIN pg_depend d ON
          d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e' AND d.refclassid='pg_extension'::regclass
        JOIN pg_extension e ON e.oid=d.refobjid AND e.extname=v.ext AND e.extversion=v.version)<>2 THEN
    RAISE EXCEPTION 'Unexpected catalog UUID or hosted extension dependency';
  END IF;
END;$platform$;

-- Classify by the application objects of the pinned migrations. Both the independent frozen
-- graph and the actual graph pass through the same scope. Outside objects are compared to
-- their *own* preimage across the upgrade, including the populated platform and other verticals.
CREATE FUNCTION pg_temp.events_catalog_partition(catalog jsonb, external_part boolean) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $project$
DECLARE
  own_tables constant text[] := ARRAY[__OWN_TABLES__];
  shared_tables constant text[] := ARRAY['locals','events','event_panel_users'];
  own_functions constant text[] := ARRAY[__OWN_FUNCTIONS__];
  fk_names text[]; k text; arr jsonb; item jsonb; parts jsonb; result jsonb:='{}';
  rel text; obj text; material boolean; extra boolean;
BEGIN
  SELECT coalesce(array_agg(DISTINCT j->>'name'),'{}') INTO fk_names FROM jsonb_array_elements(catalog->'constraints') j
    WHERE j->>'type'='f' AND (j->>'table'=ANY(own_tables) OR j->>'referencedTable'=ANY(own_tables));
  FOR k,arr IN SELECT key,value FROM jsonb_each(catalog) LOOP
    IF jsonb_typeof(arr) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Missing catalog collection %',k; END IF;
    IF NOT external_part AND k IN ('roles','schemas','extensions','defaultAcl','hostedMemberships') THEN CONTINUE; END IF;
    parts:='[]';
    FOR item IN SELECT value FROM jsonb_array_elements(arr) LOOP
      rel:=coalesce(item->>'table',item->>'name'); obj:=item->>'name'; extra:=false;
      CASE k
        WHEN 'tables' THEN material:=obj=ANY(own_tables||shared_tables);
        WHEN 'columns' THEN
          material:=rel=ANY(own_tables||shared_tables);
          -- Both visibility columns have a nominal populated reference and retain the external preservation check.
          extra:=external_part AND rel='locals' AND obj IN ('is_published','is_club_catalog_hidden');
        WHEN 'constraints' THEN
          material:=rel=ANY(own_tables||shared_tables) OR coalesce(item->>'referencedTable'=ANY(own_tables),false);
          extra:=rel='locals' AND obj='locals_catalog_hidden_only_for_clubs';
        WHEN 'indexes' THEN material:=rel=ANY(own_tables||shared_tables);
        WHEN 'triggers' THEN
          material:=rel=ANY(own_tables) OR coalesce(item->>'constraint'=ANY(fk_names),false)
            OR (rel=ANY(shared_tables) AND (item->>'internal')::boolean IS FALSE);
        WHEN 'policies' THEN material:=rel=ANY(own_tables||shared_tables);
        WHEN 'rules' THEN material:=rel=ANY(own_tables||shared_tables);
        WHEN 'functions' THEN material:=item->>'schema'='public' AND obj=ANY(own_functions);
        WHEN 'roles','schemas','extensions','defaultAcl','hostedMemberships' THEN material:=false;
        ELSE RAISE EXCEPTION 'Unclassified catalog collection %',k;
      END CASE;
      material:=material AND NOT extra;
      IF external_part=coalesce(material,false) THEN CONTINUE; END IF;
      -- Column grants are compared independently and exhaustively for these relations.
      IF NOT external_part AND k='columns' AND rel=ANY(shared_tables) THEN
        item:=jsonb_set(item,'{acl}','null'::jsonb);
      END IF;
      parts:=parts||jsonb_build_array(item);
    END LOOP;
    SELECT coalesce(jsonb_agg(value ORDER BY value::text COLLATE "C"),'[]') INTO parts FROM jsonb_array_elements(parts);
    result:=result||jsonb_build_object(k,parts);
  END LOOP;
  RETURN result;
END;$project$;

-- Capture the complete descriptors, including column ACLs, after the shared permissions cut.
CREATE FUNCTION pg_temp.events_locals_structure(catalog jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $locals$
  SELECT jsonb_build_object(
    'columns', jsonb_path_query_array(catalog, '$.columns[*] ? (@.schema == "public" && @.table == "locals")'),
    'indexes', jsonb_path_query_array(catalog, '$.indexes[*] ? (@.schema == "public" && @.table == "locals")'));
$locals$;
