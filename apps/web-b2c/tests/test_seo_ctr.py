"""Controles locales, sin acceso a la red ni datos de usuarios."""
import io
import json
import sys
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import seo_ctr


def read(text, page=None, **options):
    file = Mock(spec=Path)
    file.open.return_value = io.StringIO(text)
    return seo_ctr.report(file, page, **options)


class SearchConsoleCTR(unittest.TestCase):
    def test_priority_and_word_boundaries(self):
        examples = {
            "near_me": ["Papaya Park near me", "loud treaty NEAR ME"],
            "tairet": ["TAIRET"],
            "genericas": ["discotecas en asunción", "bar", "bares", "boliche", "bares cerca de mí"],
            "locales": ["Ko’ape Rooftop", "ko ape", "CHINCHILLA bar hoy", "cé la vie", "celavie",
                        "McCarthy's", "Q+ boliche", "aNormal", "HETU", "papaya sanber"],
            "apertura": ["bares abiertos hoy", "viernes", "horarios", "discoteca abierta"],
            "otras": ["macabre", "spacecraft", "barco", "tairet py", "barrio", "near media"],
        }
        for key, queries in examples.items():
            for query in queries:
                with self.subTest(query=query):
                    self.assertEqual(seo_ctr.classify(query), key)
        for name in seo_ctr.VENUES.values():
            self.assertEqual(seo_ctr.classify(name), "locales", name)

    def test_weighted_metrics_and_missing_positions(self):
        data = read("Consultas principales;Clics;Impresiones;CTR;Posición\n"
                    "discoteca;1;10;10 %;4,1\n"
                    "boliches;1;90;1,1 %;8,5\n"
                    "bares near me;0;1;0 %;—\n"
                    "local privado de prueba;1;1.000;0,1 %;7\n", "/discotecas")
        result = data["/discotecas"]
        self.assertEqual(result["segmentos"]["genericas"], dict(filas=2, impresiones=100,
                         clics=2, ctr_pct=2.0, posicion_media=8.06))
        self.assertIsNone(result["total"]["posicion_media"])
        self.assertIsNone(result["segmentos"]["tairet"]["ctr_pct"])
        self.assertEqual(result["total"]["impresiones"], 1101)
        self.assertNotIn("privado", json.dumps(data))

    def test_page_boundaries_and_accents(self):
        data = read('Page,Top queries,Clicks,Impressions,Position\n'
                    'https://www.tairet.com.py/bares,bares en asuncion,0,5,9.2\n'
                    '/bares,bares en asunción,1,4,12\n'
                    '/asuncion/bares,bares en asuncion,3,"1,000",6\n')
        self.assertEqual(set(data), {"/bares", "/asuncion/bares"})
        self.assertEqual(data["/bares"]["total"]["impresiones"], 9)
        self.assertEqual(data["/asuncion/bares"]["total"]["impresiones"], 1000)

    def test_fail_closed_without_query_exposure(self):
        cases = [
            ("Query,Clicks,Impressions\nprivado,1,5", None),
            ("Query,Clicks,Impressions\nprivado,2,1", "/bares"),
            ("Query,Clicks,Impressions\nprivado,1,1\nprivado,1,1", "/bares"),
            ("Consulta;Clics;Impresiones\nprivado;0;1,5", "/bares"),
            ("URL,Query,Clicks,Impressions\n/bares,privado,0,1", "/discotecas"),
            ("URL,Query,Clicks,Impressions\n/privado,privado,0,1", None),
            ("Consulta;Clics;Impresiones;Día\nprivado;1;3;lunes", "/bares"),
            ("Ruta;Impresiones;Clics;Contiene near me\n/bares;100;1;2", "/bares"),
        ]
        for text, page in cases:
            with self.subTest(text=text):
                with self.assertRaises(ValueError) as error:
                    read(text, page)
                self.assertNotIn("privado", str(error.exception))

    def test_subtotals_do_not_double_count(self):
        for label in ["Total", "Total general", "Grand total"]:
            csv = f"Consulta;Clics;Impresiones\ndiscotecas;1;10\n{label};1;10"
            with self.assertRaisesRegex(ValueError, "posible total"):
                read(csv, "/discotecas")

    def test_cli_keeps_periods_separate_and_accepts_bom(self):
        files = [io.TextIOWrapper(io.BytesIO(("Top queries,Clicks,Impressions\n"
                                               f"discotecas,{c},50\n").encode("utf-8-sig")),
                                  encoding="utf-8-sig") for c in (2, 0)]
        stdout = io.StringIO()
        args = ["seo_ctr.py", "hoy.csv", "--page", "/discotecas", "--previous", "antes.csv"]
        with patch.object(Path, "open", side_effect=files), patch.object(sys, "argv", args), redirect_stdout(stdout):
            seo_ctr.main()
        result = json.loads(stdout.getvalue())
        self.assertIn("Parcial", result["alcance"])
        self.assertEqual(result["actual"]["/discotecas"]["total"]["ctr_pct"], 4.0)
        self.assertEqual(result["anterior"]["/discotecas"]["total"]["ctr_pct"], 0.0)


