BEGIN;
SET LOCAL lock_timeout = '5s';

-- Designation is explicit. Existing tickets, their activation and all orders are preserved.
ALTER TABLE public.ticket_types
  ADD COLUMN is_free_pass boolean NOT NULL DEFAULT false,
  ADD COLUMN free_pass_nightly_limit integer,
  ADD CONSTRAINT ticket_types_free_pass_price CHECK (NOT is_free_pass OR price = 0),
  ADD CONSTRAINT ticket_types_free_pass_limit CHECK (
    free_pass_nightly_limit IS NULL OR (is_free_pass AND free_pass_nightly_limit >= 0)
  );

CREATE UNIQUE INDEX ticket_types_one_free_pass_per_local
  ON public.ticket_types (local_id) WHERE is_free_pass;

-- A newly created club can supply its designated ticket in the same transaction.
-- Otherwise start with issuance closed. Never guess between legacy zero-price rows.
CREATE FUNCTION public.provision_new_club_free_pass() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.locals WHERE id = NEW.id AND type = 'club')
     AND NOT EXISTS (SELECT 1 FROM public.ticket_types WHERE local_id = NEW.id AND is_free_pass) THEN
    IF EXISTS (SELECT 1 FROM public.ticket_types WHERE local_id = NEW.id AND price = 0) THEN
      RAISE EXCEPTION 'Designate the Free Pass ticket when importing a new club with zero-price tickets'
        USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.ticket_types (local_id, name, price, is_active, is_free_pass)
      VALUES (NEW.id, 'Free Pass', 0, false, true);
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER new_club_free_pass
  AFTER INSERT ON public.locals DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.type = 'club') EXECUTE FUNCTION public.provision_new_club_free_pass();

REVOKE ALL ON FUNCTION public.provision_new_club_free_pass() FROM PUBLIC, anon, authenticated;

-- Used for both sides of the comparison. The original spelling stays in orders.
CREATE FUNCTION public.free_pass_document_key(document text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = ''
AS $$
  SELECT upper(regexp_replace(document COLLATE pg_catalog."und-x-icu", '[[:space:].-]', '', 'g'))
$$;

-- The public caller receives only availability and the validity window, via the backend.
CREATE FUNCTION public.club_free_pass_night(p_local_id uuid, p_date date, p_public boolean)
RETURNS TABLE (ticket_id uuid, is_active boolean, nightly_limit integer, issued bigint,
               remaining bigint, valid_from timestamptz, valid_to timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT t.id, coalesce(t.is_active, false), t.free_pass_nightly_limit, n.issued,
         CASE WHEN t.free_pass_nightly_limit IS NOT NULL
              THEN greatest(0, t.free_pass_nightly_limit - n.issued) END,
         w.valid_from, w.valid_to
  FROM public.locals l
  LEFT JOIN public.ticket_types t ON t.local_id = l.id AND t.is_free_pass
  CROSS JOIN public.get_night_window(p_date) w
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(o.quantity), 0) AS issued FROM public.orders o
    WHERE o.local_id = l.id AND o.intended_date = p_date AND o.payment_method = 'free_pass'
  ) n
  WHERE l.id = p_local_id AND l.type = 'club' AND (NOT p_public OR NOT l.is_club_catalog_hidden)
$$;

CREATE FUNCTION public.issue_club_free_pass(p_order jsonb) RETURNS SETOF public.orders
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  club_id uuid := (p_order->>'local_id')::uuid;
  night date;
  first_night date := ((statement_timestamp() AT TIME ZONE 'America/Asuncion') - interval '6 hours')::date;
  ticket public.ticket_types%ROWTYPE;
  items jsonb := coalesce(p_order->'items', '[]'::jsonb);
  document_key text := public.free_pass_document_key(p_order->>'customer_document');
  issued bigint;
  duplicate_document boolean;
