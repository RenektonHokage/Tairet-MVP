"""Organizer activity, using the immutable first use and the existing delivery receipts."""
import json
from pathlib import Path
from uuid import uuid4

from panel_fixtures import new_event, purchase, literal, encoded
from loopback_pg import DatabaseError
from resend_cases import expect_worker


def run(cluster, name):
    with cluster.connect(name,"postgres") as db:
        edition = new_event(db)
        other = new_event(db)
        order = purchase(db,edition,[1])
        pending = purchase(db,edition,[1],paid=False,issued=False)
        db.query("UPDATE public.event_panel_users SET display_name='Ángela de Puerta' WHERE event_id="+literal(edition["eventId"])+" AND auth_user_id="+literal(edition["staffId"]))
        expect_worker(cluster,name,1,attachment_counts=[2])
        def rpc(actor,role,filters=None,page=1,size=60):
            return json.loads(db.query("SELECT public.read_events_organizer_activity("+",".join([
                literal(edition["eventId"]),literal(actor),literal(role),encoded(filters or {}),str(page),str(size)])+")")[0][0])
        def rejected(actor,role,filters,state):
            try: rpc(actor,role,filters)
            except DatabaseError as error: assert error.state==state,(state,error.state)
            else: raise AssertionError("Unexpected permission on activity")
        db.query("SET ROLE service_role")
        try:
            assert rpc(edition["ownerId"],"owner",{"category":"sale"})["pagination"]["total"]==1
            assert rpc(edition["ownerId"],"owner",{"search":pending["publicRef"]})["pagination"]["total"]==0
            assert rpc(edition["staffId"],"staff",{"category":"gate"})["pagination"]["total"]==0
            rejected(edition["staffId"],"owner",{}, "42501")
            rejected(other["ownerId"],"owner",{}, "42501")
            rejected(edition["staffId"],"staff",{"category":"delivery"},"42501")
            rejected(edition["ownerId"],"owner",{"action":"SYSTEM_PAYMENT_REVIEW_OPENED"},"42501")
            rejected(edition["ownerId"],"owner",{"from":"2026-02-31"},"22023")
            request_id=str(uuid4())
            command="SELECT public.request_access_event_email_resend("+",".join(map(literal,[edition["eventId"],edition["ownerId"],order["orderId"],request_id]))+")"
            assert json.loads(db.query(command)[0][0])["status"]=="requested"
            assert json.loads(db.query(command)[0][0])["status"]=="requested"
            request=rpc(edition["ownerId"],"owner",{"action":"EMAIL_RESEND_REQUESTED"})
            assert request["pagination"]["total"]==1 and request["items"][0]["message"]=="Reenvío solicitado"
            receipts=rpc(edition["ownerId"],"owner",{"category":"delivery"})
            assert "Envío aceptado por el proveedor" in [r["message"] for r in receipts["items"]]
            scan="SELECT public.check_in_access_event_manually("+",".join(map(literal,[edition["eventId"],edition["staffId"],order["entryIds"][0]]))+")"
            first,duplicate=[json.loads(db.query(scan)[0][0]) for _ in range(2)]
            assert first["result"]["outcome"]=="checked_in" and duplicate["result"]["outcome"]=="already_used"
            rows=rpc(edition["staffId"],"staff",{"category":"gate","search":"a\u0301ngela"})
            assert rows["pagination"]["total"]==1 and set(rows["filters"]["categories"])=={"issuance","gate"}
            gate=rows["items"][0]
            assert gate["method"]=="manual" and gate["entryId"]==order["entryIds"][0] and gate["actor"]["nameSource"]=="current_membership"
            assert gate["publicRef"]==order["publicRef"] and gate["metadata"]=={}
            assert first["result"]["checkedInAt"]==duplicate["result"]["checkedInAt"]
            event_day=edition["accessDate"]
            assert rpc(edition["staffId"],"staff",{"category":"gate","from":event_day,"to":event_day})["pagination"]["total"]==1
            assert rpc(edition["staffId"],"staff",{"category":"gate","from":"2099-01-01"})["pagination"]["total"]==0
            a,b=(rpc(edition["ownerId"],"owner",{},n,1) for n in (1,2))
            assert a["pagination"]["total"]==b["pagination"]["total"]>2 and a["items"][0]["id"]!=b["items"][0]["id"]
            staff=rpc(edition["staffId"],"staff")
            assert all(r["category"] in ("issuance","gate") for r in staff["items"])
            assert all(k not in json.dumps(staff) for k in ("@example.invalid","001234","checkin_token","provider_transaction","buyer_email"))
        finally: db.query("RESET ROLE")
        sig="public.read_events_organizer_activity(uuid,uuid,text,jsonb,integer,integer)"
        for role in ("anon","authenticated"):
            assert db.query("SELECT has_function_privilege("+literal(role)+","+literal(sig)+",'EXECUTE')")==[["f"]]
    return {"recognized_sale":1,"pending_hidden":True,"first_use":1,"duplicate_additional":0,
            "resend_activity_on_replay":1,"provider_acceptance_observed_with_inert_provider":True,
            "effective_roles_and_filtered_counts":True,"current_operator_and_local_dates":True,"direct_client_grants":0}
