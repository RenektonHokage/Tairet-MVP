-- Synthetic predecessor only. Execute solely on the loopback rehearsal database.
-- No providers. Historical markers model observed classes without assigning their cause.
DO $seed$
DECLARE
  place uuid := '00000000-0000-4000-9000-000000000001';
  ticket uuid := '00000000-0000-4000-9000-000000000002';
  op uuid; attempt uuid; ref text; obs jsonb; outcome jsonb; n integer;
  amount text := '7000.00'; access_day date := current_date - 3;
BEGIN
  IF current_setting('cluster_name') <> 'events_transition_046bb7c519' OR current_database() NOT LIKE 'ev15_%'
    OR EXISTS(SELECT 1 FROM public.access_orders) THEN RAISE EXCEPTION 'Synthetic empty predecessor required'; END IF;
  INSERT INTO public.locals(id,name,slug,type,panel_handle)
    VALUES(place,'Synthetic test venue','transition-fixture','club','synthetic-transition-panel');
  INSERT INTO public.access_ticket_types(id,source_type,local_id,name,price_gs,payment_kind,entries_per_unit)
    VALUES(ticket,'local',place,'Synthetic Local pass',7000,'paid',1);
  INSERT INTO public.access_stock_limits(access_ticket_type_id,source_type,local_id,access_date,stock_mode,capacity)
    VALUES(ticket,'local',place,access_day,'limited',30);
  FOR n IN 1..12 LOOP
    outcome:=public.create_access_paid_checkout('local',place,NULL,access_day,
      '{"name":"Local","last_name":"Fixture","email":"fixture@example.invalid","phone":"000000","document":"SYNTHETIC"}',
      jsonb_build_array(jsonb_build_object('access_ticket_type_id',ticket,'quantity',1)),'bancard','single_buy',600);
    IF (outcome->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Synthetic checkout %',outcome->'error'; END IF;
    op:=(outcome->>'order_id')::uuid;attempt:=(outcome->>'payment_attempt_id')::uuid;
    IF op IS NULL OR attempt IS NULL THEN RAISE EXCEPTION 'Missing structured checkout identity'; END IF;
    ref:=(740000000+n)::text;
    UPDATE public.payment_attempts SET provider_attempt_ref=ref,status='provider_ready', initiated_at=now()-interval '4 days',
      provider_ready_at=now()-interval '3 days',request_payload=jsonb_build_object(
      'endpoint','https://vpos.infonet.com.py:8888/vpos/api/0.3/single_buy','payload',jsonb_build_object(
      'public_key','fixture-merchant-legacy','operation',jsonb_build_object('shop_process_id',ref,'amount',amount,'currency','PYG')))
      WHERE id=attempt;
    IF n<=10 THEN
      obs:=jsonb_build_object('shop_process_id',ref,'amount',amount,'currency','PYG','response','S','response_code','00',
        'response_details','synthetic','response_description','synthetic','authorization_number','LAB-A-'||n,'ticket_number','LAB-T-'||n);
      outcome:=public.confirm_bancard_access_payment(ref,amount,'PYG','S','00','synthetic','synthetic','LAB-A-'||n,'LAB-T-'||n,obs);
      IF outcome->>'status' IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'Synthetic confirm did not approve (% / %)',outcome->>'status',outcome->'error'; END IF;
      outcome:=public.issue_access_entries_for_paid_order(op,attempt);
      IF outcome->>'ok' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Synthetic emission failed %',outcome->'error'; END IF;
      IF n<=9 THEN UPDATE public.access_entries SET email_status='sent',email_sent_at=clock_timestamp() WHERE order_id=op; END IF;
      IF n<=6 OR n=10 THEN
        UPDATE public.access_entries SET checkin_status='used',used_at=clock_timestamp(),used_by=place WHERE order_id=op;
      END IF;
      IF n=1 AND coalesce(current_setting('ev15.fixture_variant',true),'observed') <> 'independent_clean_control' THEN
        UPDATE public.payment_attempts SET last_error='synthetic_previous_diagnostic',
          manual_review_reason='Synthetic unresolved historical review' WHERE id=attempt;
      END IF;
    ELSE
      -- Age only this synthetic fixture before freezing its original image.
      UPDATE public.access_orders SET created_at=now()-interval '4 days',expires_at=now()-interval '1 day' WHERE id=op;
      UPDATE public.payment_attempts SET created_at=now()-interval '4 days',expires_at=now()-interval '1 day' WHERE id=attempt;
      UPDATE public.access_stock_reservations SET created_at=now()-interval '4 days',expires_at=now()-interval '1 day' WHERE order_id=op;
    END IF;
  END LOOP;
END
$seed$;