BEGIN
  -- READ COMMITTED gives the aggregate a fresh snapshot after waiting on the ticket.
  IF current_setting('transaction_isolation') NOT IN ('read committed', 'read uncommitted') THEN
    RAISE EXCEPTION 'Free Pass issuance requires a fresh snapshot' USING ERRCODE = '40001';
  END IF;

  SELECT t.* INTO ticket FROM public.ticket_types t
  JOIN public.locals l ON l.id = t.local_id AND l.type = 'club'
  WHERE l.id = club_id AND t.is_free_pass
  FOR UPDATE OF t;

  IF NOT FOUND OR NOT ticket.is_active THEN
    RAISE EXCEPTION 'Free Pass unavailable' USING ERRCODE = 'FP001';
  END IF;
  IF ticket.price <> 0 OR p_order->>'payment_method' IS DISTINCT FROM 'free_pass'
     OR p_order->'total_amount' IS DISTINCT FROM '0'::jsonb THEN
    RAISE EXCEPTION 'Invalid Free Pass product' USING ERRCODE = 'FP002';
  END IF;
  IF p_order->'quantity' IS DISTINCT FROM '1'::jsonb OR jsonb_typeof(items) <> 'array' THEN
    RAISE EXCEPTION 'One unit required' USING ERRCODE = 'FP003';
  END IF;
  IF jsonb_array_length(items) > 0 THEN
    IF jsonb_array_length(items) <> 1 OR items->0->'quantity' IS DISTINCT FROM '1'::jsonb THEN
      RAISE EXCEPTION 'One unit required' USING ERRCODE = 'FP003';
    END IF;
    IF (items->0->>'ticket_type_id')::uuid IS DISTINCT FROM ticket.id THEN
      RAISE EXCEPTION 'Invalid Free Pass ticket' USING ERRCODE = 'FP002';
    END IF;
  END IF;
  IF coalesce(p_order->>'intended_date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RAISE EXCEPTION 'Explicit Free Pass night required' USING ERRCODE = 'FP004';
  END IF;
  night := (p_order->>'intended_date')::date;
  IF night NOT BETWEEN first_night AND first_night + 30 THEN
    RAISE EXCEPTION 'Invalid Free Pass night' USING ERRCODE = 'FP004';
  END IF;
  IF coalesce(document_key, '') = '' THEN
    RAISE EXCEPTION 'Empty Free Pass document' USING ERRCODE = 'FP005';
  END IF;

  -- Include older/group issues, irrespective of ticket ID or subsequent consumption.
  SELECT coalesce(sum(o.quantity), 0), bool_or(public.free_pass_document_key(o.customer_document) = document_key)
    INTO issued, duplicate_document
    FROM public.orders o
    WHERE o.local_id = club_id AND o.intended_date = night AND o.payment_method = 'free_pass';
  IF duplicate_document THEN
    RAISE EXCEPTION 'Free Pass already issued' USING ERRCODE = 'FP006';
  END IF;
  IF issued >= ticket.free_pass_nightly_limit THEN
    RAISE EXCEPTION 'Free Pass sold out' USING ERRCODE = 'FP007';
  END IF;

  RETURN QUERY INSERT INTO public.orders
    (local_id, quantity, total_amount, currency, status, payment_method, customer_email,
     customer_name, customer_last_name, customer_phone, customer_document, items,
     intended_date, valid_from, valid_to, valid_window_key, is_window_legacy)
  SELECT club_id, 1, 0, coalesce(nullif(p_order->>'currency',''), 'PYG'), 'paid', 'free_pass',
         p_order->>'customer_email', p_order->>'customer_name', p_order->>'customer_last_name',
         p_order->>'customer_phone', p_order->>'customer_document',
         jsonb_build_array(jsonb_build_object('kind', 'ticket', 'ticket_type_id', ticket.id,
           'name', ticket.name, 'price', 0, 'qty', 1, 'description', ticket.description)),
         night, w.valid_from, w.valid_to, w.window_key, false
  FROM public.get_night_window(night) w
  RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.free_pass_document_key(text), public.club_free_pass_night(uuid,date,boolean),
  public.issue_club_free_pass(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.free_pass_document_key(text), public.club_free_pass_night(uuid,date,boolean),
  public.issue_club_free_pass(jsonb) TO service_role;
COMMIT;
