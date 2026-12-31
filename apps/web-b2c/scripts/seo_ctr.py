"""Mide CTR localmente con el CSV de consultas de Search Console filtrado por página."""
import argparse
import csv
import json
import math
import re
import unicodedata
from pathlib import Path


APP = Path(__file__).resolve().parents[1]
VENUES = json.loads((APP / "src/content/venues.public.json").read_text(encoding="utf-8-sig"))
CATEGORIES = {city + "/" + kind for city in ("", "/asuncion", "/san-bernardino")
              for kind in ("bares", "discotecas")}
SEGMENTS = ("near_me", "tairet", "genericas", "locales", "apertura", "otras")
GENERIC = re.compile(
    r"(?:boliches?|discotecas?|bares|bar)(?: en| de)?"
    r"(?: paraguay| asuncion| sanber| san bernardino| cerca de mi| asuncion paraguay)?"
)
HOURS = re.compile(r"\b(?:abiert[oa]s?|abre[n]?|horarios?|hoy|manana|esta noche|noche|"
                   r"lunes|martes|miercoles|jueves|viernes|sabados?|domingos?)\b")


def normalize(text):
    text = unicodedata.normalize("NFD", text.casefold())
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = re.sub(r"['’‘]", "", text).replace("q+", "qmas")
    return " ".join(re.findall(r"[a-z0-9]+", text))


# Variantes verificadas. Si se retira la ficha también desaparecen sus alias.
ALIASES = {
    "/club/anormal": ["a normal"], "/club/qmas": ["q mas"],
    "/club/mccarthys-irish-pub": ["mccarthys", "mc carthys"],
    "/club/ce-la-vie": ["celavie"], "/club/odo-downtown": ["odo"],
    "/club/sanber-papaya-park": ["papaya sanber", "papaya san bernardino", "papaya boliche"],
    "/bar/koape-rooftop": ["koape", "ko ape"], "/bar/sanber-hetu": ["hetu"],
    "/bar/sanber-purapinta": ["purapinta", "pura pinta"], "/bar/sanber-villa-aurora": ["villa aurora"],
}
BRANDS = {normalize(term) for path, name in VENUES.items() for term in [name, *ALIASES.get(path, [])]}
BRANDS.discard("")


def classify(query):
    key = normalize(query)
    if re.search(r"\bnear me\b", key):
        return "near_me"
    if key == "tairet":
        return "tairet"
    if GENERIC.fullmatch(key):
        return "genericas"
    if any(f" {name} " in f" {key} " for name in BRANDS):
        return "locales"
    if HOURS.search(key):
        return "apertura"
    return "otras"


def page_key(url):
    path = url.strip().removeprefix("https://www.tairet.com.py")
    if path not in VENUES and path not in CATEGORIES:
        raise ValueError("Se requiere la ruta canónica de un local o categoría vigente")
    return path


def count(value, spanish):
    value = value.strip()
    sep = r"\." if spanish else ","
    if re.fullmatch(r"\d+", value):
        return int(value)
    if re.fullmatch(rf"\d{{1,3}}(?:{sep}\d{{3}})+", value) or re.fullmatch(r"\d{1,3}(?:\s\d{3})+", value):
        return int(re.sub(r"\D", "", value))
    raise ValueError("Recuento no válido")


def metrics(rows):
    clicks = sum(c for c, _, _ in rows)
    impressions = sum(i for _, i, _ in rows)
    known = impressions and all(p is not None for _, i, p in rows if i)
    position = sum(i * p for _, i, p in rows if i) / impressions if known else None
    return dict(filas=len(rows), clics=clicks, impresiones=impressions,
                ctr_pct=round(100 * clicks / impressions, 2) if impressions else None,
                posicion_media=round(position, 2) if known else None)


ZONES = ("ciudad nueva", "costanera", "recoleta", "felix bogado", "ycua sati",
         "shopping del sol", "centro", "villa morra", "carmelitas", "las mercedes", "san cristobal")
