-- Canonical PG17.6 definitions from the unchanged Bares 051 and Discotecas 052 sources.
DO $verticals$ BEGIN
 IF EXISTS(SELECT FROM (VALUES ('locals','locals_catalog_hidden_only_for_clubs','631a389df77b10002f83889a199baf949723fae32f7431659f7f43a30dd007b1'),
        ('reservations','reservations_cancel_reason_valid','6edc1ea9db44e7bbe991137b554c30b93e5069d2a9536cc612c21475c4685729')) v(rel,con,digest)
   LEFT JOIN pg_class t ON t.relname=v.rel AND t.relnamespace='public'::regnamespace
   LEFT JOIN pg_constraint k ON (k.conrelid,k.conname)=(t.oid,v.con)
   WHERE k.oid IS NULL OR k.contype<>'c' OR NOT k.convalidated OR
    encode(sha256(convert_to(pg_get_constraintdef(k.oid,false),'UTF8')),'hex')<>v.digest) THEN
   RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Protected shared vertical constraint differs at entry';
 END IF;
END;$verticals$;
