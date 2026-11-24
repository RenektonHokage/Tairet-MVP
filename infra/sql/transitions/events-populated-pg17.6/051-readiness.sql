-- Payment-evidence subset of the existing 051 adoption gate. Other catalog and data checks still apply.
DO $adoption$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.access_orders o WHERE o.status='paid'
      AND ((SELECT count(*) FROM public.payment_attempts p WHERE p.order_id=o.id AND p.status='approved')<>1
        OR EXISTS (SELECT 1 FROM public.payment_attempts p WHERE p.order_id=o.id AND p.status='approved'
          AND (o.source_type<>'local' OR o.payment_required IS NOT TRUE OR p.provider<>'bancard'
            OR p.provider_operation<>'single_buy' OR p.provider_response_code IS DISTINCT FROM '00'
            OR p.confirmed_at IS NULL OR NOT isfinite(p.confirmed_at) OR nullif(btrim(p.provider_attempt_ref),'') IS NULL
            OR p.last_error IS NOT NULL OR p.manual_review_reason IS NOT NULL)))
  ) THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Migration 051 historical approved predecessor is ineligible'; END IF;
END
$adoption$;
