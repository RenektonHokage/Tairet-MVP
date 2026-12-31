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


def report(file, page=None):
    """Un período y un mismo conjunto de filtros. Nunca publicar las consultas individuales."""
    scope = page_key(page) if page else None
    pages, seen = {}, set()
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
            groups[classify(query)].append((clicks, impressions, position))
    if not pages:
        raise ValueError("CSV sin filas de consultas")
    return {path: {"total": metrics([row for rows in groups.values() for row in rows]),
                   "segmentos": {s: metrics(rows) for s, rows in groups.items()}}
            for path, groups in pages.items()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path, help="Exportación UTF-8 del período actual")
    parser.add_argument("--page", help="Ruta exacta filtrada, por ejemplo /discotecas")
    parser.add_argument("--previous", type=Path, help="Otro CSV con los mismos filtros para comparar")
    args = parser.parse_args()
    data = {"alcance": "Parcial. Solo filas visibles por URL. No sumar con el total de propiedad."}
    try:
        data["actual"] = report(args.csv, args.page)
        if args.previous:
            data["anterior"] = report(args.previous, args.page)
    except (OSError, UnicodeError, csv.Error):
        parser.error("No se pudo leer el CSV en UTF-8")
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(data, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
