"""Exercise both real login destinations and project-scoped API boundaries without consuming an entry."""
from http.client import HTTPConnection
import base64
import json
from urllib.parse import urlsplit
from fixtures import OWNER, STAFF


def verify(ready):
    port = urlsplit(ready["url"]).port

    def http(method,path,body=None,headers=None):
        c=HTTPConnection("127.0.0.1",port,timeout=15)
        try:
            hdr={"Content-Type":"application/json","apikey":"local-panel-public-anon",**(headers or {})}
            c.request(method,path,body=json.dumps(body).encode("utf8") if body is not None else None,headers=hdr)
            res=c.getresponse();raw=res.read()
            return res.status,json.loads(raw) if raw and "json" in (res.getheader("Content-Type") or "") else None
        finally:c.close()

    def expect(code,res,description):
        if res[0]!=code:raise RuntimeError(f"{description}: HTTP {res[0]} (se esperaba {code})")
        return res[1]

    expect(200,http("GET","/panel/login"),"Página de login")
    expect(404,http("GET","/api/payments/bancard/confirm"),"Ruta bancaria fuera del laboratorio")
    expect(403,http("GET","/rest/v1/access_orders"),"Tablas inaccesibles desde el navegador")
    expect(400,http("POST","/auth/v1/token?grant_type=password",{"email":OWNER[0],"password":"invalid"}),"Credencial inválida")
    output={}
    event=ready["eventId"]
    for role,account,destination in (("owner",OWNER,"summary"),("staff",STAFF,"checkin")):
        login=expect(200,http("POST","/auth/v1/token?grant_type=password",{"email":account[0],"password":account[1]}),"Sesión de prueba")
        session=expect(200,http("POST","/auth/v1/token?grant_type=refresh_token",{"refresh_token":login["refresh_token"]}),"Renovación")
        def claims(s):
            segment=s["access_token"].split(".")[1]
            return json.loads(base64.urlsafe_b64decode(segment+"="*(-len(segment)%4)))
        old, renewed=claims(login),claims(session)
        assert old["session_id"]==renewed["session_id"] and old["jti"]!=renewed["jti"], "Rotación de sesión local inválida"
        expect(401,http("GET","/api/panel/login-destination",headers={"Authorization":"Bearer "+login["access_token"]}),
               "Access token anterior revocado")
        headers={"Authorization":"Bearer "+session["access_token"]}
        start=expect(200,http("GET","/api/panel/login-destination",headers=headers),"Destino autenticado")
        assert start["destination"]==f"/panel/events/{event}/{destination}", "Destino contradictorio con la membresía real"
        membership=expect(200,http("GET",f"/api/panel/events/{event}/me",headers=headers),"Membresía")
        assert membership["membership"]["role"]==role and membership["event"]["id"]==event
        expect(200,http("GET",start["destination"]),"Ruta Next")
        expect(403,http("GET",f"/api/panel/events/{ready['foreignEventId']}/me",headers=headers),"Aislamiento entre ediciones")
        expect(200 if role=="owner" else 403,http("POST",f"/api/panel/events/{event}/canonical/summary",{},headers),"Rol comercial")
        search=ready["search"]
        groups=[]
        for field,label in (("name","name"),("last_name","lastName"),("document","document"),
                            ("email","email"),("phone","phone"),("public_ref","publicRef")):
            page=expect(200,http("POST",f"/api/panel/events/{event}/canonical/entries/search",
                                 {field:search[label]},headers),"Búsqueda operativa local")
            groups.append(sorted(i["entryId"] for i in page["items"]))
            if role=="staff":
                encoded=json.dumps(page)
                assert all(search[k] not in encoded for k in ("email","phone","document"))
                assert all(i.get("buyer") is None for i in page["items"])
        assert all(g==groups[0] and len(g)==4 for g in groups), "Los seis criterios deben localizar el mismo paquete de cuatro accesos"
        expect(200 if role=="owner" else 403,http("GET",f"/api/panel/events/{event}/canonical/orders/{ready['mixedOrderId']}/email-resends/status",
                                                   headers=headers),"Estado de reenvío por rol")
        expect(204,http("POST","/auth/v1/logout?scope=local",{},headers),"Cerrar únicamente la sesión comprobada")
        expect(401,http("GET","/api/panel/login-destination",headers=headers),"Sesión revocada")
        output[role]={"login":True,"refresh":True,"refresh_preserves_session_and_rotates_token":True,
                      "destination":destination,"role_from_db":True,"foreign_denied":True,"lookup_criteria":6,
                      "same_four_accesses":True,"resend_status_role_checked":True,"logout":True}
    return {"fixture":event,"sessions":output,"provider_calls":0,"checkins":0}
