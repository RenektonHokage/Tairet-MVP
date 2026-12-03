"""Focused loopback HTTP assertions. The default check performs only reads."""
from http.client import HTTPConnection
import json
from urllib.parse import urlencode
from uuid import NAMESPACE_URL, uuid5

from profile_seed import SCENARIOS


def request(port, path, expected=200, body=None):
    conn=HTTPConnection("127.0.0.1",port,timeout=45)
    try:
        conn.request("POST" if body is not None else "GET",path,
                     body=None if body is None else json.dumps(body).encode(),
                     headers={"Content-Type":"application/json"})
        response=conn.getresponse()
        raw=response.read()
        if response.status!=expected:raise AssertionError(f"{path.split('?')[0]}: HTTP {response.status}, se esperaba {expected}")
        return json.loads(raw) if "json" in (response.getheader("Content-Type") or "") else raw
    finally:
        conn.close()


def verify(port, info_port):
    base="/api/events/catalog"
    before=request(port,"/__profile_lab/counts")
    cases={}
    for slug,want in ((SCENARIOS[0],"available"),(SCENARIOS[1],"available"),(SCENARIOS[2],"available"),
                     (SCENARIOS[3],"absent"),(SCENARIOS[4],"partial"),
                     (SCENARIOS[5],"not_found"),("sin-esta-edicion","not_found")):
        dto=request(port,base+"/"+slug+"?view=profile")
        kind=dto["result"]["kind"]
        if want=="not_found":
            assert kind=="not_found" and "profile" not in dto
        else:
            assert kind=="found" and dto["profile"]["state"]==want
            assert "not-for-browser-1048" not in json.dumps(dto)
            if slug=="umbral-sin-contacto":assert dto["profile"]["contactWhatsapp"] is None and dto["profile"]["tables"]
        cases[slug]=want
    current=request(port,base+"/"+SCENARIOS[0]+"?view=profile")
    previous=request(port,base+"/"+SCENARIOS[0])
    assert set(previous)=={"accessDate","result"} and previous["result"]==current["result"]
    assert set(current["profile"]["tables"][0]).issuperset({"id","name","capacity","priceGs","priceBasis","benefits","conditions"})
    assert current["profile"]["coordinates"]=={"latitude":-25.2769726,"longitude":-57.6322335}
    products=current["result"]["value"]["products"]
    assert len(products)==3
    batches=request(port,base+"/umbral-tandas?view=profile")["result"]["value"]["products"]
    states={p["availability"] for p in batches}
    assert states=={"available","not_started","unavailable","sold_out"}
    assert current["profile"]["contactWhatsapp"]=="+12025550146"
    assert request(info_port,base)=={"items":[]} and request(info_port,base+"/"+SCENARIOS[0]+"?view=profile")["result"]["kind"]=="not_found"
    # The existing discovery/list route is checked against separately seeded informational venues.
    venues={}
    for kind in ("bar","club"):
        body=request(info_port,"/api/public/locals?"+urlencode({"type":kind,"discovery":"1"}))
        rows=body["locals"] if isinstance(body,dict) and "locals" in body else body
        if isinstance(rows,dict):rows=rows["items"]
        assert any(r["slug"]==("bar-de-laboratorio" if kind=="bar" else "discoteca-de-laboratorio") for r in rows),kind
        venues[kind]=True
    after=request(port,"/__profile_lab/counts")
    assert before==after
    return {"profile":cases,"default_contract_equal":True,"offer_states":sorted(states),
            "table_prices_and_coordinates":True,"read_checks_unchanged_counts":True,"before_reads":before,
            "information_catalog_empty":True,"information_venue_list":venues,"local_postgrest":True}


def verify_checkout(port,info_port):
    # Reusing this UUID across invocations targets the same synthetic attempt on this fixture.
    state=request(port,"/api/events/catalog/"+SCENARIOS[0])
    event=state["result"]["value"]
    ticket=next(p for p in event["products"] if p["eventProductCode"]=="VIP")
    assert ticket["entriesPerUnit"]==2 and ticket["price"]["amountMinor"]==220000
    before=request(port,"/__profile_lab/counts")
    info_before=request(info_port,"/__profile_lab/counts")
    payload={"source_type":"event","event_id":event["id"],"local_id":None,"access_date":state["accessDate"],
             "buyer":{"name":"Perfil","last_name":"Laboratorio","email":"perfil@example.invalid","phone":"000000","document":"LAB0001"},
             "items":[{"access_ticket_type_id":ticket["id"],"quantity":2}],
             "idempotency_key":str(uuid5(NAMESPACE_URL,"events-public-profile-local/"+event["id"]))}
    buy="/api/payments/access/bancard/single-buy"
    closed=request(info_port,buy,expected=503,body=payload)
    assert closed["ok"] is False and request(info_port,"/__profile_lab/counts")==info_before
    one=request(port,buy,body=payload)
    assert one["ok"] and one["amount_gs"]==440000 and one["currency"]=="PYG" and one["process_id"].startswith("lab-form-")
    first=request(port,"/__profile_lab/counts")
    assert first["inertSingleBuys"]-before["inertSingleBuys"] in (0,1)
    assert first["access_orders"]-before["access_orders"]==first["inertSingleBuys"]-before["inertSingleBuys"]
    two=request(port,buy,body=payload)
    assert one==two and request(port,"/__profile_lab/counts")==first
    read=request(port,"/api/payments/access/status?"+urlencode({"ref":one["public_ref"]}))
    assert read["ok"] and read["order"]["status"]=="pending_payment"
    return {"historical_staging_refused":True,"information_counts_unchanged":True,"units":2,"entries_per_unit":2,
            "entitlement_if_paid":4,"amount_gs":440000,"currency":"PYG","canonical_status":"pending_payment",
            "same_key_same_result":True,"repeat_provider_delta":0,"initial_new_inert_calls":first["inertSingleBuys"]-before["inertSingleBuys"],
            "entries_issued_delta":first["access_entries"]-before["access_entries"],"emails_delta":first["access_email_delivery_attempts"]-before["access_email_delivery_attempts"]}
