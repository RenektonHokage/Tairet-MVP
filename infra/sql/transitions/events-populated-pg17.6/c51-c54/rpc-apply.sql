CREATE TEMP TABLE events_rpc_pins(signature text PRIMARY KEY, before_sha text NOT NULL, after_sha text NOT NULL) ON COMMIT DROP;
INSERT INTO pg_temp.events_rpc_pins VALUES __RPC_DIGESTS__;
CREATE FUNCTION pg_temp.events_extend_rpc(signature_text text, anchor text, addition text) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $apply$
DECLARE src text; ddl text; new_src text; old_oid oid; before_sha text; after_sha text; original_meta jsonb;
BEGIN
 SELECT p.oid,p.prosrc,pg_get_functiondef(p.oid),to_jsonb(p)-'prosrc'
 INTO STRICT old_oid,src,ddl,original_meta FROM pg_proc p WHERE p.oid=signature_text::regprocedure;
 SELECT pin.before_sha,pin.after_sha INTO STRICT before_sha,after_sha FROM pg_temp.events_rpc_pins pin WHERE pin.signature=signature_text;
 IF encode(sha256(convert_to(src,'UTF8')),'hex')<>before_sha OR cardinality(string_to_array(src,anchor))<>2
    OR cardinality(string_to_array(ddl,src))<>2 THEN
   RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='RPC preimage mismatch: '||signature_text;
 END IF;
 new_src:=replace(src,anchor,addition||anchor);
 IF encode(sha256(convert_to(new_src,'UTF8')),'hex')<>after_sha THEN
   RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='RPC successor mismatch: '||signature_text;
 END IF;
 EXECUTE replace(ddl,src,new_src);
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=old_oid AND p.prosrc=new_src AND to_jsonb(p)-'prosrc'=original_meta) THEN
   RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='RPC metadata or privileges changed: '||signature_text;
 END IF;
END;$apply$;
