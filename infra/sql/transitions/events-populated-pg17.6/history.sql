-- Read-only operational census. A zero count does not attest that old API calls are drained.
WITH local_paid AS (
  SELECT o.id,
    (SELECT count(*) FROM public.payment_attempts p WHERE p.order_id=o.id AND p.status='approved') AS approved,
    (SELECT count(*) FROM public.payment_attempts p WHERE p.order_id=o.id AND p.status='approved'
      AND p.provider='bancard' AND p.provider_operation='single_buy' AND p.provider_response_code='00'
      AND p.confirmed_at IS NOT NULL AND isfinite(p.confirmed_at) AND nullif(btrim(p.provider_attempt_ref),'') IS NOT NULL
      AND p.last_error IS NULL AND p.manual_review_reason IS NULL) AS eligible_payment,
    (SELECT bool_and(e.email_status='sent' AND e.email_sent_at IS NOT NULL) FROM public.access_entries e WHERE e.order_id=o.id) AS sent,
    EXISTS(SELECT 1 FROM public.access_entries e WHERE e.order_id=o.id AND e.checkin_status='used' AND e.email_status='not_sent') AS used_without_mail
  FROM public.access_orders o WHERE o.source_type='local' AND o.status='paid'
)
SELECT (SELECT count(*) FROM local_paid) AS paid_local,
 (SELECT count(*) FROM local_paid WHERE approved<>1 OR eligible_payment<>1) AS paid_ineligible_for_051_payment_predicate,
 (SELECT count(*) FROM local_paid WHERE sent) AS sent_local,
 (SELECT count(*) FROM local_paid WHERE used_without_mail) AS used_local_mail_requires_disposition,
 (SELECT count(*) FROM public.access_entries WHERE email_status NOT IN('sent','not_sent')
     OR (email_status='sent') IS DISTINCT FROM (email_sent_at IS NOT NULL)) AS unresolved_legacy_delivery_markers,
 (SELECT count(*) FROM public.access_orders o JOIN public.payment_attempts p ON p.order_id=o.id
  WHERE o.source_type='local' AND o.status='pending_payment' AND p.status='provider_ready'
    AND p.request_payload->>'endpoint'='https://vpos.infonet.com.py:8888/vpos/api/0.3/single_buy'
    AND o.expires_at < statement_timestamp() AND p.expires_at < statement_timestamp()
    AND EXISTS(SELECT 1 FROM public.access_stock_reservations r WHERE r.order_id=o.id AND r.status='reserved' AND r.expires_at < statement_timestamp())) AS expired_local_pending_staging;
