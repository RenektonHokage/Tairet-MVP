-- Additional synthetic legacy idempotency classes. No order or provider operation for failed keys.
DO $cache$
DECLARE p record; n integer:=0; result jsonb;
BEGIN
  IF current_setting('cluster_name')<>'events_transition_046bb7c519' OR current_database() NOT LIKE 'ev15_%' THEN
    RAISE EXCEPTION 'Only in the isolated transition laboratory';
  END IF;
  FOR p IN SELECT a.*,o.public_ref,o.expires_at order_expiry FROM public.payment_attempts a
           JOIN public.access_orders o ON o.id=a.order_id WHERE a.provider_attempt_ref LIKE '7400000%' ORDER BY a.provider_attempt_ref
  LOOP
    n:=n+1;
    result:=jsonb_build_object('ok',true,'public_ref',p.public_ref,'expires_at',p.order_expiry,'amount_gs',p.amount_gs,
      'currency',p.currency,'provider_amount_text',p.provider_amount_text,'provider','bancard','provider_operation','single_buy',
      'shop_process_id',p.provider_attempt_ref,'process_id','fixture-process-'||n,
      'iframe',jsonb_build_object('public_key','fixture-merchant-legacy','process_id','fixture-process-'||n));
    INSERT INTO public.access_checkout_idempotency_keys
      (provider,provider_operation,idempotency_key,request_hash,status,order_id,payment_attempt_id,response_payload,expires_at,completed_at)
      VALUES('bancard','single_buy','synthetic-legacy-key-'||n,current_setting('ev15.fixture_request_hash'),'succeeded',p.order_id,p.id,result,now()+interval '1 day',now());
  END LOOP;
  IF n<>12 THEN RAISE EXCEPTION 'Expected 12 legacy dispatches'; END IF;
  FOR n IN 1..5 LOOP
    INSERT INTO public.access_checkout_idempotency_keys
      (provider,provider_operation,idempotency_key,request_hash,status,error_payload,last_error,expires_at,failed_at)
      VALUES('bancard','single_buy','synthetic-failed-key-'||n,repeat('c',64),'failed',
        '{"ok":false,"error":{"code":"checkout_failed","message":"Synthetic checkout failed"}}','synthetic',now()+interval '1 day',now());
  END LOOP;
END
$cache$;
