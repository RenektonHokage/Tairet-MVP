"""A fictional edition on a real position in the checked-in Asunción atlas."""
from datetime import timedelta, date
from hashlib import sha256
from pathlib import Path
import json
import math
from uuid import uuid4

from panel_fixtures import checked, encoded, literal

SCENARIOS = ("umbral-laboratorio", "umbral-sin-contacto", "umbral-fuera-de-cobertura",
             "umbral-sin-editorial", "umbral-editorial-invalida", "umbral-borrador", "umbral-tandas")
PHOTO_SHA = "35e59df14ca8803bd7ba9885499ab952ac897abdea44e8ac4ac3b3e905367e2b"
DESCRIPTION = ("Hay noches que te llevan a otro lugar. Cruzá el umbral: ocho horas de música electrónica, "
               "una pista al aire libre y el río como testigo. Nos encontramos donde empieza lo inesperado.")
TABLES = [
    {"id":"terraza","name":"Mesa Terraza","capacity":4,"priceGs":800000,"priceBasis":"table",
     "benefits":["4 accesos incluidos","Gs. 400.000 de crédito en bebidas","Atención en mesa"],
     "conditions":["Aire libre, amigos y buena música."]},
    {"id":"lounge","name":"Mesa Lounge","capacity":6,"priceGs":1200000,"priceBasis":"table",
     "benefits":["6 accesos incluidos","Gs. 600.000 de crédito en bebidas","Vista preferencial y atención en mesa"],
     "conditions":["Un lugar para toda la banda."]},
    {"id":"backstage","name":"Mesa Backstage","capacity":8,"priceGs":1800000,"priceBasis":"table",
     "benefits":["8 accesos incluidos","Gs. 900.000 de crédito en bebidas","Sector junto al escenario y atención en mesa"],
     "conditions":["Más cerca de lo que te mueve."]},
]
PRODUCTS = [
    # name, stable product and batch identities, price per unit, individual accesses, capacity, sale window
    ("General", "GENERAL", "PREVENTA", 120000, 1, 900, "open"),
    ("Experiencia VIP", "VIP", "GENERAL", 220000, 2, 500, "open"),
    ("Early birds", "EARLY", "ANTICIPADA", 80000, 1, 0, "open"),
    ("General", "GENERAL", "SIGUIENTE", 150000, 1, 70, "future"),
    ("General", "GENERAL", "ANTERIOR", 100000, 1, 70, "closed"),
]


def atlas_point(root):
    # Back-project a named record from the actual atlas, rather than geocoding a fictitious venue.
    atlas = json.loads((root/"apps/web-b2c/src/assets/postlaunch/asuncion-vectors.json").read_bytes())
    record = ["road", 0, "Costanera José Asunción Flores", 8573, 10749, 20, 4728]
    assert record in atlas["labels"]
    x = atlas["origin"][0] + record[3] / atlas["extent"]
    y = atlas["origin"][1] + record[4] / atlas["extent"]
    n = 2 ** atlas["zoom"]
    return {"latitude":round(math.degrees(math.atan(math.sinh(math.pi*(1-2*y/n)))),7),
            "longitude":round(x/n*360-180,7)}


def seed_venues(db):
    checked(db)
    for kind, name, slug in (("bar","Bar de laboratorio","bar-de-laboratorio"),
                             ("club","Discoteca de laboratorio","discoteca-de-laboratorio")):
        db.query(f"""INSERT INTO public.locals (name, slug, type, panel_handle, city, location, is_published, commercial_mode)
          VALUES ({literal(name)},{literal(slug)},{literal(kind)},{literal(slug)},'Asunción','Centro',true,'informational')""")


def seed_editions(db, root, origin):
    checked(db)
    assert sha256((Path(__file__).with_name("umbral.webp")).read_bytes()).hexdigest() == PHOTO_SHA
    today = date.fromisoformat(db.query("SELECT (now() AT TIME ZONE 'America/Asuncion')::date")[0][0])
    # Next Saturday at least seven days ahead leaves the reviewer a live selling period.
    day = today + timedelta(days=7+(5-today.weekday())%7)
    starts = f"({literal(day.isoformat()+' 21:00')}::timestamp AT TIME ZONE 'America/Asuncion')"
    ids = {}
    for slug in SCENARIOS:
        event = str(uuid4())
        editorial = {"coordinates":atlas_point(root),"contactWhatsapp":"+12025550146",
                     "agePolicyLabel":"+21 años","tags":["House & techno","Open air"],
                     "conditions":["Presentá tu documento de identidad al ingresar.","No se permite el ingreso de bebidas externas.",
                                   "La organización puede solicitar controles de seguridad en el acceso."],"tables":TABLES}
        if slug == "umbral-sin-contacto": del editorial["contactWhatsapp"]
        if slug == "umbral-fuera-de-cobertura": editorial["coordinates"] = {"latitude":-27.3671,"longitude":-55.8961}
        if slug == "umbral-editorial-invalida":
            editorial.update(contactWhatsapp="tel:incorrecto", coordinates={"latitude":92,"longitude":200})
        meta = {"private_lab_sentinel":"not-for-browser-1048"}
        if slug != "umbral-sin-editorial": meta["publicProfileV1"] = editorial
        published = "draft" if slug == "umbral-borrador" else "published"
        location = "Costanera de Encarnación" if slug == "umbral-fuera-de-cobertura" else "Distrito Costanera"
        address = ("Avenida Costanera, Encarnación, Paraguay" if slug == "umbral-fuera-de-cobertura"
                   else "Costanera José Asunción Flores, Asunción, Paraguay")
        db.query(f"""INSERT INTO public.events(id,slug,title,status,organizer_name,location_name,address,
                description,starts_at,ends_at,checkin_valid_from,checkin_valid_to,timezone,cover_image_url,metadata)
              VALUES ('{event}',{literal(slug)},'UMBRAL',{literal(published)},'Umbral Producciones',
                {literal(location)},{literal(address)},{literal(DESCRIPTION)},{starts},{starts}+interval '8 hours',
                {starts}-interval '2 hours',{starts}+interval '8 hours','America/Asuncion',
                {literal(origin+'/__profile_lab/cover.webp')},{encoded(meta)})""")
        variants = {}
        for ix, (name, product, batch, price, multiplier, capacity, window) in enumerate(PRODUCTS if slug == "umbral-tandas" else PRODUCTS[:3]):
            ticket = str(uuid4())
            start = starts + "-interval '3 days'" if window == "future" else "now()-interval '20 days'"
            end = "now()-interval '1 day'" if window == "closed" else starts
            db.query(f"""INSERT INTO public.access_ticket_types(id,source_type,event_id,name,display_name,price_gs,
                payment_kind,entries_per_unit,active,event_product_code,commercial_batch_code,sales_activation_mode,
                sales_start_at,sales_end_at,sort_order)
              VALUES('{ticket}','event','{event}',{literal(name+' '+batch)},{literal(name)},{price},'paid',{multiplier},true,
                {literal(product)},{literal(batch)},'scheduled_window',{start},{end},{ix});
              INSERT INTO public.access_stock_limits(access_ticket_type_id,source_type,event_id,access_date,stock_mode,capacity)
                VALUES('{ticket}','event','{event}',{literal(day)},'limited',{capacity})""")
            variants[product+"/"+batch] = ticket
        ids[slug] = {"eventId":event,"variants":variants}
    return {"day":day.isoformat(),"editions":ids,"point":atlas_point(root)}
