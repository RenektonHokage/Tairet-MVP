"""Organizer cohort and pure delivery reads, on a disposable native PG17.6 cut."""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4
import json
import sys

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"tests/events-panel"))
from run_postgres import Cluster,prepare,renderer,MIGRATIONS,BASE_SQL_SHA256
from panel_fixtures import new_event,purchase,literal,encoded
from commercial_cases import review_order,rejects
from resend_cases import expect_worker,request
from mail_hold_cases import held_subject,state as held_state


def read(db,event,view,filters=None,*,order=None,actor=None,limit=25,cursor=None):
    args=[literal(event['eventId']),literal(actor or event['ownerId']),literal(view),encoded(filters or {}),str(limit),
          encoded(cursor) if cursor else "null",literal(order) if order else "null"]
    return json.loads(db.query("select public.read_events_organizer_commercial("+",".join(args)+")")[0][0])


def status(db,event,order,uid=None,actor=None):
    values=[literal(event['eventId']),literal(actor or event['ownerId']),literal(order),literal(uid) if uid else 'null']
    raw=db.query("select public.read_event_organizer_resend("+",".join(values)+")")[0][0]
    return json.loads(raw) if raw else None


def run(cluster,name):
    with cluster.connect(name,"postgres") as db:
        spec=[{"name":"General","productCode":"PACK","batchCode":"A","price":5000,"entriesPerUnit":2,"capacity":40},
              {"name":"Individual","productCode":"INDIV","batchCode":"B","price":7000,"entriesPerUnit":1,"capacity":40}]
        event=new_event(db,spec); foreign=new_event(db)
        # The installed administrative hold belongs to Local. Its real identity must never
        # become an Event sale or expose a resend, even through an Owner who knows the UUID.
        held=held_subject(db); held_before=held_state(db,held)
        assert read(db,event,'detail',order=str(held.order))=={'order':None}
        assert status(db,event,str(held.order)) is None
        assert request(db,event,str(held.order),str(uuid4()))['status']=='not_found'
        db.query("update public.access_ticket_types set display_name='General' where id="+literal(event["ticketTypeIds"][1]))
        mixed=purchase(db,event,[1,2]); later=purchase(db,event,[1,0],issued=False); excluded=review_order(db,event)
        pending=purchase(db,event,[1,0],paid=False)
        totals=read(db,event,"sales")["totals"]
        assert totals=={'paidOrders':'2','grossGs':'24000','filteredItemSubtotalGs':'24000','soldUnits':'4','soldAccesses':'6'}
        assert read(db,event,"detail",order=excluded['orderId'])=={'order':None}
        assert read(db,event,"detail",order=pending['orderId'])=={'order':None}
        assert read(db,foreign,"detail",order=mixed['orderId'])=={'order':None}
        assert status(db,foreign,mixed['orderId']) is None and status(db,event,excluded['orderId']) is None
        rejects('42501',lambda:read(db,event,'summary',actor=event['staffId']))
        rejects('42501',lambda:status(db,event,mixed['orderId'],actor=event['staffId']))
        for v in ('summary','sales','export','detail'):
            rejects('22023',lambda:read(db,event,v,{'paymentClass':'approved_review'},order=excluded['orderId'] if v=='detail' else None))
        filtered={'batchCode':'B','dateField':'paidAt'}
        sale=read(db,event,"sales",filtered)['orders'][0]
        assert [sale['orderTotalGs'],sale['filteredSubtotalGs']]==['19000','14000']
        assert len(sale['items'])==1 and 'latestAttemptStatus' not in sale and 'refundStatuses' not in sale
        detail=read(db,event,'detail',filtered,order=mixed['orderId'])['order']
        assert len(detail['items'])==2 and sum(i['matchesFilter'] for i in detail['items'])==1
        assert read(db,event,'export',filtered)['orders']==[sale]
        summary=read(db,event,'summary')
        assert len({r['productCode'] for r in summary['productDaily']})==2 and {r['name'] for r in summary['productDaily']}=={'General'}
        assert summary['attendance']['issued']=='4'
        empty=read(db,event,'summary',{'dateFrom':'2199-01-01'})
        assert empty['metrics']['paidOrders']=='0' and empty['attendance']==summary['attendance'] and empty['availability']==summary['availability']
        assert all(int(v['occupiedUnits'])==int(v['consumedUnits'])+int(v['committedUnits']) for v in summary['availability'])
        assert {v['currentPriceGs'] for v in summary['availability']}=={'5000','7000'} and {v['entriesPerUnit'] for v in summary['availability']}=={'1','2'}
        first=read(db,event,'sales',limit=1)
        assert first['orders'][0]['orderId']==later['orderId'] and 'paidAt' in first['nextCursor']
        second=read(db,event,'sales',limit=1,cursor=first['nextCursor'])
        assert second['orders'][0]['orderId']==mixed['orderId'] and second['nextCursor'] is None
        rejects('22023',lambda:read(db,event,'sales',filtered,cursor=first['nextCursor']))
        assert read(db,event,'sales',{'issuanceStatus':'complete'})['totals']['paidOrders']=='1'
        # No claim/decision or activity is a side effect of a pure preview, even under READ ONLY.
        db.query("begin read only;set local role service_role")
        initial=status(db,event,mixed['orderId'])
        assert initial['allowed'] is False and initial['latest'] is None and initial['blockingReason']=='first_delivery_unavailable'
        db.query('commit')
        rid=str(uuid4())
        assert request(db,event,mixed['orderId'],rid)['status']=='first_delivery_unavailable'
        preview=status(db,event,mixed['orderId'],rid)
        assert preview['decision']['status']=='first_delivery_unavailable' and preview['latest'] is None
        assert not read(db,event,'sales',{'deliveryStatus':'failed'})['orders']
        # The unique worker processes the synthetic pending issuance and original first deliveries.
        for _ in range(3):
            from resend_cases import run_worker
            run_worker(cluster,name)
        assert status(db,event,mixed['orderId'])['allowed']
        chosen=str(uuid4())
        assert request(db,event,mixed['orderId'],chosen)['status']=='requested'
        assert request(db,event,mixed['orderId'],chosen)['status']=='requested'
        s=status(db,event,mixed['orderId'],chosen)
        assert s['firstDeliveryStatus']=='sent' and s['latest']['state']=='requested' and s['decision']['requestId']==chosen
        assert s['allowed'] is False and len(s['latest']['entryIds'])==4
        predicted=read(db,event,'sales',{'deliveryStatus':'pending'})
        assert any(o['orderId']==mixed['orderId'] and o['latestDeliveryOrigin']=='resend' and o['emailStatus']=='sent' for o in predicted['orders'])
        assert read(db,event,'export',{'deliveryStatus':'pending'})['totals']==predicted['totals']
        expect_worker(cluster,name,1,attachment_counts=[4])
        assert status(db,event,mixed['orderId'])['latest']['state']=='accepted'
        assert status(db,event,mixed['orderId'])['allowed']
        assert db.query("select count(*) from access_event_resend.requests where order_id="+literal(mixed['orderId']))==[['1']]
        db.query("update public.access_ticket_types set display_name='Oferta actual',price_gs=8000 where id="+literal(event["ticketTypeIds"][1]))
        current=next(v for v in read(db,event,"summary")["availability"] if v["ticketTypeId"]==event["ticketTypeIds"][1])
        frozen=next(i for i in read(db,event,"detail",order=mixed["orderId"])["order"]["items"] if i["ticketTypeId"]==event["ticketTypeIds"][1])
        assert [current["name"],current["currentPriceGs"],current["editionGrossGs"]]==["Oferta actual","8000","14000"]
        assert [frozen["name"],frozen["unitPriceGs"]]==["General","7000"]
        # Finish an older checkout after a newer one. The cursor follows actual paid_at.
        recent=new_event(db); old_order=purchase(db,recent,[1],paid=False); new_order=purchase(db,recent,[1])
        ref=old_order["reference"];body={"shop_process_id":ref,"amount":"5000.00","currency":"PYG","response":"S","response_code":"00",
            "response_details":"Synthetic","response_description":"Synthetic","authorization_number":"A"+ref,"ticket_number":"T"+ref}
        result=json.loads(db.query("select public.confirm_bancard_access_payment("+",".join(map(literal,[ref,"5000.00","PYG","S","00",
            "Synthetic","Synthetic","A"+ref,"T"+ref]))+","+encoded(body)+")")[0][0])
        assert result["status"]=="approved"
        asc=read(db,recent,"sales",limit=1)
        assert asc["orders"][0]["orderId"]==old_order["orderId"]
        assert read(db,recent,"sales",limit=1,cursor=asc["nextCursor"])["orders"][0]["orderId"]==new_order["orderId"]
        assert s["latest"]["entryCount"]==4 and s["entryCount"]==4
        resolved=status(db,event,mixed["orderId"])
        assert resolved["latest"]["providerOutcome"]=="accepted" and resolved["latest"]["observedAt"] is not None
        assert held_state(db,held)==held_before
        return {'recognized_only':True,'unrecognized_orders_preserved':2,'mixed_total_filtered_gs':['19000','14000'],
            'catalog_price_and_historical_snapshot':True,'payment_sort_reverses_creation':True,'separate_period_edition':True,'homonymous_products':2,'paid_keyset':True,'owner_and_event_scope':True,
            'preview_repeatable_read_only':True,'latest_obligation_skips_rejected_decisions':True,'explicit_resend_replay':True,
            'historical_local_hold_excluded_unchanged':True,'external_email':0,'bank_http':0}


if __name__=='__main__':
    p=ArgumentParser();p.add_argument('--pg-bin',type=Path,required=True);p.add_argument('--work-dir',type=Path,required=True);a=p.parse_args()
    a.work_dir.mkdir(parents=True,exist_ok=False)
    with TemporaryDirectory(dir=a.work_dir) as temp:
        with Cluster(Path(temp)/'cluster',a.pg_bin,'supabase_admin') as c:
            v=renderer();sql=v.render();assert sha256(sql).hexdigest()==BASE_SQL_SHA256;prepare(c,v)
            with c.connect('ev15_pre','postgres') as db:
                db.query(sql)
                for f in [*MIGRATIONS.values(),'061_events_organizer_commercial.sql']:db.query((ROOT/'infra/sql/migrations'/f).read_bytes())
            report=run(c,'ev15_pre')
    report['cluster_stopped']=True
    (a.work_dir/'result.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8');print(json.dumps(report))
