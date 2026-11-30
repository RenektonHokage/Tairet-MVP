"""Focused real role and data checks for the organizer's operational directory."""
from pathlib import Path
import json
import sys
from uuid import UUID
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tests/events-panel'))
from panel_fixtures import new_event,purchase,literal,encoded
sys.path.insert(0,str(ROOT/'tests/events-transition'))
from loopback_pg import DatabaseError


def run(cluster, dbname):
    with cluster.connect(dbname,"postgres") as db:
        event=new_event(db); other=new_event(db)
        buyer={"name":"Ángela Cardozo","last_name":"Rivera","email":"GATE@example.invalid","phone":"+595 (981) 000-426","document":"000418"}
        order=purchase(db,event,[1,1],buyer=buyer)
        foreign=purchase(db,other,[1],buyer=buyer)
        stored_email,stored_phone=db.query(f"select buyer_email,buyer_phone from public.access_orders where id='{order['orderId']}'")[0]
        # A voided row is a pre-existing fact in this private fixture. No void endpoint is introduced.
        db.query(f"""update public.access_entries set status='voided',voided_at=now(),void_reason='synthetic'
                     where id='{order["entryIds"][2]}'""")
        def read(mode="page", filters=None, *, subject=event, role="owner", who=None, entry=None, after=None, limit=2):
            args=[literal(subject['eventId']),literal(who or subject['ownerId' if role=='owner' else 'staffId']),literal(role),
                  literal(mode),encoded(filters or {}),literal(after['createdAt']) if after else 'null',
                  literal(after['id']) if after else 'null',str(limit),literal(entry) if entry else 'null']
            raw=db.query('select public.read_events_organizer_entries('+','.join(args)+')')[0][0]
            return json.loads(raw) if raw is not None else None
        db.query("set role service_role")
        name, lastname, doc, email, phone, ref = "A\u0301ngela","Rivera","000418","gate@example.invalid","595981000426",order["publicRef"]
        for role in ("owner","staff"):
            for search in (name,lastname,doc,email,phone,ref):
                rows=read(filters={'q':search},role=role)
                assert rows['total']=='3' and len(rows['items'])==2 and rows['nextPosition']
                assert rows['filterCounts']=={'live':'2','used':'0','pending':'2','voided':'1'}
                assert rows['editionCounts']=={'issued':'3',**rows['filterCounts']}
                tail=read(filters={'q':search},role=role,after=rows['nextPosition'])
                assert tail['total']=='3' and len(tail['items'])==1 and not tail['nextPosition']
                assert set(i['entryId'] for i in rows['items']+tail['items'])==set(order['entryIds'])
                if role=='staff':
                    raw=json.dumps(rows).casefold()
                    assert not any(s in raw for s in (email,phone,buyer['phone'].casefold(),doc,'"unitpricegs"','checkin_token','"code":','"orderid":'))
                    assert all(i['buyer'] is None and i['registered']['documentSuffix']=='0418' for i in rows['items'])
                else:
                    assert all(i['buyer']['email']==stored_email and i['registered']['phone']==stored_phone for i in rows['items'])
            # Older identities can store part of the surname in the same text as the given name.
            assert read(filters={'last_name':'Cardozo'},role=role)['total']=='3'
            assert not read(filters={'q':'not-found@example.invalid'},role=role)['items']
            assert read('detail',entry=foreign['entryIds'][0],role=role) is None
            assert read('code',entry=foreign['entryIds'][0],role=role) is None
            f=read('detail',entry=order['entryIds'][0],role=role)
            assert f['entry']['entryId']==order['entryIds'][0] and f['issuedInOrder']=='3'
            pos={read('detail',entry=i,role=role)['position'] for i in order['entryIds']}
            assert pos=={'1','2','3'}
            assert (f['sale'] is not None)==(role=='owner')
            if role=='owner': assert f['sale']['orderId']==order['orderId'] and int(f['sale']['unitPriceGs'])>0
            assert f['voidedAt'] is None
            v=read('detail',entry=order['entryIds'][2],role=role)
            assert v['voidedAt'] and read('code',entry=order['entryIds'][2],role=role) is None
            assert read('count',role=role)=={'usedCount':'0','pendingCount':'2','liveCount':'2'}
        for actor,role in ((other['staffId'],'staff'),(event['staffId'],'owner')):
            try:read(who=actor,role=role)
            except DatabaseError as ex:assert ex.state=='42501'
            else:raise AssertionError('wrong member authorized')
        candidate=order['entryIds'][0]
        code=read('code',role='staff',entry=candidate)['code']
        assert str(UUID(code))==code and read('count')['usedCount']=='0'
        def scan():
            r=db.query(f"select public.check_in_access_event_by_token('{event['eventId']}','{event['staffId']}','{code}')")
            return json.loads(r[0][0])['result']
        first,second=scan(),scan()
        assert first['outcome']=='checked_in' and second['outcome']=='already_used' and first['checkedInAt']==second['checkedInAt']
        assert read('count')=={'usedCount':'1','pendingCount':'1','liveCount':'2'}
        selected=read(filters={'q':email,'status':'issued','checkin_status':'unused'},role='staff')
        assert selected['total']=='1' and selected['filterCounts']['used']=='1' and selected['filterCounts']['pending']=='1'
        try:read('export',role='staff')
        except DatabaseError as ex:assert ex.state=='42501'
        else:raise AssertionError('staff export authorized')
        db.query("reset role")
        for role in ("anon","authenticated"):
            db.query("set role "+role)
            try:read('code',entry=candidate)
            except DatabaseError as ex:assert ex.state=='42501'
            else:raise AssertionError('direct role authorized')
            db.query("reset role")
    return {"search_criteria_per_role":6,"roles_exercised":2,"surname_embedded_in_name":True,"event_and_role_isolation":True,
            "buyer_and_registered_projections":True,"server_counts_before_cursor":True,
            "actual_position_and_void_timestamp":True,"point_code_reads_independently_scoped":True,
            "uses_after_read":0,"first_use":1,"additional_duplicate_uses":0}
