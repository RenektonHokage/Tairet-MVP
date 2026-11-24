-- Synthetic commercial dispatch on a separate, contract-complete control database.
-- Record a request locally. No HTTP or provider result is used to create this fixture.
DO $commercial$
DECLARE
  edition uuid:='00000000-0000-4000-9000-000000000030';
  ticket uuid:='00000000-0000-4000-9000-000000000031';
  result jsonb; ident uuid; attempt uuid; op uuid; dispatch uuid:=gen_random_uuid();
  subject text:='transition-control-commercial'; req_hash text:=current_setting('ev15.commercial_cache_hash');
  ref text:='750000001'; day_of_event date:=(clock_timestamp() AT TIME ZONE 'America/Asuncion')::date+1;
  buyer jsonb:='{"name":"Synthetic","last_name":"Subject","email":"fixture@example.invalid","phone":"000000","document":"TEST"}';
BEGIN
  IF current_setting('cluster_name')<>'events_transition_046bb7c519' OR current_database() NOT LIKE 'ev15_%' THEN
    RAISE EXCEPTION 'Only in the isolated transition laboratory';
  END IF;
  INSERT INTO public.events(id,title,slug,starts_at,ends_at,checkin_valid_from,checkin_valid_to,timezone,location_name,organizer_name,status)
    VALUES(edition,'Synthetic Event','transition-commercial',day_of_event+time '20:00' AT TIME ZONE 'America/Asuncion',
      (day_of_event+1)+time '01:00' AT TIME ZONE 'America/Asuncion',day_of_event+time '18:00' AT TIME ZONE 'America/Asuncion',
      (day_of_event+1)+time '02:00' AT TIME ZONE 'America/Asuncion','America/Asuncion','Synthetic Venue','Synthetic Organizer','published');
  INSERT INTO public.access_ticket_types(id,source_type,event_id,name,display_name,price_gs,payment_kind,entries_per_unit,
    active,event_product_code,commercial_batch_code,sales_activation_mode,sales_start_at,sales_end_at)
    VALUES(ticket,'event',edition,'Synthetic commercial ticket','Synthetic commercial ticket',11000,'paid',2,
      true,'SYNTHETIC_PRODUCT','SYNTHETIC_BATCH','scheduled_window',now()-interval '1 hour',now()+interval '4 hours');
  INSERT INTO public.access_stock_limits(access_ticket_type_id,source_type,event_id,access_date,stock_mode,capacity)
    VALUES(ticket,'event',edition,day_of_event,'limited',20);
  result:=public.create_access_bancard_checkout(subject,req_hash,'event',NULL,edition,day_of_event,buyer,
    jsonb_build_array(jsonb_build_object('access_ticket_type_id',ticket,'quantity',1)),600);
  IF result->>'status' IS DISTINCT FROM 'CREATED' THEN
    RAISE EXCEPTION 'Fixture checkout precondition (% / %)',result->>'status',result->'error';
  END IF;
  op:=(result->>'order_id')::uuid; attempt:=(result->>'payment_attempt_id')::uuid;ident:=(result->>'checkout_id')::uuid;
  result:=public.prepare_access_bancard_single_buy(op,attempt,ident,dispatch,ref,
    jsonb_build_object('provider','bancard','provider_operation','single_buy','endpoint','https://vpos.infonet.com.py/vpos/api/0.3/single_buy','environment','production',
      'payload',jsonb_build_object('public_key','fixture-merchant-commercial','operation',
        jsonb_build_object('shop_process_id',ref,'amount','11000.00','currency','PYG'))));
  IF result->>'status' IS DISTINCT FROM 'ADMITTED' THEN
    RAISE EXCEPTION 'Fixture dispatch precondition (% / %)',result->>'status',result->'error';
  END IF;
  -- The first dispatch was recorded above. The optional early-callback control stops there.
  IF coalesce(current_setting('ev15.early_callback',true),'no') <> 'yes' THEN
    SELECT jsonb_build_object('status',200,'body',jsonb_build_object('ok',true,'public_ref',o.public_ref,
      'expires_at',o.expires_at,'amount_gs',o.amount_gs,'currency','PYG','provider_amount_text','11000.00',
      'provider','bancard','provider_operation','single_buy','shop_process_id',ref,'process_id','fixture-commercial-process',
      'iframe',jsonb_build_object('public_key','fixture-merchant-commercial','process_id','fixture-commercial-process')))
      INTO STRICT result FROM public.access_orders o WHERE o.id=op;
    result:=public.record_access_bancard_single_buy_result(op,attempt,ident,dispatch,ref,'KNOWN_SUCCESS',200,
      '{"status":"success","process_id":"fixture-commercial-process"}',result);
    IF result->>'status' IS DISTINCT FROM 'RECORDED' THEN
      RAISE EXCEPTION 'Synthetic hosted result not recorded (% / %)',result->>'status',result->'error';
    END IF;
  END IF;
END
$commercial$;
