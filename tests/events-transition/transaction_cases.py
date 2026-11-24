"""Lock, binding, permission and in-flight cases on cloned synthetic post-contract data."""
from hashlib import sha256
import json
from loopback_pg import DatabaseError


def assert_error(db,sql,code):
    try:
        db.query(sql)
    except DatabaseError as exc:
        assert exc.state==code,(exc.state,str(exc))
        return
    raise AssertionError("Expected "+code)


def check_locked_dispatch(cluster,clone,evidence):
    clone(cluster,"ev15_lockproof","ev15_contract")
    merchant=sha256(b"fixture-merchant-legacy").hexdigest()
    with cluster.connect("ev15_lockproof") as owner,cluster.connect("ev15_lockproof") as verifier:
        auth=owner.query("SELECT p.proname,p.prosecdef,has_function_privilege('service_role',p.oid,'EXECUTE'),"
                         "has_function_privilege('anon',p.oid,'EXECUTE'),has_function_privilege('authenticated',p.oid,'EXECUTE') "
                         "FROM pg_proc p WHERE p.proname IN ('process_bound_access_bancard_callback','access_bancard_dispatch_matches') ORDER BY 1")
        assert len(auth)==2 and all(x[1:]==["f","t","f","f"] for x in auth),auth
        verifier.query("SET ROLE service_role")
        payload=json.dumps({"shop_process_id":"740000012","amount":"7000.00","currency":"PYG","response":"S","response_code":"00"})
        def bound(body,readback):
            return ("SELECT public.process_bound_access_bancard_callback('staging','"+merchant+"','"+body+
                    "'::jsonb,"+("true" if readback else "false")+")")
        verifier.query("BEGIN")
        state=json.loads(verifier.query(bound(payload,True))[0][0])
        assert state["status"]=="UNPROVEN",state["status"]
        owner.query("SET lock_timeout='200ms'")
        change=("UPDATE public.payment_attempts SET request_payload=jsonb_set(request_payload,'{payload,public_key}',"
                "'\"synthetic-other-merchant\"'::jsonb) WHERE provider_attempt_ref='740000012'")
        assert_error(owner,change,"55P03")
        verifier.query("COMMIT")
        owner.query(change)
        assert_error(verifier,bound(payload,False),"55000")
        assert_error(verifier,bound(payload,True),"55000")
        unchanged=owner.query("SELECT o.status,p.status,r.status FROM public.payment_attempts p JOIN public.access_orders o ON o.id=p.order_id "
                              "JOIN public.access_stock_reservations r ON r.order_id=o.id WHERE p.provider_attempt_ref='740000012'")[0]
        assert unchanged==["pending_payment","provider_ready","reserved"]
        missing=payload.replace("740000012","759999999")
        assert json.loads(verifier.query(bound(missing,True))[0][0])["status"]=="NOT_FOUND"
        assert json.loads(verifier.query(bound(missing,False))[0][0])["error"]["code"]=="payment_attempt_not_found"
        verifier.query("RESET ROLE;SET ROLE anon")
        assert_error(verifier,bound(missing,False),"42501")
        verifier.query("RESET ROLE;SET ROLE authenticated")
        assert_error(verifier,bound(missing,True),"42501")
        evidence["binding_transaction"]={"grants":auth,"concurrent_original_dispatch_edit":"55P03 under O/P locks",
            "changed_merchant_before_confirm_and_readback":"55000; original pending, ready and reserved statuses survive",
            "absent_subject":"historical NOT_FOUND and payment_attempt_not_found envelopes","direct_client_denials":2}


def check_outgoing_email(cluster,clone,evidence):
    # Separate hypothetical in-flight delivery, with a new unused entry in a disposable copy.
    clone(cluster,"ev15_mailflight","ev15_pre")
    with cluster.connect("ev15_mailflight","postgres") as db,cluster.connect("ev15_mailflight","postgres") as old:
        q="""DO $s$ DECLARE c jsonb; o uuid; p uuid; r jsonb; BEGIN
          c:=public.create_access_paid_checkout('local','00000000-0000-4000-9000-000000000001',NULL,current_date-3,
            '{"name":"Synthetic","last_name":"Inflight","email":"fixture@example.invalid","phone":"000000","document":"TEST"}',
            '[{"access_ticket_type_id":"00000000-0000-4000-9000-000000000002","quantity":1}]','bancard','single_buy',600);
          o:=(c->>'order_id')::uuid;p:=(c->>'payment_attempt_id')::uuid;
          UPDATE public.payment_attempts SET provider_attempt_ref='740000099',status='provider_ready' WHERE id=p;
          r:=public.confirm_bancard_access_payment('740000099','7000.00','PYG','S','00',NULL,NULL,'LAB-A-99','LAB-T-99',
            '{"shop_process_id":"740000099","amount":"7000.00","currency":"PYG","response":"S","response_code":"00"}');
          IF r->>'status' IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'Synthetic old payment failed'; END IF;
          r:=public.issue_access_entries_for_paid_order(o,p);
          IF r->>'ok' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Synthetic old emission failed'; END IF;
        END $s$;"""
        db.query(q)
        subject="(SELECT order_id FROM public.payment_attempts WHERE provider_attempt_ref='740000099')"
        old.query("BEGIN;UPDATE public.access_entries SET email_status='failed' WHERE order_id="+subject+" AND email_status='not_sent'")
        old.query("COMMIT")
        from rehearse import prefix_bytes,qualified_failure
        before=qualified_failure(db,prefix_bytes(),"55000","Unsettled legacy email")
        # Only a witnessed successful settlement of that *same* in-flight synthetic invocation.
        old.query("UPDATE public.access_entries SET email_status='sent',email_sent_at=clock_timestamp() WHERE order_id="+subject+" AND email_status='failed'")
        db.query(prefix_bytes())
        state=db.query("SELECT email_status,email_provider_message_id IS NULL,"
                       "(SELECT count(*) FROM public.access_email_delivery_attempts) FROM public.access_order_fulfillments WHERE order_id="+subject)
        assert state==[["sent","t","0"]]
        evidence["outgoing_email_settlement"]={"committed_old_claim_without_provider_ack":before,"known_old_settlement_adopted":True,
            "durable_attempts":0,"provider_calls":0,"mode":"separate 13-order synthetic control"}
