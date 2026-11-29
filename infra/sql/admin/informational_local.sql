-- Invoked with validated JSON by functions/api/scripts/informationalLocal.ts.
-- All changes including promotions are committed or rolled back by the caller.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TEMP TABLE input ON COMMIT DROP AS
  SELECT convert_from(decode(:'payload', 'base64'), 'UTF8')::jsonb AS doc, :'action'::text AS action;

DO $$
DECLARE
  d jsonb := (SELECT doc FROM input);
  op text := (SELECT action FROM input);
  target uuid := (d->>'id')::uuid;
  l public.locals%ROWTYPE;
  p jsonb;
  effective_start timestamptz;
  effective_end timestamptz;
BEGIN
  IF op NOT IN ('create','update','visibility','verify') OR d->>'commercial_mode' IS DISTINCT FROM 'informational' THEN
    RAISE EXCEPTION 'Modalidad u operación inválida';
  END IF;
  IF op = 'verify' THEN RETURN; END IF;
  IF op IN ('create','update') THEN
    -- Serialize editorial identity checks for concurrent imports of the same name.
    PERFORM pg_advisory_xact_lock(hashtextextended(lower(btrim(d->>'name')), 0));
    IF EXISTS (SELECT FROM public.locals WHERE id <> target AND
               (slug = d->>'slug' OR lower(btrim(name)) = lower(btrim(d->>'name')))) THEN
      RAISE EXCEPTION 'Otro UUID coincide por nombre o slug. Revisar ambas identidades.';
    END IF;
  END IF;
  IF op = 'create' THEN
    IF d->>'visibility' IS DISTINCT FROM 'hidden' THEN RAISE EXCEPTION 'El alta debe estar oculta'; END IF;
    INSERT INTO public.locals(id, name, slug, type, commercial_mode, is_published, is_club_catalog_hidden)
    VALUES (target, d->>'name', d->>'slug', d->>'type', 'informational', false, d->>'type' = 'club');
  END IF;

  SELECT * INTO STRICT l FROM public.locals
    WHERE id = target AND slug = d->>'slug' AND type = d->>'type' AND commercial_mode = 'informational'
    FOR UPDATE;

  IF op IN ('create','update') THEN
    -- Omitted editorial fields retain their values, explicit JSON null clears them.
    l := jsonb_populate_record(l, d);
    UPDATE public.locals SET name=l.name, description=l.description, address=l.address,
      location=l.location, city=l.city, latitude=l.latitude, longitude=l.longitude,
      phone=l.phone, whatsapp=l.whatsapp, hours=l.hours, opening_hours=l.opening_hours,
      additional_info=l.additional_info, attributes=l.attributes, min_age=l.min_age,
      gallery=l.gallery, updated_at=now() WHERE id=target;

    FOR p IN SELECT value FROM jsonb_array_elements(d->'promotions') LOOP
      INSERT INTO public.promos(id,local_id,title,description,image_url,start_date,end_date,is_active,sort_order)
      VALUES ((p->>'id')::uuid,target,p->>'title',p->>'description',p->>'image_url',
        (p->>'start_date')::timestamptz,(p->>'end_date')::timestamptz,(p->>'is_active')::boolean,(p->>'sort_order')::integer)
      ON CONFLICT (id) DO UPDATE SET title=excluded.title,
        description=CASE WHEN p ? 'description' THEN excluded.description ELSE promos.description END,
        image_url=CASE WHEN p ? 'image_url' THEN excluded.image_url ELSE promos.image_url END,
        start_date=CASE WHEN p ? 'start_date' THEN excluded.start_date ELSE promos.start_date END,
        end_date=CASE WHEN p ? 'end_date' THEN excluded.end_date ELSE promos.end_date END,
        is_active=excluded.is_active, sort_order=excluded.sort_order, updated_at=now()
      WHERE promos.local_id=target
      RETURNING start_date, end_date INTO effective_start, effective_end;
      IF NOT FOUND THEN RAISE EXCEPTION 'La promoción indicada pertenece a otro local'; END IF;
      IF effective_start > effective_end THEN RAISE EXCEPTION 'El inicio de la promoción supera su vencimiento'; END IF;
    END LOOP;
  ELSIF op = 'visibility' THEN
    UPDATE public.locals SET is_published = CASE WHEN type='bar' THEN d->>'visibility'='published' ELSE is_published END,
      is_club_catalog_hidden = type='club' AND d->>'visibility'='hidden', updated_at=now() WHERE id=target;
  END IF;
END $$;

SELECT jsonb_build_object(
  'profile', (SELECT jsonb_object_agg(key,value) FROM jsonb_each(to_jsonb(l)) WHERE key IN
    ('id','slug','type','name','commercial_mode','description','address','location','city','latitude','longitude',
     'phone','whatsapp','hours','opening_hours','additional_info','attributes','min_age','gallery')),
  'visibility', CASE WHEN (l.type='bar' AND l.is_published) OR (l.type='club' AND NOT l.is_club_catalog_hidden)
    THEN 'published' ELSE 'hidden' END,
  'promotions', COALESCE((SELECT jsonb_agg(to_jsonb(p) - ARRAY['local_id','created_at','updated_at'] ORDER BY sort_order,id)
    FROM public.promos p WHERE p.local_id=l.id), '[]'::jsonb))
FROM public.locals l CROSS JOIN input i
WHERE l.id=(i.doc->>'id')::uuid AND l.slug=i.doc->>'slug' AND l.type=i.doc->>'type'
  AND l.commercial_mode='informational';
