"""Controles locales, sin acceso a la red ni datos de usuarios."""
import io
import json
import sys
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import seo_ctr


def read(text, page=None):
    with patch.object(Path, "open", return_value=io.StringIO(text)):
        return seo_ctr.report(Path("prueba.csv"), page)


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


if __name__ == "__main__":
    unittest.main()
