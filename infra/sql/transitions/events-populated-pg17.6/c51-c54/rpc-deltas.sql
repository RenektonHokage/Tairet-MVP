-- confirm_bancard_access_payment
SELECT pg_temp.events_extend_rpc('public.confirm_bancard_access_payment(text,text,text,text,text,text,text,text,text,jsonb)',$anchor$  -- Only the legacy late-callback tuple may leave manual_review automatically.$anchor$,$guard$  if exists(select from access_transition_history.terminal_receipts where order_id=v_order.id)
     or exists(select from access_transition_history.email_holds where order_id=v_order.id) then
    if v_attempt.status is distinct from 'approved'
       or v_order.status is distinct from 'paid' or v_reservation_count=0
       or v_reservation_consumed_count is distinct from v_reservation_count
       or row(p_shop_process_id,p_amount,p_currency,p_response,p_response_code,p_ticket_number,p_authorization_number,
              p_response_details,p_response_description)
       is distinct from row(p_callback_payload->>'shop_process_id',p_callback_payload->>'amount',
         p_callback_payload->>'currency',p_callback_payload->>'response',p_callback_payload->>'response_code',
         p_callback_payload->>'ticket_number',p_callback_payload->>'authorization_number',
         p_callback_payload->>'response_details',p_callback_payload->>'response_description')
       or not access_transition_history.compatible_observation(v_order.id,v_attempt.id,p_callback_payload) then
      raise exception using errcode='55000',message='Incompatible observation for historical paid receipt';
    end if;
    -- The original bank ticket and the separately stored transaction ID are both frozen.
    -- Only the proven replay can reach the existing, read-only paid terminal return below.
    -- Clear only the transient comparison result; neither diagnostic in the attempt is written.
    if v_error_code = 'provider_transaction_mismatch'
       and v_ticket_number=btrim(v_attempt.callback_payload->>'ticket_number') then
      v_error_code := null;
    end if;
    if v_error_code is not null then
      raise exception using errcode='55000',message='Incompatible observation for historical paid receipt';
    end if;
  end if;
$guard$);

-- read_access_bancard_callback_state
SELECT pg_temp.events_extend_rpc('public.read_access_bancard_callback_state(text,jsonb)',$anchor$ if v_p.callback_payload is not distinct from p_frozen_callback then$anchor$,$guard$ if exists(select from access_transition_history.terminal_receipts where order_id=v_o.id)
    or exists(select from access_transition_history.email_holds where order_id=v_o.id) then
  if access_transition_history.compatible_observation(v_o.id,v_p.id,p_frozen_callback) then
   return v_result||jsonb_build_object('status','MATCHING_CURRENT_TERMINAL_STATE');end if;
  return v_result;
 end if;
$guard$);

-- reconcile_access_order_fulfillment
SELECT pg_temp.events_extend_rpc('public.reconcile_access_order_fulfillment(uuid,uuid,uuid,bigint)',$anchor$  begin
    if(v_gate_authorization_found and($anchor$,$guard$  if access_transition_history.delivery_closed(v_order.id) then
    v_core:=access_transition_history.issued_receipt(v_order.id,p_payment_attempt_id);
    if v_core is not null then return v_core;end if;
    return jsonb_build_object('ok',false,'order_id',v_order.id,'payment_attempt_id',p_payment_attempt_id,
      'public_ref',v_order.public_ref,'error',jsonb_build_object('code','issuance_ineligible','message','Issuance is ineligible'));
  end if;
$guard$);

-- claim_access_fulfillment_batch
SELECT pg_temp.events_extend_rpc('public.claim_access_fulfillment_batch(uuid,integer,integer)',$anchor$    v_parent_ids:=pg_catalog.array_append(v_parent_ids,v_parent.id);$anchor$,$guard$    if access_transition_history.delivery_closed(v_parent.id) then continue;end if;
$guard$);

-- access_order_current_eligibility
SELECT pg_temp.events_extend_rpc('public.access_order_current_eligibility(uuid,text)',$anchor$ if v_has_auth and v_a.fulfillment_authorization_kind in('MANUAL_TRANSFER_CONFIRMED','COURTESY_AUTHORIZED') then$anchor$,$guard$ if exists(select from access_transition_history.terminal_receipts where order_id=p_order_id)
 then
  return v_result||jsonb_build_object('code','payment_ineligible');
 end if;
 if p_phase in('REPAIR','CLAIM_EMAIL','ADMIT_EMAIL') and access_transition_history.delivery_closed(p_order_id) then
  return v_result||jsonb_build_object('code','issuance_ineligible');
 end if;
$guard$);

-- claim_access_email_delivery
SELECT pg_temp.events_extend_rpc('public.claim_access_email_delivery(uuid,uuid,bigint,uuid[],text,text,text)',$anchor$  select * into v_m053_a from public.access_order_fulfillment_authorizations where order_id=v_order.id$anchor$,$guard$  if access_transition_history.delivery_closed(v_order.id) then
    return jsonb_build_object('ok',false,'contract_version',2,'status','ERROR','context','AUTHORIZATION',
       'order_id',v_order.id,'authorization_id',v_order.fulfillment_authorization_id,'retryable',false,
       'error',jsonb_build_object('code','issuance_ineligible','message','Issuance is ineligible'));
  end if;
$guard$);

-- admit_access_email_delivery
SELECT pg_temp.events_extend_rpc('public.admit_access_email_delivery(uuid,uuid,uuid,integer,integer,uuid,bigint,text,text)',$anchor$  perform 1 from public.payment_attempts where order_id=p_order_id order by id for update;$anchor$,$guard$  if access_transition_history.delivery_closed(v_o.id) then
    return jsonb_build_object('ok',false,'contract_version',2,'status','ERROR','context','AUTHORIZATION',
       'order_id',v_o.id,'authorization_id',v_o.fulfillment_authorization_id,'retryable',false,
       'error',jsonb_build_object('code','issuance_ineligible','message','Issuance is ineligible'));
  end if;
$guard$);
