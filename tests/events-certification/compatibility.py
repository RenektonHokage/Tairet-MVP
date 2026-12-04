from hashlib import md5
import json
from cases import CONFIRM, http

def compatibility(db, secret):
    # Reuse the accepted synthetic Local receipt, including the historical diagnostics.
    from rehearse import seed_commercial
    from financial_adoption_cases import snapshot
    import hashlib
    rows=db.query("""SELECT p.callback_payload::text,p.request_payload->>'environment' FROM public.payment_attempts p
        JOIN public.access_orders o ON p.order_id=o.id WHERE o.source_type='local' AND o.status='paid'
        AND p.status='approved' AND p.last_error IS NOT NULL AND p.manual_review_reason IS NOT NULL""")
    assert len(rows)==1 and rows[0][1] is None
    op=json.loads(rows[0][0])
    op["token"]=md5((secret+op["shop_process_id"]+"confirm"+op["amount"]+op["currency"]).encode(),
                    usedforsecurity=False).hexdigest()
    before=snapshot(db)
    assert http(CONFIRM,{"operation":op})[:2]==(200,{"status":"success"})
    assert snapshot(db)==before
    db.query("BEGIN")
    try:
        seed_commercial(db,early=True)
        h=hashlib.sha256(b"fixture-merchant-commercial").hexdigest()
        cb=json.dumps({"shop_process_id":"750000001","amount":"11000.00","currency":"PYG","response":"S","response_code":"00",
                       "authorization_number":"LAB-A-C","ticket_number":"LAB-T-C"})
        db.query("SET LOCAL ROLE service_role")
        outcome=json.loads(db.query("SELECT public.process_bound_access_bancard_callback('production','"+h+"','"+cb+"',false)")[0][0])
        assert outcome["status"]=="manual_review"
    finally:
        db.query("ROLLBACK")
    assert snapshot(db)==before
    return {"local_staging_original_replay":200,"original_local_environment_null":True,"historical_fingerprint_unchanged":True,
            "production_early_callback":"manual_review","production_fixture_rolled_back":True}