class AsuncionBarsCTR(unittest.TestCase):
    def test_breakdown_preserves_original_segments_and_weights(self):
        page = "/asuncion/bares"
        csv = ("Consulta;Clics;Impresiones;Posición\n"
               "carta bar de Ycuá Satí texto privado;1;10;3,5\n"
               "menú de bares Ykua Sati;3;90;8,5\n"
               "bares cerca del Shopping del Sol;0;0;—\n"
               "bar en Recoleta y Centro;0;5;—\n"
               "bar cerca de mí;1;2;2\n")
        original = read(csv, page)[page]
        self.assertEqual(set(original), {"total", "segmentos"})
        result = read(csv, page, asuncion_bars=True)[page]
        self.assertNotIn("privado", json.dumps(result))
        bars = result.pop("bares_asuncion")
        self.assertEqual(result, original)
        self.assertEqual(bars["total"]["filas"], 4)
        self.assertIsNone(bars["total"]["posicion_media"])
        self.assertEqual(bars["por_zona"]["ycua_sati"]["carta"],
                         dict(filas=2, clics=4, impresiones=100, ctr_pct=4.0, posicion_media=8.0))
        self.assertIsNone(bars["zonas"]["shopping_del_sol"]["ctr_pct"])
        self.assertEqual(bars["zonas"]["varias_zonas"]["filas"], 1)
        for axis in ("zonas", "intenciones"):
            self.assertEqual(sum(m["impresiones"] for m in bars[axis].values()), 105)

    def test_explicit_locations_and_priority_without_inferring_from_the_profile(self):
        examples = [
            ("Chinchilla carta y reservas Ciudad Nueva", "ciudad_nueva", "carta"),
            ("reserva Los López Costanera hoy", "costanera", "reservas"),
            ("bares con música en vivo viernes Recoleta", "recoleta", "musica"),
            ("cócteles en bar de Félix Bogado", "felix_bogado", "cocteleria"),
            ("rooftops de Villa Morra", "villa_morra", "terraza_rooftop"),
            ("bares con terraza en Carmelitas", "carmelitas", "terraza_rooftop"),
            ("bar abierto en Las Mercedes", "las_mercedes", "apertura"),
            ("bares San Cristóbal este fin de semana", "san_cristobal", "apertura"),
            ("bar flotante Centro", "centro", "flotante"),
            ("after office Ykuá Satí", "ycua_sati", "after_office"),
            ("Ko’ape Rooftop", "sin_zona", "otra"),
            ("Ko ape rooftop", "sin_zona", "otra"),
            ("Ko ape rooftop viernes", "sin_zona", "apertura"),
            ("bares con patio en Ciudad Nueva", "ciudad_nueva", "patio"),
            ("ko ape sábado", "sin_zona", "apertura"),
            ("Mala Vecina", "sin_zona", "otra"),
            ("Recoleto", "sin_zona", "otra"),
            ("bares del microcentro", "sin_zona", "otra"),
        ]
        index = seo_ctr.asuncion_bars_index()
        for query, zone, intent in examples:
            with self.subTest(query=query):
                self.assertEqual(seo_ctr.bar_query("/asuncion/bares", query, *index), (zone, intent))

    def test_unrelated_queries_remain_only_in_the_original_report(self):
        excluded = ("bares near me Centro", "TAIRET bares Costanera", "discotecas y bares Asunción",
                    "bares en el centro de Luque", "bares Recoleta Buenos Aires",
                    "bar en San Bernardino", "bares en Sanber", "bar de San Ber", "bares y boliches",
                    "bar de Papaya Park", "McCarthy’s bar", "bar Kessel", "bares HETŪ", "barco Centro")
        csv = "Query,Clicks,Impressions\n" + "".join(f"{q},1,2\n" for q in excluded)
        result = read(csv, "/asuncion/bares", asuncion_bars=True)["/asuncion/bares"]
        self.assertEqual(result["total"]["filas"], len(excluded))
        self.assertEqual(result["bares_asuncion"]["total"]["filas"], 0)
        self.assertEqual(result["bares_asuncion"]["por_zona"], {})

    def test_matching_city_and_kind_of_page(self):
        csv = ("Page,Query,Clicks,Impressions\n"
               "/bares,bares,1,2\n/bares,bares Asu,0,1\n/bares,bar en Recoleta,1,2\n"
               "/bar/chinchilla,Chinchilla reservas,1,4\n"
               "/bar/sanber-hetu,bares Asunción,1,2\n/club/anormal,bares Asunción,1,2\n"
               "/san-bernardino/bares,bares Asunción,1,2\n/asuncion/discotecas,bares Asunción,1,2\n")
        result = read(csv, asuncion_bars=True)
        self.assertEqual({p for p, r in result.items() if "bares_asuncion" in r}, {"/bares", "/bar/chinchilla"})
        self.assertEqual(result["/bares"]["bares_asuncion"]["total"]["filas"], 2)
        self.assertEqual(result["/bar/chinchilla"]["bares_asuncion"]["intenciones"]["reservas"]["clics"], 1)

    def test_cli_applies_option_to_both_periods(self):
        stdout = io.StringIO()
        with TemporaryDirectory() as folder:
            files = [Path(folder, f"{n}.csv") for n in (1, 2)]
            for clicks, file in enumerate(files):
                file.write_text(f"Query,Clicks,Impressions\nbares Centro hoy,{clicks},5\n", encoding="utf-8-sig")
            args = ["seo_ctr.py", str(files[0]), "--page", "/asuncion/bares",
                    "--previous", str(files[1]), "--asuncion-bars"]
            with patch.object(sys, "argv", args), redirect_stdout(stdout):
                seo_ctr.main()
        data = json.loads(stdout.getvalue())
        for period, ctr in [("actual", 0.0), ("anterior", 20.0)]:
            bars = data[period]["/asuncion/bares"]["bares_asuncion"]
            self.assertEqual(bars["por_zona"]["centro"]["apertura"]["ctr_pct"], ctr)


if __name__ == "__main__":
    unittest.main()