# Prioridad exclusiva para el desglose opcional. La serie original conserva classify().
BAR_INTENTS = {
    "carta": r"cartas?|menus?",
    "reservas": r"reservas?|reservar|reservacion(?:es)?",
    "musica": r"musica|bandas? en vivo",
    "cocteleria": r"coctelerias?|coctel(?:es)?|cocktails?|tragos?",
    "terraza_rooftop": r"terrazas?|rooftops?|azoteas?",
    "patio": r"patios?",
    "flotante": r"flotantes?",
    "after_office": r"after ?office",
    "apertura": HOURS.pattern + r"|ahora|finde|fin(?:es)? de semana|cierran?|apertura",
}


def asuncion_bars_index():
    details = json.loads((APP / "src/content/venueDetails.public.json").read_text(encoding="utf-8-sig"))
    bars = {p for p in VENUES if p.startswith("/bar/") and details[p]["city"] == "Asunción"}
    short = {"/bar/los-lopez-bar-de-rio": ["los lopez"], "/bar/sanber-kessel": ["kessel"],
             "/club/sanber-amelia": ["amelia"], "/club/sanber-papaya-park": ["papaya"]}
    names = {p: [normalize(name), *ALIASES.get(p, []), *short.get(p, [])]
             for p, name in VENUES.items()}
    return bars, names


def bar_query(path, query, bars, names):
    key = re.sub(r"\bykua sati\b", "ycua sati", normalize(query))
    key = re.sub(r"\bko ape rooftop\b", "koape rooftop", key)
    if re.search(r"\b(?:near me|cerca de mi|tairet|san ?ber(?:nardino)?|discotecas?|discos?|"
                 r"luque|lambare|fernando de la mora|san lorenzo|ciudad del este|encarnacion|buenos aires|"
                 r"boliches?|club(?:es|s)?|fiestas?|entradas?|free pass)\b", key):
        return None
    matches = {p for p, terms in names.items() if any(f" {t} " in f" {key} " for t in terms)}
    if matches - bars:
        return None
    if not matches and not re.search(r"\b(?:bar(?:es)?|pubs?|tomar algo|rooftops?|coctelerias?|"
                                     r"cervecerias?|terrazas?|after ?office)\b", key):
        return None
    zones = [z.replace(" ", "_") for z in ZONES if f" {z} " in f" {key} "]
    if path == "/bares" and not zones and not re.search(r"\b(?:asu|asuncion)\b", key):
        return None
    zone = "varias_zonas" if len(zones) > 1 else zones[0] if zones else "sin_zona"
    # «Ko’ape Rooftop» por sí solo identifica el local, no una búsqueda de terraza.
    for p in matches:
        key = f" {key} ".replace(f" {names[p][0]} ", " ").strip()
    intent = next((i for i, words in BAR_INTENTS.items() if re.search(rf"\b(?:{words})\b", key)), "otra")
    return zone, intent


def bar_metrics(entries):
    zones, intents, cross = {}, {}, {}
    for (zone, intent), row in entries:
        zones.setdefault(zone, []).append(row)
        intents.setdefault(intent, []).append(row)
        cross.setdefault(zone, {}).setdefault(intent, []).append(row)

    def summarize(groups):
        return {k: metrics(rows) for k, rows in groups.items()}

    return {"total": metrics([row for _, row in entries]),
            "zonas": summarize(zones), "intenciones": summarize(intents),
            "por_zona": {z: summarize(groups) for z, groups in cross.items()}}


