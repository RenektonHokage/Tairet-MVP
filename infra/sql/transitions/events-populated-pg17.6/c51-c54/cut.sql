-- The approved classes are disjoint. Lock the original rows before classifying any obligation.
-- This transaction inherits the application locks of the accepted prefix.
LOCK TABLE public.access_order_fulfillments, public.access_email_delivery_attempts IN SHARE ROW EXCLUSIVE MODE;
CREATE TEMP TABLE events_adoption_cut ON COMMIT DROP AS
SELECT o.id AS order_id, p.id AS payment_attempt_id, f.email_generation AS generation,
       CASE WHEN p.last_error IS NOT NULL AND p.manual_review_reason IS NOT NULL
            THEN 'financial_receipt' ELSE 'email_hold' END AS disposition
FROM public.access_orders o
JOIN public.payment_attempts p ON p.order_id=o.id AND p.status='approved'
JOIN public.access_order_fulfillments f ON f.order_id=o.id AND f.approved_payment_attempt_id=p.id
WHERE o.source_type='local' AND o.local_id IS NOT NULL AND o.event_id IS NULL
  AND o.status='paid' AND o.payment_required AND p.provider='bancard' AND p.provider_operation='single_buy'
  AND p.provider_response_code='00' AND p.confirmed_at IS NOT NULL AND isfinite(p.confirmed_at)
  AND p.provider_attempt_ref IS NOT NULL
  AND (p.amount_gs,p.currency)=(o.amount_gs,o.currency)
  AND f.issuance_status='complete' AND f.expected_entries=1 AND f.issued_entries=1
  AND f.issuance_review_status='none' AND f.reconcile_lease_epoch=0 AND f.email_preclaim_terminal_request_hash IS NULL AND f.reconcile_lease_token IS NULL AND f.reconcile_lease_expires_at IS NULL
  AND f.email_last_error_code IS NULL AND f.email_last_error_at IS NULL AND f.email_provider_message_id IS NULL
  AND NOT EXISTS (SELECT FROM public.access_email_delivery_attempts d WHERE d.order_id=o.id)
  AND (SELECT count(*) FROM public.access_entries e WHERE e.order_id=o.id)=f.expected_entries
  AND EXISTS(SELECT FROM public.access_entries e WHERE e.order_id=o.id AND e.checkin_status='used' AND e.used_at IS NOT NULL)
  AND NOT EXISTS(SELECT FROM public.access_stock_reservations r WHERE r.order_id=o.id AND r.status<>'consumed')
  AND (
     (p.last_error IS NOT NULL AND p.manual_review_reason IS NOT NULL AND f.email_status='sent' AND f.email_sent_at IS NOT NULL
       AND p.callback_payload->>'response'='S' AND p.callback_payload->>'response_code'='00'
       AND NOT EXISTS(SELECT FROM public.access_entries e WHERE e.order_id=o.id AND
         (e.status<>'issued' OR e.email_status<>'sent' OR e.email_sent_at IS NULL)))
     OR
     (p.last_error IS NULL AND p.manual_review_reason IS NULL AND f.email_status='pending' AND f.email_sent_at IS NULL
       AND NOT EXISTS(SELECT FROM public.access_entries e WHERE e.order_id=o.id AND
          (e.status<>'issued' OR e.email_status<>'not_sent' OR e.email_sent_at IS NOT NULL)))
  );
DO $class$
BEGIN
  IF (SELECT count(*) FROM public.access_orders)<>12 OR
     (SELECT count(*) FROM public.access_orders WHERE source_type='local' AND status='paid')<>10 OR
     (SELECT count(*) FROM public.access_orders WHERE source_type='local' AND status='pending_payment')<>2 OR
     (SELECT count(*) FROM public.access_entries)<>10 OR
     (SELECT count(*) FROM public.access_order_fulfillments WHERE issuance_status='complete'
          AND issued_entries=1 AND expected_entries=1 AND email_status='sent' AND email_sent_at IS NOT NULL)<>9 OR
     (SELECT count(*) FROM pg_temp.events_adoption_cut WHERE disposition='financial_receipt')<>1 OR
     (SELECT count(*) FROM pg_temp.events_adoption_cut WHERE disposition='email_hold')<>1 OR
     (SELECT count(DISTINCT order_id) FROM pg_temp.events_adoption_cut)<>2 THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Observed historical disposition class changed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.access_orders o JOIN public.access_stock_reservations r ON r.order_id=o.id
                 WHERE o.id=(SELECT order_id FROM pg_temp.events_adoption_cut WHERE disposition='financial_receipt') AND r.status='consumed')
     OR EXISTS(SELECT FROM public.access_orders o JOIN public.payment_attempts p ON p.order_id=o.id
        WHERE o.status='paid' AND p.status='approved' AND (p.last_error IS NOT NULL OR p.manual_review_reason IS NOT NULL)
          AND NOT EXISTS(SELECT FROM pg_temp.events_adoption_cut d WHERE (d.order_id,d.payment_attempt_id,d.disposition)=(o.id,p.id,'financial_receipt'))) THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Unclassified historical payment diagnostics';
  END IF;
END;$class$;