def report(file, page=None, *, asuncion_bars=False):
    """Un período y un mismo conjunto de filtros. Nunca publicar las consultas individuales."""
    scope = page_key(page) if page else None
    pages, seen, breakdown = {}, set(), {}
    if asuncion_bars:
        bars, names_by_path = asuncion_bars_index()
        breakdown = {p: [] for p in bars | {"/bares", "/asuncion/bares"}}
    with file.open(encoding="utf-8-sig", newline="") as stream:
        header = stream.readline()
        stream.seek(0)
        reader = csv.reader(stream, delimiter=";" if header.count(";") > header.count(",") else ",", strict=True)
        names = [normalize(x) for x in next(reader, [])]
        columns = {
            "q": ("consultas principales", "consulta", "top queries", "query"),
            "c": ("clics", "clicks"), "i": ("impresiones", "impressions"),
            "p": ("posicion", "position"), "url": ("pagina", "page", "url", "ruta"),
        }
        idx = {k: names.index(n) for k, options in columns.items() for n in options if n in names}
        if not {"q", "c", "i"} <= idx.keys() or len(idx) != len([n for n in names if n != "ctr"]):
            raise ValueError("Se necesita el CSV de consultas de un período, sin totales ni otras dimensiones")
        if not scope and "url" not in idx:
            raise ValueError("Filtrá por página en Search Console e indicá --page o incluí una columna URL")
        spanish = names[idx["c"]] == "clics"
        for line, row in enumerate(reader, start=2):
            if not row:
                continue
            if len(row) != len(names) or not row[idx["q"]].strip():
                raise ValueError(f"Fila {line} incompleta")
            path = page_key(row[idx["url"]]) if "url" in idx else scope
            if scope and scope != path:
                raise ValueError(f"Fila {line} fuera de la página solicitada")
            # Mantener distintas las variantes que Google reporta por separado, incluso tildes.
            query = row[idx["q"]].strip().casefold()
            if query in {"total", "totales", "total general", "grand total", "totals"}:
                raise ValueError(f"Fila {line} con posible total. Revisá el CSV y exportá solo las consultas")
            if (path, query) in seen:
                raise ValueError(f"Fila {line} con consulta duplicada para la misma URL")
            seen.add((path, query))
            clicks, impressions = (count(row[idx[k]], spanish) for k in ("c", "i"))
            if clicks > impressions:
                raise ValueError(f"Más clics que impresiones en fila {line}")
            raw = row[idx["p"]].strip() if "p" in idx else ""
            position = None
            if raw not in ("", "-", "—", "–") and impressions:
                if not re.fullmatch(r"\d+(?:[.,]\d+)?", raw):
                    raise ValueError(f"Posición no válida en fila {line}")
                position = float(raw.replace(",", "."))
                if not math.isfinite(position) or position < 1:
                    raise ValueError(f"Posición no válida en fila {line}")
            groups = pages.setdefault(path, {s: [] for s in SEGMENTS})
            values = (clicks, impressions, position)
            groups[classify(query)].append(values)
            if path in breakdown:
                pair = bar_query(path, query, bars, names_by_path)
                if pair:
                    breakdown[path].append((pair, values))
    if not pages:
        raise ValueError("CSV sin filas de consultas")
    result = {path: {"total": metrics([row for rows in groups.values() for row in rows]),
                     "segmentos": {s: metrics(rows) for s, rows in groups.items()}}
              for path, groups in pages.items()}
    for path in result.keys() & breakdown.keys():
        result[path]["bares_asuncion"] = bar_metrics(breakdown[path])
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path, help="Exportación UTF-8 del período actual")
    parser.add_argument("--page", help="Ruta exacta filtrada, por ejemplo /discotecas")
    parser.add_argument("--previous", type=Path, help="Otro CSV con los mismos filtros para comparar")
    parser.add_argument("--asuncion-bars", action="store_true",
                        help="Añadir el desglose de bares de Asunción por zona e intención")
    args = parser.parse_args()
    data = {"alcance": "Parcial. Solo filas visibles por URL. No sumar con el total de propiedad."}
    try:
        data["actual"] = report(args.csv, args.page, asuncion_bars=args.asuncion_bars)
        if args.previous:
            data["anterior"] = report(args.previous, args.page, asuncion_bars=args.asuncion_bars)
    except (OSError, UnicodeError, csv.Error):
        parser.error("No se pudo leer el CSV en UTF-8")
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(data, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
